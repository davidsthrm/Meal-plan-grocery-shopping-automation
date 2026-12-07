import { nameForOne, normalizeName } from "@/domain/catalog";
import {
  mergedGramsPer,
  mergedSynonyms,
  spellingCandidates,
} from "@/domain/library/ingredient-merge";
import { convert, isUnit, type GramsPer, type Unit } from "@/domain/units";
import { MERGE_GROUPS, type MergeGroup } from "./ingredient-merges";
import { adminDb, allRows, householdFromArgs } from "./lib/db";

/**
 * Lists the groups of `scripts/ingredient-merges.ts`: per ingredient whether it is in the
 * Vorrat, how it is bought, the recipes that use it, and what else points at it (foods of
 * meals, notes' ticks, shop choices). Warns where a merge would change what a line means:
 * amounts the kept ingredient cannot convert, a different Vorrat mark, a different shop.
 * Also names the groups spelling alone suggests that are not in the list.
 *
 *   npm run library:merge-ingredients -- "Stührmann"     dry run, reads only
 */

const db = adminDb("Supabase settings must be set in .env.local. See .env.example.");

/** Amounts that count as "some" on the line where they cannot be converted. */
const SOME = new Set<Unit>(["EL", "TL", "Prise", "Msp", "Handvoll"]);

