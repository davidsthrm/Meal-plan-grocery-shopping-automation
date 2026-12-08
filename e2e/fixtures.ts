import { createClient } from "@supabase/supabase-js";
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import type { Database } from "../src/server/supabase/database.types";
import { TABLET_COOKIE } from "../src/lib/tablet";
import { seedCatalog } from "../supabase/seed/catalog";

/**
 * Known starting state for the browser tests, in the separate test household: one recipe that
 * waits for review, with a missing title and one ingredient the catalog does not know.
 * Everything is written directly, without the models, so the tests are free and repeatable.
 */

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false } },
);

function check<T>(
  result: { data: T; error: { message: string } | null },
  what: string,
): NonNullable<T> {
  if (result.error || result.data == null) throw new Error(`${what}: ${result.error?.message}`);
  return result.data;
}

async function testHousehold(): Promise<string> {
  const rows = check(
    await db.from("household").select("id").eq("name", "E2E-Test (automatisch)"),
    "find test household",
  );
  if (rows.length !== 1) throw new Error("Test household not found. Run `npm run e2e:setup`.");
  return rows[0].id;
}

/** Puts a plain picture where a page photo would be. The tests never look at its content. */
async function storeTestPhoto(path: string, width: number, height: number): Promise<void> {
  const photo = await sharp({ create: { width, height, channels: 3, background: "#e9e2d2" } })
    .jpeg()
    .toBuffer();
  const stored = await db.storage
    .from("recipe-photos")
    .upload(path, photo, { contentType: "image/jpeg", upsert: true });
  if (stored.error) throw new Error(`store test photo: ${stored.error.message}`);
}

/**
 * Removes every recipe of the test household, and first the week plans that hold them. The
 * shopping lists and the note for what ran out go too: they belong to no week.
 */
async function clearRecipes(household: string): Promise<void> {
  const tables = [
    "shopping_list",
    "shop_item_history",
    "restock_item",
    "week_plan",
    "import_batch",
    "recipe",
  ] as const;
  for (const table of tables) {
    const removed = await db.from(table).delete().eq("household_id", household);
    if (removed.error) throw new Error(`clear ${table}: ${removed.error.message}`);
  }
}

