import { describe, expect, it } from "vitest";
import type { Shop } from "../catalog";
import { buildShoppingList } from "./build";
import { presentByAisle } from "./present";
import { rollOn, rollOnDay, type HouseholdNow } from "./roll-on";
import { testIndex } from "./test-catalog";
import {
  DEFAULT_SHOPPING_DAYS,
  noteId,
  tripsBetween,
  withMovedErrands,
  type ShoppingTrip,
} from "./trips";
import type { LineState, ManualEntry } from "./types";

const MONDAY = "2026-12-07";
const TUESDAY = "2026-12-08";
const WEDNESDAY = "2026-12-09";
const THURSDAY = "2026-12-10";
const FRIDAY = "2026-12-11";
const SATURDAY = "2026-12-05";

const at = (today: string, hour: number): HouseholdNow => ({ today, hour });

const aldi: Shop = { ...testIndex.shopById.get("aldi")!, supermarketRank: 1 };
// The farm shop the household buys its eggs at, with a section of its own on the note.
const dilgers: Shop = {
  id: "dilgers",
  name: "Dilgers Hof",
  shortLabel: "Dilgers",
  sortOrder: 9,
  aisleSortOverrides: {},
  supermarketRank: 2,
  aisleGroupIds: ["molkerei"],
};
const supermarkets = [aldi, dilgers];

const standing = tripsBetween(DEFAULT_SHOPPING_DAYS, "2026-11-30", "2026-12-20");
const monday: ShoppingTrip = { date: MONDAY, place: "supermarket" };

/** A note with lines typed onto it, as the page shows it with the decisions taken. */
function note(trip: ShoppingTrip, texts: string[], states: Record<string, LineState> = {}) {
  const entries: ManualEntry[] = texts.map((text, i) => ({
    id: `e${i}`,
    text,
    shoppingDate: trip.date,
    place: trip.place,
  }));
  const lines = buildShoppingList({
    index: testIndex,
    recipes: [],
    slots: [],
    trips: standing,
    manualEntries: entries,
  }).filter((line) => line.shoppingDate === trip.date && line.place === trip.place);
  return { trip, view: presentByAisle(lines, states, testIndex) };
}

const keysOf = (roll: { lines: { key: string }[] }) => roll.lines.map((line) => line.key).sort();

describe("rollOnDay", () => {
  it("leaves a note alone until 21:00 on its day", () => {
    expect(rollOnDay(MONDAY, at(MONDAY, 20))).toBeNull();
    expect(rollOnDay(TUESDAY, at(MONDAY, 23))).toBeNull();
  });

  it("sends it to the next day from 21:00 on", () => {
    expect(rollOnDay(MONDAY, at(MONDAY, 21))).toBe(TUESDAY);
    expect(rollOnDay(MONDAY, at(TUESDAY, 0))).toBe(TUESDAY);
  });

  it("skips Sunday, when the shops are closed", () => {
    expect(rollOnDay(SATURDAY, at(SATURDAY, 21))).toBe(MONDAY);
    expect(rollOnDay("2026-12-04", at("2026-12-06", 10))).toBe(MONDAY);
  });

  it("lands on the first day not over, several days on", () => {
    expect(rollOnDay(MONDAY, at(THURSDAY, 10))).toBe(THURSDAY);
    expect(rollOnDay(MONDAY, at(THURSDAY, 22))).toBe(FRIDAY);
  });
});