async function main() {
  const { householdId } = await householdFromArgs(
    db,
    'Usage: npm run library:merge-ingredients -- "<household name>"',
  );
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

  const [catalog, lines, recipes, foods, states, lists, history, aisles, shops] = await Promise.all(
    [
      allRows(
        (from, to) =>
          db
            .from("ingredient")
            .select(
              "id, name, synonyms, is_pantry_staple, buying_mode, default_unit, grams_per, aisle_group_id, preferred_shop_id, whole_ingredient_id",
            )
            .eq("household_id", householdId)
            .order("id")
            .range(from, to),
        "load ingredients",
      ),
      allRows(
        (from, to) =>
          db
            .from("recipe_ingredient")
            .select("id, recipe_id, ingredient_id, quantity, unit, original_text")
            .eq("household_id", householdId)
            .not("ingredient_id", "is", null)
            .order("id")
            .range(from, to),
        "load recipe lines",
      ),
      allRows(
        (from, to) =>
          db
            .from("recipe")
            .select("id, title")
            .eq("household_id", householdId)
            .order("id")
            .range(from, to),
        "load recipes",
      ),
      allRows(
        (from, to) =>
          db
            .from("plan_slot_food")
            .select("id, ingredient_id, planned_on")
            .eq("household_id", householdId)
            .not("ingredient_id", "is", null)
            .order("id")
            .range(from, to),
        "load foods",
      ),
      allRows(
        (from, to) =>
          db
            .from("shopping_line_state")
            .select("shopping_list_id, line_key")
            .eq("household_id", householdId)
            .order("shopping_list_id")
            .order("line_key")
            .range(from, to),
        "load line states",
      ),
      allRows(
        (from, to) =>
          db
            .from("shopping_list")
            .select("id, shopping_date")
            .eq("household_id", householdId)
            .order("id")
            .range(from, to),
        "load notes",
      ),
      allRows(
        (from, to) =>
          db
            .from("shop_item_history")
            .select("item_key, choice")
            .eq("household_id", householdId)
            .order("item_key")
            .order("choice")
            .range(from, to),
        "load shop choices",
      ),
      allRows(
        (from, to) =>
          db
            .from("aisle_group")
            .select("id, name")
            .eq("household_id", householdId)
            .order("id")
            .range(from, to),
        "load aisle groups",
      ),
      allRows(
        (from, to) =>
          db
            .from("shop")
            .select("id, name")
            .eq("household_id", householdId)
            .order("id")
            .range(from, to),
        "load shops",
      ),
    ],
  );

  const byName = new Map(catalog.map((one) => [normalizeName(one.name), one]));
  const titleOf = new Map(recipes.map((recipe) => [recipe.id, recipe.title]));
  const aisleOf = new Map(aisles.map((aisle) => [aisle.id, aisle.name]));
  const shopOf = new Map(shops.map((shop) => [shop.id, shop.name]));
  const dateOf = new Map(lists.map((list) => [list.id, list.shopping_date]));
  const linesOf = Map.groupBy(lines, (line) => line.ingredient_id as string);
  const idOfKey = (key: string) => key.split(/[@#]/)[0];

  type Row = (typeof catalog)[number];
  const describe = (one: Row, keep: Row | null, gramsKeep: GramsPer = {}) => {
    const own = linesOf.get(one.id) ?? [];
    const titles = [...new Set(own.map((line) => titleOf.get(line.recipe_id) ?? "?"))];
    const units = [...new Set(own.map((line) => line.unit ?? "ohne"))].join(", ");
    const notes = states.filter((state) => idOfKey(state.line_key) === one.id);
    const open = notes.filter((state) => (dateOf.get(state.shopping_list_id) ?? "") >= today);
    const foodCount = foods.filter((food) => food.ingredient_id === one.id).length;
    const choices = history.filter((row) => row.item_key === one.id).length;
    const wholeOf = catalog.filter((other) => other.whole_ingredient_id === one.id);
    console.log(
      `  ${keep ? "←" : "•"} ${one.name}${one.is_pantry_staple ? " [Vorrat]" : ""}` +
        `  (${one.buying_mode}/${one.default_unit}, ${aisleOf.get(one.aisle_group_id)}, ` +
        `${shopOf.get(one.preferred_shop_id)})`,
    );
    console.log(
      `      ${titles.length} Rezepte, ${own.length} Zeilen in ${units || "-"}` +
        (titles.length
          ? `: ${titles.slice(0, 6).join(" | ")}${titles.length > 6 ? " | …" : ""}`
          : ""),
    );
    const refs = [
      foodCount && `${foodCount} Essen ohne Rezept`,
      notes.length && `${notes.length} Merker auf Zetteln (${open.length} ab heute)`,
      choices && `${choices} Ladenwahl`,
      wholeOf.length && `ganz zu: ${wholeOf.map((other) => other.name).join(", ")}`,
    ].filter(Boolean);
    if (refs.length) console.log(`      auch: ${refs.join("; ")}`);
    if (!keep) return [];

    const warnings: string[] = [];
    if (one.is_pantry_staple !== keep.is_pantry_staple) warnings.push("Vorrat unterschiedlich");
    if (one.preferred_shop_id !== keep.preferred_shop_id)
      warnings.push(
        `Laden: ${shopOf.get(one.preferred_shop_id)} statt ${shopOf.get(keep.preferred_shop_id)}`,
      );
    const gramsOne = (one.grams_per ?? {}) as GramsPer;
    const stranded = own.filter((line) => {
      if (!line.unit || !isUnit(line.unit) || line.quantity === null) return false;
      const unit = line.unit;
      if (SOME.has(unit)) return false;
      const to = keep.default_unit as Unit;
      return convert(1, unit, to, gramsKeep) === null;
    });
    if (stranded.length)
      warnings.push(
        `${stranded.length} Zeilen nicht in ${keep.default_unit} umrechenbar (eigene Zeile auf dem Zettel): ` +
          stranded
            .slice(0, 3)
            .map((line) => `"${line.original_text}"`)
            .join(", "),
      );
    for (const unit of ["Stück", "Scheibe", "Blatt"] as const) {
      const before = gramsOne[unit];
      const after = gramsKeep[unit];
      const uses = own.some((line) => line.unit === unit);
      if (uses && before && after && Math.abs(before - after) / Math.max(before, after) > 0.5)
        warnings.push(`1 ${unit} wiegt ${before} g, beim behaltenen ${after} g`);
    }
    return warnings;
  };

  const kinds: MergeGroup["kind"][] = ["spelling", "or", "same", "part", "ask"];
  const titles = {
    spelling: "Gleicher Name, anders geschrieben",
    or: "„A oder B“ als eigene Zutat: A wird gekauft",
    same: "Ein Produkt, zwei Namen",
    part: "Ein Teil von dem, was ganz gekauft wird",
    ask: "Nah dran: zu entscheiden",
  };
  const listed = new Set<string>();
  let number = 0;
  for (const kind of kinds) {
    console.log(`\n## ${titles[kind]}\n`);
    for (const group of MERGE_GROUPS.filter((one) => one.kind === kind)) {
      number++;
      const keep = byName.get(normalizeName(group.keep));
      const merged = group.merge.map((name) => byName.get(normalizeName(name)));
      if (!keep || merged.some((one) => !one)) {
        const missing = [group.keep, ...group.merge].filter(
          (name) => !byName.has(normalizeName(name)),
        );
        console.log(`${number}. ${group.keep}: nicht im Katalog: ${missing.join(", ")}\n`);
        continue;
      }
      const others = merged as Row[];
      for (const one of [keep, ...others]) listed.add(one.id);
      console.log(`${number}. ${group.keep} ← ${group.merge.join(", ")}`);
      describe(keep, null);
      const grams = mergedGramsPer(
        keep.grams_per as GramsPer,
        others.map((one) => one.grams_per as GramsPer),
      );
      const warnings = others.flatMap((one) => describe(one, keep, grams));
      const synonyms = mergedSynonyms(keep, others);
      const one = nameForOne({ name: keep.name, synonyms });
      if (one !== nameForOne(keep)) warnings.push(`Einzahl würde „${one}“`);
      for (const warning of warnings) console.log(`      ! ${warning}`);
      console.log("");
    }
  }

  const unlisted = spellingCandidates(catalog).filter((group) =>
    group.some((one) => !listed.has(one.id)),
  );
  console.log(`## Nach der Schreibung ähnlich, nicht in der Liste\n`);
  for (const group of unlisted) console.log(`- ${group.map((one) => one.name).join(" | ")}`);
  console.log(`\nDry run: nothing was changed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