export async function resetImportData(): Promise<{ jobId: string; batchId: string }> {
  const household = await testHousehold();
  // Only ever the test household: every statement is scoped to its id.
  await clearRecipes(household);
  await db.from("ingredient_proposal").delete().eq("household_id", household);
  await db
    .from("ingredient")
    .delete()
    .eq("household_id", household)
    .in("name", ["Topinambur", "Pak Choi"]);

  const ingredient = async (name: string) =>
    check(
      await db
        .from("ingredient")
        .select("id, aisle_group_id, preferred_shop_id")
        .eq("household_id", household)
        .eq("name", name)
        .single(),
      `find ${name}`,
    );
  const potato = await ingredient("Kartoffeln");
  // A test may have made "Topinambur" another name for potatoes. Undo that, or the catalog
  // would know the ingredient the next test needs to be unknown.
  const seeded = seedCatalog.ingredients.find((i) => i.id === "kartoffeln")!.synonyms;
  await db.from("ingredient").update({ synonyms: seeded }).eq("id", potato.id);
  const salt = await ingredient("Salz");

  const photoPath = `${household}/e2e/pages/0000.jpg`;
  await storeTestPhoto(photoPath, 600, 800);

  const batch = check(
    await db
      .from("import_batch")
      .insert({
        household_id: household,
        source_book: "E2E Kochbuch",
        grouped_at: new Date().toISOString(),
      })
      .select("id")
      .single(),
    "create batch",
  );
  const page = check(
    await db
      .from("import_page")
      .insert({
        household_id: household,
        batch_id: batch.id,
        position: 0,
        file_name: "IMG_0001.jpg",
        photo_path: photoPath,
        status: "read",
        printed_page: 12,
      })
      .select("id")
      .single(),
    "create page",
  );
  const proposal = check(
    await db
      .from("ingredient_proposal")
      .insert({
        household_id: household,
        name: "Topinambur",
        aisle_group_id: potato.aisle_group_id,
        preferred_shop_id: potato.preferred_shop_id,
        default_unit: "g",
        buying_mode: "weight",
      })
      .select("id")
      .single(),
    "create proposal",
  );
  // A second unknown ingredient, for accepting several at once. A recipe waits for it: a
  // proposal nothing waits for is not shown.
  const second = check(
    await db
      .from("ingredient_proposal")
      .insert({
        household_id: household,
        name: "Pak Choi",
        aisle_group_id: potato.aisle_group_id,
        preferred_shop_id: potato.preferred_shop_id,
        default_unit: "Stück",
        buying_mode: "count",
        shelf_life_days: 5,
      })
      .select("id")
      .single(),
    "create second proposal",
  );
  const waiting = check(
    await db
      .from("recipe")
      .insert({
        household_id: household,
        title: "Pak-Choi-Pfanne",
        servings_min: 4,
        servings_max: 4,
        status: "needs_review",
      })
      .select("id")
      .single(),
    "create recipe waiting for the second proposal",
  );
  const choi = await db.from("recipe_ingredient").insert({
    household_id: household,
    recipe_id: waiting.id,
    position: 0,
    ingredient_id: null,
    proposal_id: second.id,
    quantity: 2,
    unit: "Stück",
    original_text: "2 Pak Choi",
  });
  if (choi.error)
    throw new Error(`create line waiting for the second proposal: ${choi.error.message}`);
  const recipe = check(
    await db
      .from("recipe")
      .insert({
        household_id: household,
        title: "Ohne Titel",
        source_book: "E2E Kochbuch",
        source_page: 12,
        servings_min: 4,
        servings_max: 4,
        prep_minutes: 30,
        status: "needs_review",
      })
      .select("id")
      .single(),
    "create recipe",
  );
  const lines = await db.from("recipe_ingredient").insert([
    {
      household_id: household,
      recipe_id: recipe.id,
      position: 0,
      ingredient_id: potato.id,
      quantity: 500,
      unit: "g",
      original_text: "500 g Kartoffeln",
    },
    {
      household_id: household,
      recipe_id: recipe.id,
      position: 1,
      ingredient_id: null,
      proposal_id: proposal.id,
      quantity: 300,
      unit: "g",
      original_text: "300 g Topinambur",
    },
    {
      household_id: household,
      recipe_id: recipe.id,
      position: 2,
      ingredient_id: salt.id,
      original_text: "Salz",
    },
  ]);
  if (lines.error) throw new Error(`create lines: ${lines.error.message}`);
  const job = check(
    await db
      .from("import_job")
      .insert({
        household_id: household,
        batch_id: batch.id,
        status: "needs_review",
        page_ids: [page.id],
        photo_paths: [photoPath],
        recipe_id: recipe.id,
        issues: [
          {
            code: "title_missing",
            ingredientIndex: null,
            detail: "no title on the photos and none entered",
          },
          { code: "unmapped_ingredient", ingredientIndex: 1, detail: "Topinambur" },
        ],
        notes: ["Tippkasten wurde nicht übernommen."],
        extraction: {
          dishType: "suppe-eintopf",
          proteinType: "vegan",
          ingredients: [{ name: "Kartoffeln" }, { name: "Topinambur" }, { name: "Salz" }],
        },
      })
      .select("id")
      .single(),
    "create job",
  );
  return { jobId: job.id, batchId: batch.id };
}

type Protein = Database["public"]["Enums"]["protein_type"];
type Unit = Database["public"]["Enums"]["unit"];

