import { nameForOne, normalizeName } from "@/domain/catalog";
import { existsSync } from "node:fs";
import {
  groupNumbers,
  mergedGramsPer,
  mergedPantry,
  mergedSynonyms,
  spellingCandidates,
} from "@/domain/library/ingredient-merge";
import { convert, isUnit, type GramsPer, type Unit } from "@/domain/units";
import { MERGE_GROUPS, type MergeGroup } from "./ingredient-merges";
import { flag, option } from "./lib/cli";
import { adminDb, allRows, householdFromArgs } from "./lib/db";

/**
 * Lists the groups of `scripts/ingredient-merges.ts`: per ingredient whether it is in the
 * Vorrat, how it is bought, the recipes that use it, and what else points at it (foods of
 * meals, notes' ticks, shop choices). Warns where a merge would change what a line means:
 * amounts the kept ingredient cannot convert, a different Vorrat mark, a different shop.
 * Also names the groups spelling alone suggests that are not in the list.
 *
 *   npm run library:merge-ingredients -- "Stührmann"                         dry run
 *   npm run library:merge-ingredients -- "Stührmann" --groups 1-72,73         dry run of these
 *   npm run library:merge-ingredients -- "Stührmann" --groups 1-72 --apply   merge them
 *
 * `--apply` needs the groups named and a backup of today (`npm run backup`, run from the same
 * folder). Each ingredient is merged in one transaction (`merge_ingredient`): its recipe
 * lines keep the name they showed, so recipes and notes read as before. Run again, a group
 * already merged is skipped.
 */

const db = adminDb("Supabase settings must be set in .env.local. See .env.example.");

/** Amounts that count as "some" on the line where they cannot be converted. */
const SOME = new Set<Unit>(["EL", "TL", "Prise", "Msp", "Handvoll"]);

async function main() {
  const { householdId } = await householdFromArgs(
    db,
    'Usage: npm run library:merge-ingredients -- "<household name>" [--groups 1-72,73] [--apply]',
  );
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const picked = option("groups");
  const only = picked === undefined ? null : groupNumbers(picked);
  const apply = flag("apply");
  if (apply && !only) {
    console.error("--apply needs the groups to merge: --groups 1-72,73");
    process.exit(1);
  }
  const backup = `backup/essensplan-${today}.dump`;
  if (apply && !existsSync(backup)) {
    console.error(`No backup of today (${backup}): run npm run backup first.`);
    process.exit(1);
  }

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
  const recipesOf = (one: Row) => new Set((linesOf.get(one.id) ?? []).map((l) => l.recipe_id)).size;
  // Every other name of the catalog, to find one a merge would give two ingredients.
  const owners = new Map<string, Row>();
  for (const one of catalog)
    for (const name of [one.name, ...one.synonyms]) owners.set(normalizeName(name), one);
  const toMerge: { number: number; group: MergeGroup }[] = [];
  let number = 0;
  for (const kind of kinds) {
    let headed = false;
    for (const group of MERGE_GROUPS.filter((one) => one.kind === kind)) {
      number++;
      if (only && !only.has(number)) continue;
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
      toMerge.push({ number, group });
      if (!headed) console.log(`\n## ${titles[kind]}\n`);
      headed = true;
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
      const members = new Set([keep, ...others].map((member) => member.id));
      for (const name of synonyms) {
        const owner = owners.get(normalizeName(name));
        if (owner && !members.has(owner.id))
          warnings.push(`„${name}“ ist auch ein Name von ${owner.name}`);
      }
      const pantry = mergedPantry(
        [keep, ...others].map((member) => ({
          pantry: member.is_pantry_staple,
          recipes: recipesOf(member),
        })),
        group.pantry,
      );
      if (others.some((member) => member.is_pantry_staple !== keep.is_pantry_staple))
        warnings.push(`danach ${pantry ? "im Vorrat" : "nicht im Vorrat"}`);
      for (const warning of warnings) console.log(`      ! ${warning}`);
      console.log("");
    }
  }

  if (!only) {
    const unlisted = spellingCandidates(catalog).filter((group) =>
      group.some((one) => !listed.has(one.id)),
    );
    console.log(`## Nach der Schreibung ähnlich, nicht in der Liste\n`);
    for (const group of unlisted) console.log(`- ${group.map((one) => one.name).join(" | ")}`);
  }
  if (!apply) {
    console.log(`\nDry run: nothing was changed. ${toMerge.length} groups.`);
    return;
  }
  let done = 0;
  for (const { number, group } of toMerge) done += await mergeGroup(householdId, number, group);
  console.log(`\nMerged ${done} ingredients.`);
}

/**
 * Merges one group, one ingredient after the other, each read fresh: a kept ingredient may
 * have taken names in a group before. Returns how many were merged.
 */
async function mergeGroup(householdId: string, number: number, group: MergeGroup) {
  const read = async (name: string) => {
    const found = await db
      .from("ingredient")
      .select("id, name, synonyms, is_pantry_staple, grams_per")
      .eq("household_id", householdId)
      .ilike("name", name.replace(/[%_\\]/g, "\\$&"))
      .maybeSingle();
    if (found.error) throw new Error(`read ${name}: ${found.error.message}`);
    return found.data;
  };
  const recipes = async (id: string) => {
    const lines = await allRows(
      (from, to) =>
        db
          .from("recipe_ingredient")
          .select("id, recipe_id")
          .eq("ingredient_id", id)
          .order("id")
          .range(from, to),
      "count recipes",
    );
    return new Set(lines.map((line) => line.recipe_id)).size;
  };
  const keep = await read(group.keep);
  if (!keep) throw new Error(`${number}. ${group.keep} is not in the catalog`);
  const merged = (await Promise.all(group.merge.map(read))).filter((one) => one !== null);
  if (merged.length === 0) {
    console.log(`${number}. ${group.keep}: merged before, skipped`);
    return 0;
  }
  const members = [keep, ...merged];
  const pantry = mergedPantry(
    await Promise.all(
      members.map(async (one) => ({
        pantry: one.is_pantry_staple,
        recipes: await recipes(one.id),
      })),
    ),
    group.pantry,
  );
  for (let at = 0; at < merged.length; at++) {
    const sofar = merged.slice(0, at + 1);
    const stored = await db.rpc("merge_ingredient", {
      keep: keep.id,
      merged: merged[at].id,
      synonyms: mergedSynonyms(keep, sofar),
      pantry,
      grams: mergedGramsPer(
        keep.grams_per as GramsPer,
        sofar.map((one) => one.grams_per as GramsPer),
      ),
    });
    if (stored.error) throw new Error(`${number}. ${merged[at].name}: ${stored.error.message}`);
  }
  console.log(`${number}. ${keep.name} ← ${merged.map((one) => one.name).join(", ")}`);
  return merged.length;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
