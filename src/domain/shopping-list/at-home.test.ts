import { describe, expect, it } from "vitest";
import {
  groupAtHome,
  lastNoteInTime,
  noteAfter,
  noteToBuyOn,
  tooLateOn,
  type AtHomeLine,
} from "./at-home";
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

describe("lastNoteInTime", () => {
  // The week of Monday 7 December 2026: Wednesday's errand is to be done on Wednesday 9.
  const MON = { date: "2026-12-07", place: "supermarket" as const };
  const TUE_MARKET = { date: "2026-12-08", place: "market" as const };
  const TUE_BUTCHER = { date: "2026-12-08", place: "butcher" as const };
  const WED = { date: "2026-12-09", place: "supermarket" as const };
  const gouda = atHome("gouda", "Gouda", "molkerei", WED).line.line;
  const forMeal = (line: ShoppingLine, date: string, meal: "lunch" | "dinner"): ShoppingLine => ({
    ...line,
    contributions: [
      {
        source: {
          type: "recipe",
          slotId: `${date}-${meal}`,
          date,
          meal,
          recipeId: "auflauf",
          recipeTitle: "Auflauf",
        },
        amount: null,
        originalText: line.label,
        optional: false,
      },
    ],
  });
  const notes = [MON, TUE_MARKET, WED];

  it("is the day before for a lunch on a working day, the day itself for a dinner", () => {
    const lunch = forMeal(gouda, WED.date, "lunch");
    expect(lastNoteInTime(lunch, WED, notes, MON.date, testIndex)).toEqual(TUE_MARKET);
    const dinner = forMeal(gouda, WED.date, "dinner");
    expect(lastNoteInTime(dinner, WED, notes, MON.date, testIndex)).toEqual(WED);
  });

  it("is the latest of several in time, its own place first on one day", () => {
    const lunch = forMeal(gouda, "2026-12-10", "lunch");
    expect(lastNoteInTime(lunch, WED, notes, MON.date, testIndex)).toEqual(WED);
    const tuesday = { date: TUE_MARKET.date, place: "supermarket" as const };
    const both = [MON, TUE_MARKET, tuesday];
    expect(
      lastNoteInTime(forMeal(gouda, WED.date, "lunch"), WED, both, MON.date, testIndex),
    ).toEqual(tuesday);
  });

  it("skips a shop that does not sell it", () => {
    const lunch = forMeal(gouda, WED.date, "lunch");
    expect(lastNoteInTime(lunch, WED, [MON, TUE_BUTCHER], MON.date, testIndex)).toEqual(MON);
    const meat = forMeal(atHome("hack", "Hack", "fleisch", WED).line.line, WED.date, "lunch");
    expect(lastNoteInTime(meat, WED, [MON, TUE_BUTCHER], MON.date, testIndex)).toEqual(TUE_BUTCHER);
  });

  it("skips a note that is over", () => {
    const lunch = forMeal(gouda, WED.date, "lunch");
    expect(lastNoteInTime(lunch, WED, [MON], TUE_MARKET.date, testIndex)).toBe(null);
  });

  it("is none where no note is in time, and for a line of no meal", () => {
    const lunch = forMeal(gouda, MON.date, "lunch");
    expect(lastNoteInTime(lunch, WED, notes, MON.date, testIndex)).toBe(null);
    expect(lastNoteInTime(gouda, WED, notes, MON.date, testIndex)).toBe(null);
  });

  it("finds what of a whole errand is too late on another day, and the other notes for it", () => {
    // Tuesday's supermarket errand done on Wednesday: the Gouda for Wednesday lunch would be
    // too late and goes to Monday, not to Tuesday's note, which is the one that moves.
    const TUE = { date: TUE_MARKET.date, place: "supermarket" as const };
    const lunch = forMeal(gouda, WED.date, "lunch");
    const dinner = forMeal(atHome("sahne", "Sahne", "molkerei", TUE).line.line, WED.date, "dinner");
    const late = tooLateOn([lunch, dinner, gouda], TUE, WED, [MON, TUE], MON.date, testIndex);
    expect(late.map(({ line, problem, to }) => [line.label, problem.lunch, to])).toEqual([
      ["Gouda", true, MON],
    ]);
    // Bought shortly before its meal anyway: not asked about.
    expect(tooLateOn([{ ...lunch, trip: "later" }], TUE, WED, [MON], MON.date, testIndex)).toEqual(
      [],
    );
  });
});
