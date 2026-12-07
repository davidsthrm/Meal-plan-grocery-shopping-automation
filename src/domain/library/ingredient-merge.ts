import { normalizeName } from "../catalog";
import { sameProductName } from "../import/map-ingredient";
import type { GramsPer } from "../units";

/**
 * Combining catalog ingredients that are one product under two names (`npm run
 * library:merge-ingredients`). Which names are one product is decided by the household from a
 * list; this module only finds the candidates that spelling alone suggests and says what the
 * kept ingredient's names are afterwards.
 */

export interface CatalogName {
  id: string;
  name: string;
  synonyms: readonly string[];
}

/**
 * A name as spelling compares it: `normalizeName`, and a "-Käse" after a cheese's own name
 * says nothing ("Pecorino-Käse" is Pecorino). Joined to the word it is another product:
 * "Butterkäse" is no butter.
 */
function spellingKey(name: string): string {
  return normalizeName(name.replace(/[-\s]+käse$/iu, ""));
}

/** Whether two names differ only in spelling, singular or plural, "Bio-" or a "-Käse". */
function sameBySpelling(a: string, b: string): boolean {
  return spellingKey(a) === spellingKey(b) || sameProductName(a, b);
}

/**
 * Groups of ingredients that spelling suggests are one product: a name another ingredient
 * has as a name or other name, written the same but for case, umlauts, hyphens, spaces,
 * brackets, singular or plural, "Bio-" or a "-Käse". Only candidates: neighbours such as
 * "Gouda" and "Gouda (Scheiben)" are among them and are for the household to keep apart.
 * Each group lists its ingredients in catalog order.
 */
export function spellingCandidates(catalog: readonly CatalogName[]): CatalogName[][] {
  const parent = catalog.map((_, at) => at);
  const root = (at: number): number => (parent[at] === at ? at : (parent[at] = root(parent[at])));
  for (let a = 0; a < catalog.length; a++) {
    for (let b = a + 1; b < catalog.length; b++) {
      const namesA = [catalog[a].name, ...catalog[a].synonyms];
      const namesB = [catalog[b].name, ...catalog[b].synonyms];
      const same =
        namesB.some((name) => sameBySpelling(catalog[a].name, name)) ||
        namesA.some((name) => sameBySpelling(catalog[b].name, name));
      if (same) parent[root(b)] = root(a);
    }
  }
  const groups = new Map<number, CatalogName[]>();
  catalog.forEach((ingredient, at) => {
    const key = root(at);
    groups.set(key, [...(groups.get(key) ?? []), ingredient]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

/**
 * The other names of the kept ingredient once the others are merged into it: its own, then
 * each merged ingredient's name and other names, once each, never its own name. So the
 * import keeps mapping every name the catalog knew to the kept ingredient.
 */
export function mergedSynonyms(keep: CatalogName, merged: readonly CatalogName[]): string[] {
  const seen = new Set([normalizeName(keep.name)]);
  const synonyms: string[] = [];
  for (const name of [...keep.synonyms, ...merged.flatMap((one) => [one.name, ...one.synonyms])]) {
    const key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    synonyms.push(name);
  }
  return synonyms;
}

/**
 * What one unit of the kept ingredient weighs once the others are merged into it: its own
 * values, and for a unit it has none for, the first merged ingredient's. So "3 Fenchel" in
 * pieces still adds up with Fenchelknolle in Knollen, where each knew only its own unit.
 */
export function mergedGramsPer(keep: GramsPer, merged: readonly GramsPer[]): GramsPer {
  return Object.assign({}, ...[...merged].reverse(), keep);
}

/**
 * Whether the kept ingredient is in the Vorrat once the others are merged into it: as the one
 * the most recipes use is, the kept one where two tie. The household may say otherwise.
 */
export function mergedPantry(
  members: readonly { pantry: boolean; recipes: number }[],
  told?: boolean,
): boolean {
  if (told !== undefined) return told;
  const most = members.reduce((best, one) => (one.recipes > best.recipes ? one : best));
  return most.pantry;
}

/**
 * The group numbers a command line names: "1-72,73,74" is 1 to 74. Throws on anything else,
 * so that a typo merges nothing.
 */
export function groupNumbers(text: string): Set<number> {
  const numbers = new Set<number>();
  for (const part of text.split(",").map((one) => one.trim())) {
    const range = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!range) throw new Error(`not a group number or range: "${part}"`);
    const from = Number(range[1]);
    const to = Number(range[2] ?? range[1]);
    if (to < from) throw new Error(`range goes backwards: "${part}"`);
    for (let at = from; at <= to; at++) numbers.add(at);
  }
  return numbers;
}