/** A small cookbook: enough meals of every kind to fill a week, and a few that are no meals. */
const LIBRARY: {
  title: string;
  category: string;
  protein: Protein;
  minutes: number | null;
  book: string;
  favorite?: boolean;
  /** What it makes when that is not four persons. */
  makes?: { count: number; unit: string };
  /** Ingredient lines: catalog name, quantity and unit. */
  lines?: [string, number | null, Unit | null][];
  /** Keys of the tags that describe it beyond its category. */
  tags?: string[];
  /** Its Arbeitsschritte, and what was not read with certainty in them. */
  steps?: string[];
  stepDoubts?: string[];
}[] = [
  {
    title: "Gemüse-Lasagne",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 60,
    book: "E2E Kochbuch",
    favorite: true,
    tags: ["aufwendig", "auflauf", "italienisch"],
  },
  {
    title: "Käsespätzle",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 45,
    book: "E2E Kochbuch",
    tags: ["alltag", "pasta", "deutsch"],
  },
  {
    title: "Pilzrisotto",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 35,
    book: "E2E Kochbuch",
    steps: [
      "Pilze putzen und in Scheiben schneiden.",
      "Reis in Butter glasig dünsten, nach und nach Brühe angießen.",
      "Pilze anbraten und unter das Risotto heben.",
    ],
    tags: ["herbst", "reis", "italienisch"],
  },
  {
    title: "Kürbisgnocchi",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 30,
    book: "E2E Kochbuch",
    tags: ["herbst", "pasta"],
    // A food of the season calendar: the season page lists the recipe under it.
    lines: [["Hokkaido-Kürbis", 1, "Stück"]],
  },
  {
    title: "Ofengemüse mit Feta",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 40,
    book: "Zweites Buch",
  },
  {
    title: "Gemüsecurry",
    category: "hauptgericht",
    protein: "vegan",
    minutes: 25,
    book: "Zweites Buch",
    tags: ["asiatisch", "reis"],
  },
  {
    title: "Spinat-Cannelloni",
    category: "hauptgericht",
    protein: "vegetarian",
    minutes: 50,
    book: "Zweites Buch",
  },
  {
    title: "Linsen-Eintopf",
    category: "suppe-eintopf",
    protein: "vegan",
    minutes: 40,
    book: "Zweites Buch",
    steps: ["Linsen waschen.", "Etwa […] Minuten köcheln lassen."],
    stepDoubts: ["Schritt 2: Die Garzeit ist verwischt."],
  },
  {
    title: "Kartoffelsuppe",
    category: "suppe-eintopf",
    protein: "vegetarian",
    minutes: 35,
    book: "E2E Kochbuch",
    lines: [
      ["Kartoffeln", 1000, "g"],
      ["Karotten", 2, "Stück"],
      ["Sahne", 100, "ml"],
    ],
    // Ingredients and steps both: the cooking view and the recipe on an iPad show them.
    steps: [
      // Amounts in the steps, which scale with the servings, and a time, which does not.
      "2 Karotten und die Kartoffeln schälen und würfeln.",
      "In einem großen Topf mit Wasser bedecken und 20 Minuten weich kochen.",
      "Fein pürieren, 100 ml Sahne unterrühren und mit Salz und Pfeffer abschmecken.",
    ],
  },
  { title: "Tomatensalat", category: "salat", protein: "vegan", minutes: 10, book: "E2E Kochbuch" },
  {
    title: "Lachs mit Currysahne",
    category: "hauptgericht",
    protein: "fish",
    minutes: 20,
    book: "E2E Kochbuch",
  },
  {
    title: "Forelle Müllerin",
    category: "hauptgericht",
    protein: "fish",
    minutes: 25,
    book: "Zweites Buch",
    lines: [["Butter", 50, "g"]],
  },
  {
    title: "Zitronenhähnchen",
    category: "hauptgericht",
    protein: "poultry",
    minutes: 30,
    book: "E2E Kochbuch",
    tags: ["ofen"],
  },
  {
    title: "Hähnchen-Wraps",
    category: "hauptgericht",
    protein: "poultry",
    minutes: 20,
    book: "Zweites Buch",
  },
  {
    title: "Putengeschnetzeltes",
    category: "hauptgericht",
    protein: "poultry",
    minutes: 25,
    book: "Zweites Buch",
  },
  {
    title: "Pfeffersteak",
    category: "hauptgericht",
    protein: "red_meat",
    minutes: 25,
    book: "E2E Kochbuch",
    lines: [
      ["Rindersteaks", 4, "Stück"],
      ["Sahne", 200, "ml"],
      ["Salz", null, null],
    ],
  },
  {
    title: "Rindergulasch",
    category: "hauptgericht",
    protein: "red_meat",
    minutes: null,
    book: "Zweites Buch",
    tags: ["aufwendig", "deutsch"],
  },
  {
    title: "Schweinemedaillons",
    category: "hauptgericht",
    protein: "red_meat",
    minutes: 30,
    book: "Zweites Buch",
  },
  {
    title: "Wurstsalat",
    category: "vesper",
    protein: "red_meat",
    minutes: 15,
    book: "E2E Kochbuch",
  },
  {
    title: "Zitronen-Mohn-Kuchen",
    category: "kuchen",
    protein: "vegetarian",
    minutes: null,
    book: "E2E Kochbuch",
    makes: { count: 1, unit: "Springform (Ø 26 cm)" },
    lines: [
      ["Butter", 250, "g"],
      ["Eier", 4, "Stück"],
    ],
  },
];

/**
 * Known starting state for browsing and planning: the cookbook above, approved, and no week
 * plan at all.
 */
