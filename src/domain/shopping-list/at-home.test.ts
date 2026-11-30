import { describe, expect, it } from "vitest";
import { groupAtHome, noteAfter, noteToBuyOn, type AtHomeLine } from "./at-home";
import { resolveLine } from "./present";
import { testIndex } from "./test-catalog";
import { DEFAULT_SHOPPING_DAYS, withDrugstore } from "./trips";
import type { ShoppingLine } from "./types";

const MONDAY = { date: "2026-10-12", place: "supermarket" as const };
const FRIDAY = { date: "2026-10-16", place: "supermarket" as const };
const WEDNESDAY = "2026-10-14";

function atHome(key: string, label: string, aisleGroupId: string, trip = MONDAY): AtHomeLine {
  const line: ShoppingLine = {
    key,
    ingredientId: key,
    label,
    forms: null,
    shoppingDate: trip.date,
    place: trip.place,
    trip: "main",
    neededBy: null,
    shopId: "ec",
    aisleGroupId,
    purchase: null,
    packs: null,
    amounts: [],
    hasUnquantified: true,
    contributions: [],
    note: null,
    defaultAtHome: true,
    optional: false,
  };
  return { trip, line: resolveLine(line) };
}

describe("groupAtHome", () => {
  it("lists every thing once, by kind of grocery in the household's order", () => {
    const groups = groupAtHome(
      [
        atHome("salz@main", "Salz", "gewuerze"),
        atHome("butter@main", "Butter", "molkerei"),
        atHome("salz@later", "Salz", "gewuerze"),
        atHome("salz@main", "Salz", "gewuerze", FRIDAY),
        atHome("pfeffer@main", "Pfeffer", "gewuerze"),
        atHome("x", "Kerzen", "unbekannt"),
      ],
      testIndex,
    );
    expect(
      groups.map((group) => [group.aisleGroup.name, group.items.map((item) => item.label)]),
    ).toEqual([
      ["Gewürze, Öl & Essig", ["Pfeffer", "Salz"]],
      ["Molkerei & Kühlregal", ["Butter"]],
      ["Sonstiges", ["Kerzen"]],
    ]);
    // "Doch kaufen" on Salz takes back every line it stands for.
    expect(groups[0].items[1].lines).toHaveLength(3);
  });
});

describe("noteToBuyOn", () => {
  const days = withDrugstore(DEFAULT_SHOPPING_DAYS, 6);
  const salt = atHome("salz", "Salz", "gewuerze").line.line;
  /** The same thing, needed for a dinner on `date`. */
  const forDinner = (line: ShoppingLine, date: string): ShoppingLine => ({
    ...line,
    contributions: [
      {
        source: {
          type: "recipe",
          slotId: date,
          date,
          meal: "dinner",
          recipeId: "suppe",
          recipeTitle: "Suppe",
        },
        amount: null,
        originalText: line.label,
        optional: false,
      },
    ],
  });

  it("keeps a thing on its own note while that errand is still to come", () => {
    expect(noteToBuyOn(salt, FRIDAY, WEDNESDAY, days, testIndex)).toEqual(FRIDAY);
    expect(noteToBuyOn(salt, FRIDAY, FRIDAY.date, days, testIndex)).toEqual(FRIDAY);
  });

  it("puts it on the next errand from today on that sells it when its own is over", () => {
    expect(noteToBuyOn(salt, MONDAY, WEDNESDAY, days, testIndex)).toEqual(FRIDAY);
    const carrots = atHome("karotten", "Karotten", "obst").line.line;
    expect(noteToBuyOn(carrots, MONDAY, "2026-10-17", days, testIndex)).toEqual({
      date: "2026-10-17",
      place: "market",
    });
  });

  it("buys it today where the next errand comes after its meal", () => {
    const forThursday = forDinner(salt, "2026-10-15");
    expect(noteToBuyOn(forThursday, MONDAY, WEDNESDAY, days, testIndex)).toEqual({
      date: WEDNESDAY,
      place: "supermarket",
    });
    // Friday is in time for a meal on Saturday.
    const forSaturday = forDinner(salt, "2026-10-17");
    expect(noteToBuyOn(forSaturday, MONDAY, WEDNESDAY, days, testIndex)).toEqual(FRIDAY);
  });
});

describe("noteAfter", () => {
  const days = withDrugstore(DEFAULT_SHOPPING_DAYS, 6);
  const salt = atHome("salz", "Salz", "gewuerze").line.line;
  const carrots = atHome("karotten", "Karotten", "obst").line.line;
  const SATURDAY = { date: "2026-10-17", place: "market" as const };
  const forDinner = (line: ShoppingLine, date: string): ShoppingLine => ({
    ...line,
    contributions: [
      {
        source: {
          type: "recipe",
          slotId: date,
          date,
          meal: "dinner",
          recipeId: "suppe",
          recipeTitle: "Suppe",
        },
        amount: null,
        originalText: line.label,
        optional: false,
      },
    ],
  });

  it("goes to the next errand after this one that sells it", () => {
    expect(noteAfter(salt, MONDAY, MONDAY.date, days, testIndex)).toEqual(FRIDAY);
    // Carrots at Friday's supermarket: it sells everything, and comes before the market.
    expect(noteAfter(carrots, MONDAY, MONDAY.date, days, testIndex)).toEqual(FRIDAY);
    expect(noteAfter(carrots, FRIDAY, FRIDAY.date, days, testIndex)).toEqual(SATURDAY);
    // Salt is not sold at the market: Monday's supermarket, a week on.
    expect(noteAfter(salt, FRIDAY, FRIDAY.date, days, testIndex)).toEqual({
      date: "2026-10-19",
      place: "supermarket",
    });
  });

  it("goes from today on where its own errand's day is over", () => {
    expect(noteAfter(salt, MONDAY, WEDNESDAY, days, testIndex)).toEqual(FRIDAY);
  });

  it("stays where no errand comes in time for its meal", () => {
    expect(noteAfter(forDinner(salt, WEDNESDAY), MONDAY, MONDAY.date, days, testIndex)).toBe(null);
    expect(noteAfter(forDinner(salt, "2026-10-17"), MONDAY, MONDAY.date, days, testIndex)).toEqual(
      FRIDAY,
    );
  });

  it("stays where its meals are all past", () => {
    expect(noteAfter(forDinner(salt, "2026-10-11"), MONDAY, MONDAY.date, days, testIndex)).toBe(
      null,
    );
  });

  it("stays where the arrow could not move it there", () => {
    // A note a week gone: Friday is more than a week after it (`canMoveTo`).
    const gone = { date: "2026-10-05", place: "supermarket" as const };
    expect(noteAfter(salt, gone, "2026-10-13", days, testIndex)).toBe(null);
    // The drugstore's note, and what the plan needs beyond a purchase, have no arrow.
    const dm = { date: "2026-10-17", place: "drugstore" as const };
    expect(noteAfter(salt, dm, dm.date, days, testIndex)).toBe(null);
    expect(noteAfter({ ...salt, key: "salz+250g" }, MONDAY, MONDAY.date, days, testIndex)).toBe(
      null,
    );
  });
});
