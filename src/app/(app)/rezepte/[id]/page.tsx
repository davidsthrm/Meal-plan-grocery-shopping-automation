import type { Metadata } from "next";
import { sourceLabel } from "@/domain/library/source";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CookView } from "@/components/cook-view";
import {
  ScaledIngredients,
  ScaledStep,
  ServingsScale,
  ServingsStepper,
  StepsScaleNote,
  type RecipeLine,
} from "@/components/servings-scale";
import { nameForOne } from "@/domain/catalog";
import { VOLUME_UNIT } from "@/domain/import/servings";
import { plannedServings, type Servings } from "@/domain/recipe";
import { stepIngredients } from "@/domain/scaling";
import type { Unit } from "@/domain/units";
import { FavoriteHeart } from "@/components/favorite-heart";
import { PenIcon, TagIcon, TickIcon, WishIcon } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { TagEditor } from "@/components/tag-editor";
import { TagLine } from "@/components/tag-line";
import { weekdayLong } from "@/domain/dates";
import { STEP_MAX_LENGTH, STEPS_MAX, typedSteps } from "@/domain/import/steps";
import { groupTags, TAG_GROUPS } from "@/domain/library/tags";
import { lastCookedText, servingsText, sourceText } from "@/lib/recipe-text";
import { requireHousehold } from "@/server/auth";
import { must } from "@/server/catalog";
import { viewUrls } from "@/server/import/storage";
import { readOrigin } from "@/lib/origin";
import { BackToList } from "@/components/list-return";
import { MEAL_NAME, plannedAtText } from "@/lib/plan-text";
import { today } from "@/lib/today";
import { loadLastCooked, loadPlannedAt } from "@/server/planning/week";
import { createSessionClient } from "@/server/supabase/server";
import { saveSteps, setFavorite, setWanted } from "../actions";