export async function resetLibrary(): Promise<void> {
  const household = await testHousehold();
  // Only ever the test household: every statement is scoped to its id.
  await clearRecipes(household);
  const goals = await db.from("household").update({ balance_targets: null }).eq("id", household);
  if (goals.error) throw new Error(`reset goals: ${goals.error.message}`);
  // Tags a test made itself go again.
  const own = await db
    .from("tag")
    .delete()
    .eq("household_id", household)
    .eq("group_name", "Eigene");
  if (own.error) throw new Error(`clear own tags: ${own.error.message}`);

  const recipes = check(
    await db
      .from("recipe")
      .insert(
        LIBRARY.map((entry) => ({
          household_id: household,
          title: entry.title,
          source_book: entry.book,
          servings_min: entry.makes?.count ?? 4,
          servings_max: entry.makes?.count ?? 4,
          servings_unit: entry.makes?.unit ?? null,
          prep_minutes: entry.minutes,
          protein_type: entry.protein,
          is_favorite: entry.favorite ?? false,
          prep_steps: entry.steps ?? null,
          prep_steps_doubts: entry.stepDoubts ?? [],
          status: "approved" as const,
        })),
      )
      .select("id, title"),
    "create library",
  );
  const idOf = new Map(recipes.map((recipe) => [recipe.title, recipe.id]));
  const tags = check(
    await db.from("tag").select("id, key").eq("household_id", household).not("key", "is", null),
    "load tags",
  );
  const tagOf = new Map(tags.map((tag) => [tag.key, tag.id]));
  const linked = await db.from("recipe_tag").insert(
    LIBRARY.map((entry) => ({
      household_id: household,
      recipe_id: idOf.get(entry.title)!,
      tag_id: tagOf.get(entry.category)!,
    })),
  );
  if (linked.error) throw new Error(`categorise library: ${linked.error.message}`);
  const described = await db.from("recipe_tag").insert(
    LIBRARY.flatMap((entry) =>
      (entry.tags ?? []).map((key) => ({
        household_id: household,
        recipe_id: idOf.get(entry.title)!,
        tag_id: tagOf.get(key)!,
      })),
    ),
  );
  if (described.error) throw new Error(`tag library: ${described.error.message}`);

  const catalog = check(
    await db.from("ingredient").select("id, name").eq("household_id", household),
    "load catalog",
  );
  const lines = LIBRARY.flatMap((entry) =>
    (entry.lines ?? []).map(([name, quantity, unit], position) => ({
      household_id: household,
      recipe_id: idOf.get(entry.title)!,
      position,
      ingredient_id: catalog.find((ingredient) => ingredient.name === name)!.id,
      quantity,
      unit,
      original_text: [quantity, unit, name].filter((part) => part !== null).join(" "),
    })),
  );
  const stored = await db.from("recipe_ingredient").insert(lines);
  if (stored.error) throw new Error(`create lines: ${stored.error.message}`);

  // Two recipes were photographed on one page. The page is framed: the first has its own
  // part cut out, the second shows the whole page.
  const pagePath = `${household}/e2e/pages/0001.jpg`;
  const cropPath = `${household}/e2e/crops/lasagne.jpg`;
  await storeTestPhoto(pagePath, 600, 800);
  await storeTestPhoto(cropPath, 600, 380);
  const framedAt = new Date().toISOString();
  const photos = await db.from("recipe_photo").insert([
    {
      household_id: household,
      recipe_id: idOf.get("Gemüse-Lasagne")!,
      storage_path: pagePath,
      crop_path: cropPath,
      framed_at: framedAt,
    },
    {
      household_id: household,
      recipe_id: idOf.get("Käsespätzle")!,
      storage_path: pagePath,
      framed_at: framedAt,
    },
  ]);
  if (photos.error) throw new Error(`create photos: ${photos.error.message}`);
}

/** A day as the app writes it, counted from today. */
function dayFrom(today: Date, days: number): string {
  const day = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + days));
  return day.toISOString().slice(0, 10);
}

/**
 * Weeks of plans and shopping before today, for the statistics: lunches and dinners from
 * the test library in turn, a cold supper, leftovers and a meal away now and then, and
 * per week a supermarket and a market note with ticks, a line left out and lines written by
 * hand. Call after `resetLibrary`, which removes it again.
 */