describe("rollOn", () => {
  it("moves a note nothing on was bought, the errand with it", () => {
    const rolls = rollOn([note(monday, ["Nudeln", "Eier"])], at(MONDAY, 21), supermarkets);
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ from: monday, to: TUESDAY, whole: true });
    expect(keysOf(rolls[0])).toEqual(["eier@main", "manual:e0"]);
  });

  it("moves only the lines of a shop where nothing was bought", () => {
    // Dilgers Hof's eggs were bought, nothing at Aldi.
    const shopped = note(monday, ["Nudeln", "Reis", "Eier"], { "eier@main": { checked: true } });
    const rolls = rollOn([shopped], at(MONDAY, 22), supermarkets);
    expect(rolls).toHaveLength(1);
    expect(rolls[0]).toMatchObject({ from: monday, to: TUESDAY, whole: false });
    expect(keysOf(rolls[0])).toEqual(["manual:e0", "manual:e1"]);
  });

  it("leaves a shop where something was bought, though something there is open", () => {
    const partly = note(monday, ["Nudeln", "Reis", "Eier"], { "manual:e0": { checked: true } });
    // Aldi had something bought; Dilgers Hof nothing, so its eggs go on.
    expect(rollOn([partly], at(MONDAY, 22), supermarkets).map(keysOf)).toEqual([["eier@main"]]);
    const both = note(monday, ["Nudeln", "Reis", "Eier"], {
      "manual:e0": { checked: true },
      "eier@main": { checked: true },
    });
    expect(rollOn([both], at(MONDAY, 22), supermarkets)).toEqual([]);
  });

  it("leaves a note of another place where something was bought", () => {
    const market: ShoppingTrip = { date: SATURDAY, place: "market" };
    const partly = note(market, ["Karotten", "Äpfel"], { "karotten@main": { checked: true } });
    expect(rollOn([partly], at(SATURDAY, 22), supermarkets)).toEqual([]);
  });

  it("does nothing for a note with nothing open, or before its evening", () => {
    const done = note(monday, ["Nudeln"], { "manual:e0": { checked: true } });
    expect(rollOn([done], at(MONDAY, 22), supermarkets)).toEqual([]);
    expect(rollOn([note(monday, [])], at(MONDAY, 22), supermarkets)).toEqual([]);
    expect(rollOn([note(monday, ["Nudeln"])], at(MONDAY, 20), supermarkets)).toEqual([]);
  });

  it("leaves the notes from before the rule", () => {
    const before: ShoppingTrip = { date: "2026-11-30", place: "supermarket" };
    expect(rollOn([note(before, ["Nudeln"])], at(MONDAY, 10), supermarkets)).toEqual([]);
  });

  it("moves a market note on Saturday evening to Monday", () => {
    const market: ShoppingTrip = { date: SATURDAY, place: "market" };
    const rolls = rollOn([note(market, ["Karotten"])], at(SATURDAY, 21), supermarkets);
    expect(rolls).toMatchObject([{ from: market, to: MONDAY, whole: true }]);
  });

  it("moves an errand moved before on again, from the day it is on now", () => {
    const moved = withMovedErrands(standing, new Map([[noteId(monday), TUESDAY]])).find(
      (trip) => trip.date === TUESDAY && trip.place === "supermarket",
    )!;
    expect(moved.reachFrom).toBe(MONDAY);
    const rolls = rollOn([note(moved, ["Nudeln"])], at(TUESDAY, 21), supermarkets);
    expect(rolls).toMatchObject([{ to: WEDNESDAY, whole: true }]);
    expect(noteId(rolls[0].from)).toBe(noteId({ date: TUESDAY, place: "supermarket" }));
    // Moved on from there, the errand of Monday is on Wednesday.
    const chain = new Map([
      [noteId(monday), TUESDAY],
      [noteId(rolls[0].from), WEDNESDAY],
    ]);
    expect(withMovedErrands(standing, chain).map(noteId)).toContain(
      noteId({ date: WEDNESDAY, place: "supermarket" }),
    );
  });

  it("looks at a note read in two weeks once", () => {
    const twice = note(monday, ["Nudeln"]);
    expect(rollOn([twice, twice], at(MONDAY, 22), supermarkets)).toHaveLength(1);
  });

  it("leaves the rest of a line bought to find its errand by itself", () => {
    const rest = note(monday, ["Nudeln"]);
    const lines = rest.view.groups.flatMap((group) => group.lines);
    const restOnly = {
      trip: monday,
      view: {
        ...rest.view,
        groups: [
          {
            ...rest.view.groups[0],
            lines: [{ ...lines[0], line: { ...lines[0].line, key: "eier@main+2Stück" } }],
          },
        ],
      },
    };
    expect(rollOn([restOnly], at(MONDAY, 22), supermarkets)).toEqual([]);
  });
});
