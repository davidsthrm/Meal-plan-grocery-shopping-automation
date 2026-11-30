/**
 * The filter as a few questions with one answer each (30 November 2026): on an iPad and a
 * laptop "Zeit", "Ernährung" and "Zutat" as words in the search row and everything else under
 * "Mehr"; on a phone one sheet with the switches, five questions and "Weitere Filter". The
 * groups are those of `facets`, by their keys.
 */

/** The switches of `facets` ("Passt zur Saison", "Lange nicht gekocht", "Favoriten"). */
export const SWITCHES = "auswahl";

/** The words in the search row from the tablet width on, and the group each one asks. */
export const WORDS: readonly { key: string; word: string }[] = [
  { key: "zeit", word: "Zeit" },
  { key: "kost", word: "Ernährung" },
  // "Hauptzutat" is a long word for a button in a row.
  { key: "gruppe-Hauptzutat", word: "Zutat" },
];

/** The questions of the phone's sheet, each one line; the rest is under "Weitere Filter". */
export const QUESTIONS: readonly string[] = [
  "zeit",
  "kost",
  "art",
  "gruppe-Hauptzutat",
  "gruppe-Küche",
];

/**
 * The groups split for one arrangement: the switches, the groups asked on their own in the
 * order of `first`, and the rest in the order they came. A page without one of them has none.
 */
export function arrange<G extends { key: string }>(
  groups: readonly G[],
  first: readonly string[],
): { switches: G | null; first: G[]; rest: G[] } {
  return {
    switches: groups.find((group) => group.key === SWITCHES) ?? null,
    first: first.flatMap((key) => groups.filter((group) => group.key === key)),
    rest: groups.filter((group) => group.key !== SWITCHES && !first.includes(group.key)),
  };
}

/** The choices a list offers: those with recipes behind them, and those that are on. */
export function offered<O extends { count: number; on: boolean }>(options: readonly O[]): O[] {
  return options.filter((option) => option.on || option.count > 0);
}

/** A question's answer: what is on, or "egal". */
export function answer(on: readonly string[]): string {
  return on.length > 0 ? on.join(", ") : "egal";
}