export async function planHistory(weeks = 6): Promise<void> {
  const household = await testHousehold();
  const now = new Date();
  const monday = dayFrom(now, -((now.getDay() + 6) % 7));
  const recipes = check(
    await db.from("recipe").select("id, title").eq("household_id", household).order("title"),
    "load library",
  );
  const mains = recipes.filter(
    (recipe) => !["Zitronen-Mohn-Kuchen", "Tomatensalat"].includes(recipe.title),
  );
  const cake = recipes.find((recipe) => recipe.title === "Zitronen-Mohn-Kuchen")!;
  const member = check(
    await db.from("household_member").select("user_id").eq("household_id", household).limit(1),
    "load member",
  )[0];
  const catalog = check(
    await db
      .from("ingredient")
      .select("id, name")
      .eq("household_id", household)
      .in("name", ["Milch", "Eier", "Butter", "Zwiebeln", "Karotten", "Äpfel"]),
    "load catalog",
  );
  const ingredient = (name: string) => catalog.find((entry) => entry.name === name)?.id;

  let turn = 0;
  for (let back = weeks - 1; back >= 0; back--) {
    const start = dayFrom(new Date(`${monday}T12:00:00Z`), -7 * back);
    const plan = check(
      await db
        .from("week_plan")
        .upsert(
          { household_id: household, week_start: start },
          { onConflict: "household_id,week_start" },
        )
        .select("id")
        .single(),
      "create week",
    );
    const base = new Date(`${start}T12:00:00Z`);
    const slots: Database["public"]["Tables"]["plan_slot"]["Insert"][] = [];
    const items: { slot: number; recipe: string }[] = [];
    for (let day = 0; day < 7; day++) {
      const date = dayFrom(base, day);
      for (const meal of ["lunch", "dinner"] as const) {
        const at = slots.length;
        if (meal === "dinner" && day === 2) {
          slots.push({
            household_id: household,
            week_plan_id: plan.id,
            date,
            meal,
            kind: "free_text",
            label: "Vesper",
          });
        } else if (meal === "dinner" && day === 4) {
          slots.push({
            household_id: household,
            week_plan_id: plan.id,
            date,
            meal,
            kind: "leftovers",
          });
        } else if (meal === "lunch" && day === 5 && back % 2 === 0) {
          slots.push({
            household_id: household,
            week_plan_id: plan.id,
            date,
            meal,
            kind: "away",
            label: "Oma Heidrun",
          });
        } else {
          slots.push({
            household_id: household,
            week_plan_id: plan.id,
            date,
            meal,
            kind: "recipes",
          });
          // Seven steps on through the library: every dish comes round, and some come back.
          items.push({ slot: at, recipe: mains[(turn++ * 7) % mains.length].id });
        }
      }
      if (day === 6 && back % 2 === 1) {
        items.push({ slot: slots.length, recipe: cake.id });
        slots.push({
          household_id: household,
          week_plan_id: plan.id,
          date,
          meal: "coffee",
          kind: "recipes",
        });
      }
    }
    const stored = check(await db.from("plan_slot").insert(slots).select("id"), "create meals");
    const linked = await db.from("plan_slot_item").insert(
      items.map((item) => ({
        household_id: household,
        plan_slot_id: stored[item.slot].id,
        recipe_id: item.recipe,
        servings: 4,
        position: 0,
      })),
    );
    if (linked.error) throw new Error(`plan recipes: ${linked.error.message}`);

    // The errands of the week: Monday's supermarket and Saturday's market.
    const notes = check(
      await db
        .from("shopping_list")
        .insert([
          { household_id: household, shopping_date: start, place: "supermarket" },
          { household_id: household, shopping_date: dayFrom(base, 5), place: "market" },
          { household_id: household, shopping_date: dayFrom(base, 5), place: "drugstore" },
        ])
        .select("id, place"),
      "create notes",
    );
    const noteOf = (place: string) => notes.find((entry) => entry.place === place)!.id;
    const ticked = (date: string, hour: number) =>
      `${date}T${String(hour).padStart(2, "0")}:00:00Z`;
    const lines = [
      ["supermarket", "Milch", "bought"],
      ["supermarket", "Eier", "bought"],
      ["supermarket", "Butter", back % 3 === 0 ? "removed" : "bought"],
      ["supermarket", "Zwiebeln", "bought"],
      ["market", "Karotten", "bought"],
      ["market", "Äpfel", "bought"],
    ] as const;
    const states = await db.from("shopping_line_state").insert(
      lines.flatMap(([place, name, status], at) => {
        const id = ingredient(name);
        if (!id) return [];
        const date = place === "market" ? dayFrom(base, 5) : start;
        return [
          {
            household_id: household,
            shopping_list_id: noteOf(place),
            line_key: `${id}@main`,
            status,
            checked_at: status === "bought" ? ticked(date, 9 + at) : null,
            checked_by: status === "bought" ? member.user_id : null,
            decided_by: member.user_id,
            substituted: name === "Butter" && back === 1,
          },
        ];
      }),
    );
    if (states.error) throw new Error(`tick lines: ${states.error.message}`);
    const entries = await db.from("shopping_manual_entry").insert([
      { household_id: household, shopping_list_id: noteOf("supermarket"), text: "Grüne Trauben" },
      {
        household_id: household,
        shopping_list_id: noteOf("drugstore"),
        text: "Zahnpasta",
        for_whom: "Lena",
      },
    ]);
    if (entries.error) throw new Error(`write entries: ${entries.error.message}`);
  }
}

/**
 * One more recipe that waits to be checked, in a batch of its own made now, so after the
 * one `resetImportData` makes: for the order of "Prüfen". It needs nothing decided but its
 * check.
 */
export async function addWaitingRecipe(title: string, book: string): Promise<string> {
  const household = await testHousehold();
  const batch = check(
    await db
      .from("import_batch")
      .insert({ household_id: household, source_book: book, grouped_at: new Date().toISOString() })
      .select("id")
      .single(),
    "create batch",
  );
  const recipe = check(
    await db
      .from("recipe")
      .insert({
        household_id: household,
        title,
        source_book: book,
        servings_min: 4,
        servings_max: 4,
        status: "needs_review",
      })
      .select("id")
      .single(),
    "create waiting recipe",
  );
  const job = check(
    await db
      .from("import_job")
      .insert({
        household_id: household,
        batch_id: batch.id,
        status: "needs_review",
        page_ids: [],
        photo_paths: [],
        recipe_id: recipe.id,
        issues: [],
      })
      .select("id")
      .single(),
    "create waiting job",
  );
  return job.id;
}