export const metadata: Metadata = { title: "Rezept" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function RecipePage(props: PageProps<"/rezepte/[id]">) {
  const { id } = await props.params;
  const query = await props.searchParams;
  const back = readOrigin(one(query.von), one(query.w), {
    recipeId: id,
    field: one(query.feld),
    day: one(query.tag),
    book: one(query.buch),
    edition: one(query.ausgabe),
    category: one(query.art),
    meal: one(query.m),
    mode: one(query.modus),
    target: one(query.ziel),
  });
  const db = await createSessionClient();
  // Row level security decides whether this recipe exists for the person asking.
  const { data: recipe } = await db
    .from("recipe")
    .select(
      "id, title, source_title, source_book, source_edition, source_page, servings_min, servings_max, servings_unit, prep_minutes, protein_type, status, is_favorite, wanted_at, source_text, prep_steps, prep_steps_doubts",
    )
    .eq("id", id)
    .maybeSingle();
  if (!recipe) notFound();

  const now = today();
  const [lines, photos, tagLinks, categories, planned, cooked, household] = await Promise.all([
    // Each line brings the name of its ingredient along. The whole catalog was read here
    // to name some ten lines: 1,366 ingredients in five requests for every recipe opened,
    // and a list fetches up to sixty recipes ahead (November 2026).
    db
      .from("recipe_ingredient")
      .select(
        "id, position, ingredient_id, quantity, quantity_max, unit, is_optional, alternative_to, original_text, note, name, ingredient(name, synonyms)",
      )
      .eq("recipe_id", id)
      .order("position"),
    db
      .from("recipe_photo")
      .select("storage_path, crop_path, sort_order")
      .eq("recipe_id", id)
      .order("sort_order"),
    db.from("recipe_tag").select("tag_id").eq("recipe_id", id),
    db.from("tag").select("id, key, name, group_name").order("sort_order"),
    loadPlannedAt(db, id, now),
    loadLastCooked(db, id, now),
    requireHousehold(),
  ]);
  const ownIds = new Set(must(tagLinks, "load recipe tags").map((link) => link.tag_id));
  const allTags = must(categories, "load tags");
  const ownTags = allTags.filter((tag) => ownIds.has(tag.id));
  // Every tag a recipe can be described by, for changing them in place.
  const tagGroups = groupTags(
    allTags.map((tag) => ({ ref: tag.key ?? tag.id, name: tag.name, group: tag.group_name })),
  );
  const category = ownTags.find((tag) => tag.group_name === "Kategorie");
  // What else describes the recipe, in the order of the groups.
  const described = TAG_GROUPS.flatMap((group) =>
    ownTags.filter((tag) => tag.group_name === group),
  ).map((tag) => ({ ref: tag.key ?? tag.id, name: tag.name }));
  const wanted = recipe.wanted_at !== null;
  const photoRows = must(photos, "load photos");
  const urls = await viewUrls(
    photoRows.flatMap((photo) => [
      photo.storage_path,
      ...(photo.crop_path ? [photo.crop_path] : []),
    ]),
  );
  const source = sourceText(
    sourceLabel(recipe.source_book, recipe.source_edition) || null,
    recipe.source_page,
  );
  const steps = recipe.prep_steps ?? [];
  const lineRows = must(lines, "load lines");
  // What a line says: the recipe's own name for a product the catalog calls otherwise, else
  // the household's word for a known ingredient, or the printed text.
  const recipeLines: RecipeLine[] = lineRows.map((line) => {
    const known = line.ingredient ?? undefined;
    const one = known && !line.name ? nameForOne(known) : null;
    const name = line.name ?? known?.name ?? null;
    return {
      id: line.id,
      quantity: line.quantity,
      quantityMax: line.quantity_max,
      unit: line.unit as Unit | null,
      name,
      one: one !== name ? one : null,
      printed: line.original_text,
      note: line.note,
      alternative: line.alternative_to !== null,
      optional: line.is_optional,
    };
  });
  // How much the amounts are for. A drink's volume is not stepped: it has no servings.
  const base: Servings | null =
    recipe.servings_min !== null &&
    recipe.servings_max !== null &&
    recipe.servings_unit !== VOLUME_UNIT
      ? { min: recipe.servings_min, max: recipe.servings_max, unit: recipe.servings_unit }
      : null;
  // A planned meal's servings where it was opened from one, else the household's.
  const asked = Number(one(query.portionen));
  const start =
    Number.isInteger(asked) && asked >= 1 && asked <= 99
      ? asked
      : base
        ? plannedServings(base, household.defaultServings)
        : 1;
  const scaleIngredients = stepIngredients(
    lineRows.map((line) => {
      const known = line.ingredient ?? undefined;
      return {
        known: known
          ? {
              name: line.name ?? known.name,
              synonyms: line.name ? [known.name, ...known.synonyms] : known.synonyms,
              one: line.name ?? nameForOne(known),
            }
          : null,
        originalText: line.original_text,
      };
    }),
  );
  // Never "35 / Min." at the end of a line of the cooking view.
  const time = recipe.prep_minutes ? `${recipe.prep_minutes}\u00a0Min.` : null;
  const facts = (
    base
      ? [time]
      : [servingsText(recipe.servings_min, recipe.servings_max, recipe.servings_unit), time]
  )
    .filter(Boolean)
    .join(" · ");
  // The address this page was opened with, so that changing the steps keeps the way back.
  const pageQuery = (extra: Record<string, string> = {}) => {
    const kept = Object.fromEntries(
      (
        [
          "von",
          "w",
          "tag",
          "m",
          "modus",
          "ziel",
          "feld",
          "buch",
          "ausgabe",
          "art",
          "portionen",
        ] as const
      ).flatMap((key) => {
        const value = one(query[key]);
        return value ? [[key, value]] : [];
      }),
    );
    const search = new URLSearchParams({ ...kept, ...extra }).toString();
    return search ? `?${search}` : "";
  };
  const canEditSteps = recipe.status === "approved";
  const editingSteps = canEditSteps && one(query.schritte) === "bearbeiten";
  const stepsFailed = one(query.fehler) === "schritte";
  const editStepsHref = `/rezepte/${recipe.id}${pageQuery({ schritte: "bearbeiten" })}#arbeitsschritte`;
  const editingTags = recipe.status === "approved" && one(query.stichworte) === "bearbeiten";
  const editTagsHref = `/rezepte/${recipe.id}${pageQuery({ stichworte: "bearbeiten" })}#stichworte`;

  return (
    // Wider on an iPad, where ingredients and steps stand side by side.
    <article className="mx-auto max-w-3xl tablet:max-w-5xl">
      <BackToList href={back.href} className="back-link">
        ← <span>{back.label}</span>
      </BackToList>
      {/* The title alone at the head: a tile with the dish's picture beside it was a second
          large shape on a phone's first screen (30 November 2026). */}
      <div className="mt-3 flex items-start gap-3.5">
        <div className="min-w-0 flex-1">
          {category && <p className="eyebrow">{category.name}</p>}
          <h1 className="title mt-1">{recipe.title}</h1>
        </div>
        {recipe.status === "approved" && (
          // The same heart as in the corner of a recipe card.
          <form action={setFavorite} className="-mr-2 shrink-0">
            <input type="hidden" name="recipe" value={recipe.id} />
            <input type="hidden" name="favorite" value={recipe.is_favorite ? "0" : "1"} />
            <FavoriteHeart favorite={recipe.is_favorite} title={recipe.title} />
          </form>
        )}
      </div>
      <p className="mt-3 text-muted">
        {[
          servingsText(recipe.servings_min, recipe.servings_max, recipe.servings_unit),
          recipe.prep_minutes ? `${recipe.prep_minutes} Min.` : null,
          source || null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p className="mt-1 text-sm text-muted">{lastCookedText(cooked, now)}</p>
      {/* Where it is planned: the button says only that it is, and stays short for the row. */}
      {planned && <p className="text-sm text-muted">{plannedAtText(planned)}</p>}

      {editingTags ? (
        // Changed in place, like the steps: what the household reads is what it ticks.
        <div id="stichworte" className="card mt-4 scroll-mt-4 p-4">
          <TagEditor
            recipeId={recipe.id}
            chosen={described.map((tag) => tag.ref)}
            tagGroups={tagGroups}
            target="rezept"
            back={pageQuery()}
            cancel={`/rezepte/${recipe.id}${pageQuery()}`}
          />
        </div>
      ) : (
        // One line of words, each leading to the recipes with that tag (`TagLine`), and a tag's
        // sign at its end that changes them: as pills they broke onto two or three rows.
        <div id="stichworte" className="mt-2 flex scroll-mt-4 items-center gap-2">
          {described.length > 0 && (
            <TagLine
              tags={described.map((tag) => ({ name: tag.name, href: `/rezepte?tag=${tag.ref}` }))}
              className="leading-[2.75rem]"
            />
          )}
          {recipe.status === "approved" &&
            (described.length > 0 ? (
              <Link
                href={editTagsHref}
                aria-label="Stichworte ändern"
                title="Stichworte ändern"
                className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-accent-soft hover:text-accent"
                scroll={false}
              >
                <TagIcon />
              </Link>
            ) : (
              // None yet: an invitation, as small as a tag (October 2026).
              <Link
                href={editTagsHref}
                className="group inline-flex min-h-11 items-center"
                scroll={false}
              >
                <span className="tag-edit">
                  <TagIcon />
                  Stichworte vergeben
                </span>
              </Link>
            ))}
        </div>
      )}

      <ServingsScale base={base} start={start} ingredients={scaleIngredients}>
        {recipe.status === "approved" && (
          // Einplanen, the wish and Kochen in one ruled row of green words, also on a phone
          // (`.recipe-actions`): as three grey pills they were too big (30 November 2026).
          <div className="recipe-actions mt-2">
            {planned ? (
              // On this week's plan already: the button says so and leads to where it stands.
              <Link
                href={
                  planned.date
                    ? `/woche?w=${planned.week}#tag-${planned.date}`
                    : `/woche?w=${planned.week}&t=extra`
                }
                className="btn"
                title={
                  planned.date
                    ? `${weekdayLong(planned.date)}, ${MEAL_NAME[planned.meal]}`
                    : "Außerdem in dieser Woche"
                }
              >
                <TickIcon />
                Eingeplant
              </Link>
            ) : (
              // Planning is the iPad's and the laptop's: a phone notes the recipe for later
              // ("Vormerken", beside it).
              <Link
                href={`/woche?rezept=${recipe.id}`}
                className="btn btn-primary hidden tablet:inline-flex"
              >
                Einplanen
              </Link>
            )}
            <form action={setWanted} className="contents">
              <input type="hidden" name="recipe" value={recipe.id} />
              <input type="hidden" name="wanted" value={wanted ? "0" : "1"} />
              <SubmitButton
                className="btn"
                label={wanted ? "Steht auf der Wunschliste" : "Möchte ich kochen"}
              >
                <WishIcon filled={wanted} />
                {/* Short on a phone, so that the three share one row. */}
                <span className="sm:hidden">{wanted ? "Vorgemerkt" : "Vormerken"}</span>
                <span className="max-sm:hidden">
                  {wanted ? "Steht auf der Wunschliste" : "Möchte ich kochen"}
                </span>
              </SubmitButton>
            </form>
            <CookView title={recipe.title} facts={facts} ingredients={recipeLines} steps={steps} />
          </div>
        )}

        {/* On an iPad the ingredients and the steps stand side by side, both at hand. */}
        <div className="tablet:grid tablet:grid-cols-2 tablet:items-start tablet:gap-6">
          <section aria-labelledby="zutaten">
            <div className="mt-6 mb-2 flex items-center gap-1">
              <h2 id="zutaten" className="text-xl font-bold tracking-tight">
                Zutaten
              </h2>
              {recipe.status === "approved" && (
                // Changing the recipe means above all its ingredients: the pen stands next to them.
                <Link
                  href={`/rezepte/${recipe.id}/bearbeiten`}
                  className="-my-1.5 flex size-11 items-center justify-center rounded-full text-muted hover:bg-accent-soft hover:text-accent"
                  aria-label="Rezept ändern"
                  title="Rezept ändern"
                >
                  <PenIcon />
                </Link>
              )}
              {/* How much is cooked, next to what it changes. */}
              <div className="ml-auto">
                <ServingsStepper />
              </div>
            </div>
            <ScaledIngredients lines={recipeLines} />
          </section>
          <div className="min-w-0">
            {editingSteps ? (
              // Changed in place, one step per line. An emptied field says the recipe has none.
              <form
                id="arbeitsschritte"
                action={saveSteps}
                className="card mt-6 flex scroll-mt-4 flex-col gap-3 p-4"
              >
                <input type="hidden" name="rezept" value={recipe.id} />
                <input type="hidden" name="zurueck" value={pageQuery()} />
                <label className="font-semibold" htmlFor="schritte">
                  Arbeitsschritte, einer pro Zeile
                </label>
                {recipe.prep_steps_doubts.length > 0 && (
                  <StepDoubts doubts={recipe.prep_steps_doubts} />
                )}
                <textarea
                  id="schritte"
                  name="schritte"
                  className={`field leading-relaxed ${stepsFailed ? "field-problem" : ""}`}
                  rows={Math.min(18, Math.max(5, steps.length * 3))}
                  defaultValue={typedSteps(steps)}
                  placeholder="Leer lassen, wenn das Rezept keine Arbeitsschritte hat."
                />
                {stepsFailed && (
                  <p role="alert" className="text-sm font-semibold text-warn">
                    Höchstens {STEPS_MAX} Schritte und {STEP_MAX_LENGTH} Zeichen pro Schritt.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <SubmitButton className="btn btn-primary">Speichern</SubmitButton>
                  <Link href={`/rezepte/${recipe.id}${pageQuery()}`} className="btn">
                    Abbrechen
                  </Link>
                </div>
              </form>
            ) : steps.length > 0 || recipe.prep_steps_doubts.length > 0 ? (
              // Folded away like the photo: the household cooks from the book on the shelf. The
              // steps are there to look something up, and for a recipe that came in as text.
              // On an iPad they stand open beside the ingredients (`.steps-beside`).
              <details
                id="arbeitsschritte"
                className="steps-beside group card mt-6 scroll-mt-4"
                open={one(query.schritte) === "offen"}
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                  <span>
                    Arbeitsschritte
                    {steps.length > 0 && (
                      <span className="font-normal text-muted"> · {steps.length}</span>
                    )}
                    {recipe.prep_steps_doubts.length > 0 && (
                      <span className="font-normal text-warn"> · nicht ganz sicher gelesen</span>
                    )}
                  </span>
                  <span className="fold-toggle text-sm font-semibold text-accent">
                    <span className="group-open:hidden">Ansehen</span>
                    <span className="hidden group-open:inline">Ausblenden</span>
                  </span>
                </summary>
                <div className="border-t border-line">
                  <StepsScaleNote steps={steps} />
                  {recipe.prep_steps_doubts.length > 0 && (
                    <div className="m-4">
                      <StepDoubts doubts={recipe.prep_steps_doubts} />
                    </div>
                  )}
                  {steps.length > 0 && (
                    <ol className="divide-y divide-line">
                      {steps.map((step, i) => (
                        <li key={i} className="flex gap-3 px-4 py-3">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">
                            {i + 1}
                          </span>
                          <p className="min-w-0 leading-relaxed">
                            <ScaledStep text={step} />
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                  {canEditSteps && (
                    <div className="border-t border-line px-4 py-2">
                      <Link
                        href={editStepsHref}
                        className="link inline-flex min-h-11 items-center gap-1.5"
                      >
                        <PenIcon />
                        Arbeitsschritte ändern
                      </Link>
                    </div>
                  )}
                </div>
              </details>
            ) : (
              !recipe.source_text && (
                // A pasted recipe from before steps were stored has them in its text below.
                <p
                  id="arbeitsschritte"
                  className="mt-6 flex flex-wrap items-center gap-x-3 text-muted"
                >
                  Keine Arbeitsschritte vorhanden.
                  {canEditSteps && (
                    <Link href={editStepsHref} className="link inline-flex min-h-11 items-center">
                      Eintragen
                    </Link>
                  )}
                </p>
              )
            )}
          </div>
        </div>
      </ServingsScale>

      {recipe.source_text && (
        // A recipe that came in as text has no photo. Its text is kept as it was pasted.
        <details className="group card mt-6">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
            {steps.length > 0 ? "Originaltext" : "Arbeitsschritte und Originaltext"}
            <span className="text-sm font-semibold text-accent">
              <span className="group-open:hidden">Ansehen</span>
              <span className="hidden group-open:inline">Ausblenden</span>
            </span>
          </summary>
          <p className="border-t border-line p-4 whitespace-pre-wrap">{recipe.source_text}</p>
        </details>
      )}

      {photoRows.length > 0 && (
        // Folded away: the ingredients above are what is cooked from. The page is there to
        // look something up, turned upright and cut to this recipe where it shares the page.
        <details className="group card mt-6">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
            Originalfoto
            <span className="text-sm font-semibold text-accent">
              <span className="group-open:hidden">Ansehen</span>
              <span className="hidden group-open:inline">Ausblenden</span>
            </span>
          </summary>
          <div className="space-y-4 border-t border-line p-4">
            {photoRows.map((photo, i) => (
              <figure key={photo.storage_path}>
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
                <img
                  src={urls[photo.crop_path ?? photo.storage_path]}
                  alt={`Seite ${i + 1} von ${recipe.title}`}
                  loading="lazy"
                  className="w-full rounded-lg border border-line"
                />
                <figcaption className="mt-2">
                  <a
                    href={urls[photo.storage_path]}
                    target="_blank"
                    rel="noreferrer"
                    className="link text-sm"
                  >
                    {photo.crop_path ? "Ganze Seite ansehen" : "In voller Größe ansehen"}
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}

/** What was not read with certainty in the steps, to compare with the photo. */
function StepDoubts({ doubts }: { doubts: string[] }) {
  return (
    <div role="note" className="rounded-lg bg-warn-soft px-4 py-3 text-warn">
      <p className="font-semibold">Bitte mit dem Originalfoto vergleichen.</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {doubts.map((doubt) => (
          <li key={doubt}>{doubt}</li>
        ))}
      </ul>
    </div>
  );
}
