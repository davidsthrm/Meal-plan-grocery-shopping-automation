import { describe, expect, it } from "vitest";
import type { IsoDate } from "../dates";
import { buildShoppingList } from "./build";
import { presentByAisle } from "./present";
import { placeRests, type NoteStates } from "./rests";
import { line, testIndex } from "./test-catalog";
import { DEFAULT_SHOPPING_DAYS, noteId, tripsBetween } from "./trips";
import type { LineState } from "./types";

// Monday's errand bought the cream for a dinner for four; the dinner went to eight later.
const MONDAY = "2026-11-30";
const MONDAY_NOTE = `${MONDAY}.supermarket`;
const REST = `sahne@main+200ml~${MONDAY_NOTE}`;

const dinner = (date: IsoDate, servings: number) =>
  buildShoppingList({
    index: testIndex,
    trips: tripsBetween(DEFAULT_SHOPPING_DAYS, "2026-11-23", "2026-12-13"),
    recipes: [
      {
        id: "auflauf",
        title: "Auflauf",
        kind: "cookbook",
        servings: { min: 4, max: 4, unit: null },
        ingredients: [line("sahne", 200, "ml")],
      },
    ],
    slots: [
      {
        id: "s",
        date,
        meal: "dinner",
        kind: "recipes",
        items: [{ recipeId: "auflauf", servings, plannedOn: "2026-11-28" }],
      },
    ],
  });

const bought: Record<string, LineState> = {
  "sahne@main": { checked: true, covers: { quantity: 200, unit: "ml" }, decidedAt: 1 },
};

/** Each note's lines as they read, "[x]" for bought: "2026-12-02.supermarket [ ] 200 ml Sahne". */
function notes(date: IsoDate, today: IsoDate, more: [string, Record<string, LineState>][] = []) {
  const states: NoteStates = new Map([[MONDAY_NOTE, bought], ...more]);
  const lines = placeRests(dinner(date, 8), states, today, DEFAULT_SHOPPING_DAYS, testIndex);
  const ids = [
    ...new Set(lines.map((entry) => noteId({ date: entry.shoppingDate, place: entry.place }))),
  ];
  return ids.flatMap((id) => {
    const own = lines.filter(
      (entry) => noteId({ date: entry.shoppingDate, place: entry.place }) === id,
    );
    const view = presentByAisle(own, states.get(id) ?? {}, testIndex);
    return [
      ...view.groups
        .flatMap((group) => group.lines)
        .map((entry) => `${id} ${entry.checked ? "[x]" : "[ ]"} ${entry.text}`),
      ...view.atHome.map((entry) => `${id} Haben wir schon: ${entry.text}`),
      ...view.notBought.map((entry) => `${id} Nicht gekauft: ${entry.view.text}`),
    ];
  });
}

describe("placeRests", () => {
  it("leaves a rest on its note while the errand's day is today or to come", () => {
    expect(notes("2026-12-03", MONDAY)).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${MONDAY_NOTE} [ ] 200 ml Sahne`,
    ]);
  });

  it("puts it on the supermarket today where no errand is in time for Thursday's dinner", () => {
    // The household's Wednesday: Friday's errand comes after the dinner.
    expect(notes("2026-12-03", "2026-12-02")).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      "2026-12-02.supermarket [ ] 200 ml Sahne",
    ]);
  });

  it("puts it on the next errand in time for its meal", () => {
    expect(notes("2026-12-05", "2026-12-01")).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      "2026-12-04.supermarket [ ] 200 ml Sahne",
    ]);
  });

  it("keeps it where it was ticked, removed or put on the shelf, once", () => {
    const friday = "2026-12-04.supermarket";
    const on = (state: LineState): [string, Record<string, LineState>][] => [
      [friday, { [REST]: { ...state, decidedAt: 2 } }],
    ];
    // Ticked on Friday, looked at on Saturday: bought there, and not open on Monday's note.
    const ticked = on({ checked: true, covers: { quantity: 200, unit: "ml" } });
    expect(notes("2026-12-05", "2026-12-05", ticked)).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${friday} [x] 200 ml Sahne`,
    ]);
    expect(notes("2026-12-05", "2026-12-05", on({ removed: true }))).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${friday} Nicht gekauft: 200 ml Sahne`,
    ]);
    expect(notes("2026-12-05", "2026-12-05", on({ atHome: true }))).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${friday} Haben wir schon: 200 ml Sahne`,
    ]);
  });

  it("opens what the plan adds after the rest was bought on the errand it went to", () => {
    const friday = "2026-12-04.supermarket";
    const ticked: [string, Record<string, LineState>][] = [
      [friday, { [REST]: { checked: true, covers: { quantity: 200, unit: "ml" }, decidedAt: 2 } }],
    ];
    const states: NoteStates = new Map([[MONDAY_NOTE, bought], ...ticked]);
    const lines = placeRests(
      dinner("2026-12-05", 12),
      states,
      "2026-12-05",
      DEFAULT_SHOPPING_DAYS,
      testIndex,
    );
    expect(
      lines.map((entry) => `${entry.shoppingDate} ${entry.key} ${entry.purchase?.quantity}`),
    ).toEqual([
      `${MONDAY} sahne@main 200`,
      `2026-12-04 ${REST} 200`,
      `2026-12-05 ${REST}+200ml~${friday} 200`,
    ]);
  });

  it("leaves a rest on its note where it was decided there, or its meal is past", () => {
    const own: [string, Record<string, LineState>][] = [
      [MONDAY_NOTE, { ...bought, "sahne@main+200ml": { removed: true } }],
    ];
    expect(notes("2026-12-03", "2026-12-02", own)).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${MONDAY_NOTE} Nicht gekauft: 200 ml Sahne`,
    ]);
    expect(notes("2026-12-03", "2026-12-04")).toEqual([
      `${MONDAY_NOTE} [x] 200 ml Sahne`,
      `${MONDAY_NOTE} [ ] 200 ml Sahne`,
    ]);
  });
});