/** Batches as the import page lists them, without photos: only their sources matter. */
export async function addBatches(
  batches: { book: string | null; edition?: string | null }[],
): Promise<void> {
  const household = await testHousehold();
  const added = await db.from("import_batch").insert(
    batches.map((batch) => ({
      household_id: household,
      source_book: batch.book,
      source_edition: batch.edition ?? null,
    })),
  );
  if (added.error) throw new Error(`add batches: ${added.error.message}`);
}

/** Puts a recipe of the test library among the extras of a week, as "Außerdem" does. */
export async function planAsExtra(title: string, week: string): Promise<void> {
  const household = await testHousehold();
  const recipe = check(
    await db.from("recipe").select("id").eq("household_id", household).eq("title", title).single(),
    "find recipe",
  );
  const plan = check(
    await db
      .from("week_plan")
      .upsert(
        { household_id: household, week_start: week },
        { onConflict: "household_id,week_start" },
      )
      .select("id")
      .single(),
    "create week",
  );
  const planned = await db
    .from("plan_extra")
    .insert({ household_id: household, week_plan_id: plan.id, recipe_id: recipe.id, servings: 4 });
  if (planned.error) throw new Error(`plan extra: ${planned.error.message}`);
}

/**
 * Plans a recipe of the test library for a meal, as "Einplanen" does: for the household's
 * four persons. The browser tests that run on a phone plan this way, as a phone does not
 * plan (`e2e/phone-week.spec.ts`).
 */
export async function planMeal(
  title: string,
  date: string,
  meal: "lunch" | "dinner" | "coffee",
): Promise<void> {
  const household = await testHousehold();
  const recipe = check(
    await db.from("recipe").select("id").eq("household_id", household).eq("title", title).single(),
    "find recipe",
  );
  const day = new Date(`${date}T00:00:00Z`);
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const plan = check(
    await db
      .from("week_plan")
      .upsert(
        { household_id: household, week_start: monday },
        { onConflict: "household_id,week_start" },
      )
      .select("id")
      .single(),
    "create week",
  );
  const slot = check(
    await db
      .from("plan_slot")
      .insert({ household_id: household, week_plan_id: plan.id, date, meal, kind: "recipes" })
      .select("id")
      .single(),
    "create meal",
  );
  const item = await db.from("plan_slot_item").insert({
    household_id: household,
    plan_slot_id: slot.id,
    recipe_id: recipe.id,
    servings: 4,
    position: 0,
    // The day it was planned, as the app writes it; the moment is the database's own.
    planned_on: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date()),
  });
  if (item.error) throw new Error(`plan recipe: ${item.error.message}`);
}

/**
 * Sets for how many every planned recipe of the test household is cooked, as a change of the
 * persons after the meal was planned: the rows keep when they were planned.
 */
export async function cookFor(servings: number): Promise<void> {
  const changed = await db
    .from("plan_slot_item")
    .update({ servings })
    .eq("household_id", await testHousehold());
  if (changed.error) throw new Error(`change servings: ${changed.error.message}`);
}

/** The recipes on the test household's meals as stored: each row's id and its servings. */
export async function plannedItems(): Promise<{ id: string; servings: number }[]> {
  return check(
    await db
      .from("plan_slot_item")
      .select("id, servings")
      .eq("household_id", await testHousehold())
      .order("id"),
    "load planned recipes",
  );
}

/** Puts an ingredient of the test household's catalog in the Vorrat, or takes it out. */
export async function setStaple(name: string, staple: boolean): Promise<void> {
  const stored = await db
    .from("ingredient")
    .update({ is_pantry_staple: staple })
    .eq("household_id", await testHousehold())
    .eq("name", name);
  if (stored.error) throw new Error(`set staple: ${stored.error.message}`);
}

/**
 * Makes shops of the test household's catalog its supermarkets, the main one first, as the
 * settings do, and the kinds of grocery each is chosen for (`kinds`, by name):
 * `useSupermarkets(["Aldi", "E-Center"], { "E-Center": ["Eier"] })`. `resetHousehold` takes
 * them back.
 */
export async function useSupermarkets(
  names: string[],
  kinds: Record<string, string[]> = {},
): Promise<void> {
  const household = await testHousehold();
  const groups = check(
    await db.from("aisle_group").select("id, name").eq("household_id", household),
    "load aisle groups",
  );
  for (const [rank, name] of names.entries()) {
    const ids = (kinds[name] ?? []).map((kind) => groups.find((group) => group.name === kind)!.id);
    const stored = await db
      .from("shop")
      .update({ supermarket_rank: rank + 1, aisle_group_ids: ids })
      .eq("household_id", household)
      .eq("name", name)
      .select("id");
    if (stored.error || stored.data.length !== 1) {
      throw new Error(`use supermarket ${name}: ${stored.error?.message ?? "not found"}`);
    }
  }
}

/**
 * Puts the test household back to how a household starts: the app's own shopping days, no
 * supermarkets named, no invitations, and nobody in it but the test user. Accounts that
 * joined in a test are removed altogether.
 */
export async function resetHousehold(): Promise<void> {
  const household = await testHousehold();
  const cleared = await db
    .from("household")
    .update({ shopping_days: null, first_week: null })
    .eq("id", household);
  if (cleared.error) throw new Error(`reset shopping days: ${cleared.error.message}`);
  // Only shops a test made supermarkets: each update raises the library's version.
  const shops = await db
    .from("shop")
    .update({ supermarket_rank: null, aisle_group_ids: [] })
    .eq("household_id", household)
    .not("supermarket_rank", "is", null);
  if (shops.error) throw new Error(`reset supermarkets: ${shops.error.message}`);
  await db.from("household_invite").delete().eq("household_id", household);
  const members = check(
    await db.from("household_member").select("user_id").eq("household_id", household),
    "load members",
  );
  for (const member of members) {
    const { data } = await db.auth.admin.getUserById(member.user_id);
    if (!data.user || data.user.email === process.env.E2E_EMAIL) continue;
    // Only ever accounts a test made: their address says so.
    if (!data.user.email?.startsWith("e2e-gast-")) continue;
    await db.auth.admin.deleteUser(member.user_id);
  }
}

/** Lets the test household start with the app in this week, as a household that went live. */
export async function startHouseholdOn(week: string): Promise<void> {
  const set = await db
    .from("household")
    .update({ first_week: week })
    .eq("id", await testHousehold());
  if (set.error) throw new Error(`set first week: ${set.error.message}`);
}

/**
 * Marks a batch as uploaded for a meal of the week plan, as the upload form does when it was
 * opened from that meal. The photos themselves are read by a model, which the tests leave out.
 */
export async function uploadIsFor(
  batchId: string,
  date: string,
  meal: "lunch" | "dinner",
): Promise<void> {
  const marked = await db
    .from("import_batch")
    .update({ for_date: date, for_meal: meal })
    .eq("id", batchId)
    .eq("household_id", await testHousehold());
  if (marked.error) throw new Error(`mark batch: ${marked.error.message}`);
}

/**
 * Whether the test runs on a phone's screen, by the line of `src/lib/tablet.ts`. What is
 * planned and looked after on the iPad and the laptop answers a phone with one line
 * (`e2e/device-split.spec.ts`).
 */
export const onPhone = (page: Page): boolean => {
  const size = page.viewportSize();
  return !size || size.width < 736 || size.height < 480;
};

/**
 * Signs the test user in. A device that opens the plan for the first time is asked about the
 * goals of a week; the tests are no first visit unless they say so.
 */
export async function signIn(
  page: Page,
  visit: "first" | "returning" = "returning",
): Promise<void> {
  // The dev server's own notices stand in the lower left corner of a phone's screen, where a
  // page's last button stands since the sections went to the top (24 November 2026), and
  // took the taps meant for it. The family's app has none.
  await page.context().addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none !important; }";
      document.head.append(style);
    });
  });
  const url = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.E2E_PORT ?? 3100}`;
  if (visit === "returning") {
    await page.context().addCookies([{ name: "ziele-gesehen", value: "1", url }]);
  }
  // A screen to plan on has said so in its cookie (`TabletWatch`): a test starts as a device
  // does that has opened the app before, without the one hop of its first visit.
  if (!onPhone(page)) await page.context().addCookies([{ name: TABLET_COOKIE, value: "1", url }]);
  await page.goto("/login");
  await page.getByLabel("E-Mail").fill(process.env.E2E_EMAIL!);
  await page.getByLabel("Passwort").fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL(visit === "first" ? "**/woche/ziele?start=1" : "**/woche");
}

/**
 * Takes the made-up cookbook out of the test household again: its recipes, plans, batches
 * and the tags and proposals tests made. Run after every test run, so that the recipes of
 * the "E2E Kochbuch" exist only while tests are running.
 */
export async function clearTestHousehold(): Promise<void> {
  const household = await testHousehold();
  // Only ever the test household: every statement is scoped to its id.
  await clearRecipes(household);
  const proposals = await db.from("ingredient_proposal").delete().eq("household_id", household);
  if (proposals.error) throw new Error(`clear proposals: ${proposals.error.message}`);
  const own = await db
    .from("tag")
    .delete()
    .eq("household_id", household)
    .eq("group_name", "Eigene");
  if (own.error) throw new Error(`clear own tags: ${own.error.message}`);
}

/** The tables a test in the app could write to by mistake, all of them per household. */
const FAMILY_TABLES = [
  "household_member",
  "household_invite",
  "week_plan",
  "plan_slot",
  "plan_extra",
  "shopping_list",
  "shopping_manual_entry",
  "shopping_line_state",
  "restock_item",
  "recipe",
  "recipe_tag",
  "import_batch",
] as const;

/**
 * How many rows every household but the test household has in each table, and the
 * household rows themselves: the same before and after a test means it touched none of
 * them. Reads only.
 */
export async function otherHouseholds(): Promise<Record<string, unknown>> {
  const test = await testHousehold();
  const households = check(
    await db.from("household").select("*").neq("id", test).order("id"),
    "load other households",
  );
  const counts: Record<string, number | null> = {};
  for (const table of FAMILY_TABLES) {
    const { count, error } = await db
      .from(table)
      .select("*", { count: "exact", head: true })
      .neq("household_id", test);
    if (error) throw new Error(`count ${table}: ${error.message}`);
    counts[table] = count;
  }
  return { households, counts };
}

/** The words in the search row from the tablet width on, by the title of the group they ask. */
const WORD_OF: Record<string, string> = {
  Zeit: "Zeit",
  Ernährung: "Ernährung",
  Hauptzutat: "Zutat",
};
/** The questions of the phone's sheet; the other groups are under "Weitere Filter". */
const QUESTIONS = ["Zeit", "Ernährung", "Art", "Hauptzutat", "Küche"];

/** Unfolds the line of a question by its title, unless it is open. */
async function unfold(scope: Locator, title: string): Promise<void> {
  const head = scope
    .locator("summary > span:first-child")
    .filter({ hasText: new RegExp(`^${title}$`) });
  if (!(await head.evaluate((span) => span.closest("details")!.open))) await head.click();
}

/**
 * Ticks a choice of a list's filter the way a finger does, on either device: from the tablet
 * width on in the list of its word, or under "Mehr" in its group's line; on a phone in the
 * sheet, its question unfolded. `group` is the title of the group ("Ernährung",
 * "Hauptzutat", "Auswahl" for the switches). Returns the choice's line; the list or the sheet
 * stays open (`closeFilters`).
 */
export async function pickFilter(
  page: Page,
  group: string,
  choice: RegExp | string,
): Promise<Locator> {
  let scope: Locator;
  if (onPhone(page)) {
    scope = page.getByRole("dialog", { name: "Filter" });
    if (!(await scope.isVisible())) {
      await page.getByRole("button", { name: /^Filter/ }).click();
      await scope.waitFor();
    }
    if (group !== "Auswahl" && !QUESTIONS.includes(group)) await unfold(scope, "Weitere Filter");
    if (group !== "Auswahl") await unfold(scope, group);
  } else {
    const word = WORD_OF[group];
    scope = page.locator(`details[data-word="${word ?? "Mehr"}"]`);
    if (!(await scope.evaluate((details: HTMLDetailsElement) => details.open))) {
      await scope.locator(":scope > summary").click();
    }
    if (!word && group !== "Auswahl") await unfold(scope, group);
  }
  const line = scope
    .getByRole("group", { name: group, exact: true })
    .getByRole("link", { name: choice });
  await line.click();
  return line;
}

/** Closes what `pickFilter` opened: the phone's sheet by its button, a word's list by Escape. */
export async function closeFilters(page: Page): Promise<void> {
  if (onPhone(page)) {
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await sheet.getByRole("button", { name: /anzeigen$/ }).click();
    await sheet.waitFor({ state: "hidden" });
    return;
  }
  await page.keyboard.press("Escape");
  await page.locator("details[data-word][open]").waitFor({ state: "detached" });
}

/**
 * Gives a line of a test household's recipe its own name, the word the recipe prints where
 * the catalog keeps one product under another name. Returns the recipe's id.
 */
export async function nameRecipeLine(
  title: string,
  ingredient: string,
  name: string,
): Promise<string> {
  const household = await testHousehold();
  const recipe = check(
    await db.from("recipe").select("id").eq("household_id", household).eq("title", title).single(),
    "find recipe",
  );
  const product = check(
    await db
      .from("ingredient")
      .select("id")
      .eq("household_id", household)
      .eq("name", ingredient)
      .single(),
    "find ingredient",
  );
  const named = await db
    .from("recipe_ingredient")
    .update({ name })
    .eq("recipe_id", recipe.id)
    .eq("ingredient_id", product.id);
  if (named.error) throw new Error(`name line: ${named.error.message}`);
  return recipe.id;
}
