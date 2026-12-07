import { describe, expect, it } from "vitest";
import type { PlanExtra, PlanSlot } from "../plan";
import type { Recipe } from "../recipe";
import { buildShoppingList } from "./build";
import { resolveLine } from "./present";
import { line, testIndex } from "./test-catalog";
import { DEFAULT_SHOPPING_DAYS, noteId, tripsBetween, type ShoppingTrip } from "./trips";
import {
  arrangeNotes,
  daysToOpen,
  completion,
  extrasToBuy,
  JUST_FINISHED_MS,
  justFinished,
  nextErrand,
  notesOf,
  notesOfWeek,
  noteOpen,
  nothingOnTheNotes,
} from "./week-notes";

const SAT_BEFORE = "2026-10-10";
const MONDAY = "2026-10-12";
const WEDNESDAY = "2026-10-14";
const FRIDAY = "2026-10-16";
const SATURDAY = "2026-10-17";
const SUNDAY = "2026-10-18";

const recipe = (id: string, ...ingredients: Recipe["ingredients"]): Recipe => ({
  id,
  title: id,
  kind: "cookbook",
  servings: { min: 4, max: 4, unit: null },
  ingredients,
});
const dinner = (date: string, recipeId: string): PlanSlot => ({
  id: `${date}-${recipeId}`,
  date,
  meal: "dinner",
  kind: "recipes",
  items: [{ recipeId, servings: 4 }],
});
const trips = tripsBetween(DEFAULT_SHOPPING_DAYS, "2026-09-28", "2026-10-25");
const build = (recipes: Recipe[], slots: PlanSlot[]) =>
  buildShoppingList({ index: testIndex, recipes, slots, trips });

describe("extrasToBuy", () => {
  const extra = (recipeId: string, date: string | null = null): PlanExtra => ({
    recipeId,
    servings: 4,
    note: null,
    date,
  });

  it("takes every extra of the week, and of the weeks around those for a day", () => {
    const chosen = extrasToBuy({
      before: [extra("cake-sunday", "2026-10-11"), extra("cake-any")],
      week: [extra("cake-week"), extra("cake-friday", FRIDAY)],
      after: [extra("cake-monday", "2026-10-19"), extra("cake-later")],
    });
    expect(chosen.map((each) => each.recipeId)).toEqual([
      "cake-sunday",
      "cake-week",
      "cake-friday",
      "cake-monday",
    ]);
  });
});

describe("notesOfWeek", () => {
  it("shows the household's errands of the week in order, empty ones too", () => {
    const shown = notesOfWeek([], trips, MONDAY).map(noteId);
    expect(shown).toEqual([`${MONDAY}.supermarket`, `${FRIDAY}.supermarket`, `${SATURDAY}.market`]);
  });

  it("shows an errand before the week that buys for it, and none that does not", () => {
    const veg = recipe("gemuese", line("karotten", 4, "Stück"));
    // Saturday's market buys the carrots of Monday and of the Sunday before.
    const lines = build([veg], [dinner("2026-10-11", "gemuese"), dinner(MONDAY, "gemuese")]);
    expect(notesOfWeek(lines, trips, MONDAY).map(noteId)).toContain(`${SAT_BEFORE}.market`);
    const lastWeekOnly = build([veg], [dinner("2026-10-11", "gemuese")]);
    expect(notesOfWeek(lastWeekOnly, trips, MONDAY).map(noteId)).not.toContain(
      `${SAT_BEFORE}.market`,
    );
  });

  it("shows a day of the week something is bought on besides the shopping days", () => {
    const steak = recipe("steak", line("steak", 4, "Stück"));
    // Without butcher days the butcher is gone to on the day of each meal.
    const lines = build([steak], [dinner(WEDNESDAY, "steak")]);
    const shown = notesOfWeek(lines, trips, MONDAY).map(noteId);
    expect(shown).toContain(`${WEDNESDAY}.butcher`);
    expect(shown.indexOf(`${WEDNESDAY}.butcher`)).toBe(1);
  });

  it("puts the notes of one day in the order of the places", () => {
    const steak = recipe("steak", line("steak", 4, "Stück"), line("sahne", 200, "ml"));
    const monday = notesOfWeek(build([steak], [dinner(MONDAY, "steak")]), trips, MONDAY).filter(
      (trip) => trip.date === MONDAY,
    );
    expect(monday.map((trip) => trip.place)).toEqual(["supermarket", "butcher"]);
  });

  it("shows a note opened by hand on an errand's day as that errand's note, once", () => {
    // "Neuer Zettel" for dm on the household's dm Saturday opens that errand's empty note.
    const dmSaturday = { date: SATURDAY, place: "drugstore" as const };
    const shown = notesOfWeek([], [...trips, dmSaturday, dmSaturday], MONDAY).map(noteId);
    expect(shown.filter((id) => id === `${SATURDAY}.drugstore`)).toHaveLength(1);
  });

  it("leaves out what is bought in the week after", () => {
    const lines = build([recipe("suppe", line("sahne", 200, "ml"))], [dinner(SUNDAY, "suppe")]);
    const nextMonday = build(
      [recipe("suppe", line("sahne", 200, "ml"))],
      [dinner("2026-10-19", "suppe")],
    );
    expect(notesOfWeek([...lines, ...nextMonday], trips, MONDAY).map(noteId)).not.toContain(
      "2026-10-19.supermarket",
    );
  });
});

describe("notesOf", () => {
  it("names every note lines are on, once", () => {
    // The yoghurt for Saturday would not keep from Monday.
    const soup = recipe("suppe", line("sahne", 200, "ml"), line("joghurt", 150, "g"));
    const lines = build([soup], [dinner(MONDAY, "suppe"), dinner(SATURDAY, "suppe")]);
    expect(notesOf(lines).map(noteId)).toEqual([`${MONDAY}.supermarket`, `${FRIDAY}.supermarket`]);
  });
});

describe("completion", () => {
  const lines = build(
    [recipe("suppe", line("sahne", 200, "ml"), line("milch", 500, "ml"))],
    [dinner(MONDAY, "suppe")],
  ).filter((entry) => entry.place === "supermarket");
  const ticks = new Map([
    ["sahne@main", { at: 1000, by: "lena" }],
    ["milch@main", { at: 2000, by: "david" }],
  ]);

  it("is done when every line is ticked, by whoever made the last tick", () => {
    const ticked = lines.map((entry) => resolveLine(entry, { checked: true }));
    expect(completion(ticked, (key) => ticks.get(key))).toEqual({ at: 2000, by: "david" });
  });

  it("stays done when what is open was planned after the last tick", () => {
    const planned = (at: number) =>
      lines.map((entry) => ({
        ...entry,
        contributions: entry.contributions.map((part) => ({ ...part, plannedAt: at })),
      }));
    const cream = (at: number) => [
      resolveLine(planned(500)[1], { checked: true }),
      resolveLine(planned(at)[0], { checked: false }),
    ];
    expect(completion(cream(3000), (key) => ticks.get(key))).toEqual({ at: 2000, by: "david" });
    // Planned before the shopping, or at a moment nobody knows: still to buy.
    expect(completion(cream(1500), (key) => ticks.get(key))).toBeNull();
    expect(
      completion([resolveLine(lines[0]), resolveLine(lines[1], { checked: true })], (key) =>
        ticks.get(key),
      ),
    ).toBeNull();
  });

  it("is not done while a line is open, nor with nothing to buy", () => {
    const one = lines.map((entry, at) => resolveLine(entry, { checked: at === 0 }));
    expect(completion(one, (key) => ticks.get(key))).toBeNull();
    expect(completion([], (key) => ticks.get(key))).toBeNull();
  });

  it("takes its moment from what was bought, not from a line taken off", () => {
    // Bought at 2000; a line removed at 2500 while the plan changed. Planned at 2200, the
    // cream was planned after the shopping and does not open the errand again.
    const at = (moment: number) =>
      lines.map((entry) => ({
        ...entry,
        contributions: entry.contributions.map((part) => ({ ...part, plannedAt: moment })),
      }));
    const view = [resolveLine(at(500)[1], { checked: true }), resolveLine(at(2200)[0])];
    expect(completion(view, (key) => ticks.get(key))).toEqual({ at: 2000, by: "david" });
  });

  it("is not done while nothing on it is bought", () => {
    // Lines taken off while the week was planned are no shopping, whatever is left open.
    expect(completion([resolveLine(lines[0])], (key) => ticks.get(key))).toBeNull();
  });
});

describe("justFinished", () => {
  const now = 1_800_000_000_000;

  it("is an errand whose last tick was moments ago", () => {
    expect(justFinished(now - 10_000, now)).toBe(true);
    expect(justFinished(now - JUST_FINISHED_MS + 1, now)).toBe(true);
  });

  it("is not one finished earlier, or one whose last tick has no time", () => {
    expect(justFinished(now - JUST_FINISHED_MS, now)).toBe(false);
    expect(justFinished(now - 86_400_000, now)).toBe(false);
    expect(justFinished(0, now)).toBe(false);
  });

  it("takes a tick from another device's clock ahead of this one as now", () => {
    expect(justFinished(now + 30_000, now)).toBe(true);
  });
});

describe("nextErrand", () => {
  const TUESDAY = "2026-10-13";
  const note = (date: string, place: ShoppingTrip["place"], open: number, done = false) => ({
    trip: { date, place },
    open,
    completed: done ? { at: 1, by: null } : null,
  });

  const NEXT_MONDAY = "2026-10-19";
  const week = (monday: string, ...notes: ReturnType<typeof note>[]) => ({ week: monday, notes });

  it("is the first errand from today on with something open", () => {
    const next = nextErrand(
      [
        week(
          MONDAY,
          note(TUESDAY, "drugstore", 0),
          note(FRIDAY, "supermarket", 3),
          note(SATURDAY, "market", 2),
        ),
      ],
      TUESDAY,
    );
    expect(next?.note.trip.place).toBe("supermarket");
  });

  it("is never an errand whose day is over, nor one when nothing is open", () => {
    expect(nextErrand([week(MONDAY, note(MONDAY, "supermarket", 4))], TUESDAY)).toBeUndefined();
    expect(nextErrand([week(MONDAY, note(TUESDAY, "bakery", 0))], TUESDAY)).toBeUndefined();
  });

  it("on Saturday is today's dm of the running week, not Monday's supermarket ahead", () => {
    const next = nextErrand(
      [
        week(MONDAY, note(FRIDAY, "supermarket", 0), note(SATURDAY, "drugstore", 2)),
        week(NEXT_MONDAY, note(SATURDAY, "market", 0), note(NEXT_MONDAY, "supermarket", 5)),
      ],
      SATURDAY,
    );
    expect(next).toEqual({ week: MONDAY, note: note(SATURDAY, "drugstore", 2) });
  });

  it("is the week ahead's errand, with its week, once the running week has none open", () => {
    const next = nextErrand(
      [
        week(MONDAY, note(SATURDAY, "drugstore", 0)),
        week(NEXT_MONDAY, note(NEXT_MONDAY, "supermarket", 5)),
      ],
      SATURDAY,
    );
    expect(next).toEqual({ week: NEXT_MONDAY, note: note(NEXT_MONDAY, "supermarket", 5) });
  });

  it("is never an errand that is done, though lines on it are still open", () => {
    // What was planned after the shopping is open on a done errand (`completion`): on a
    // Saturday the running week's dm, done, was named before Monday's supermarket.
    const next = nextErrand(
      [
        week(MONDAY, note(SATURDAY, "drugstore", 2, true)),
        week(NEXT_MONDAY, note(NEXT_MONDAY, "supermarket", 5)),
      ],
      SATURDAY,
    );
    expect(next).toEqual({ week: NEXT_MONDAY, note: note(NEXT_MONDAY, "supermarket", 5) });
  });
});

describe("nothingOnTheNotes", () => {
  it("is so for a week with nothing on its notes, nothing at home and no errand ahead", () => {
    expect(nothingOnTheNotes(0, 0, undefined)).toBe(true);
    expect(nothingOnTheNotes(3, 0, undefined)).toBe(false);
    expect(nothingOnTheNotes(0, 2, undefined)).toBe(false);
  });

  it("is not while the page opens with an errand, though the week shown is empty", () => {
    // Saturday: the week ahead is empty, today's dm of the running week opens the page.
    expect(nothingOnTheNotes(0, 0, { week: MONDAY })).toBe(false);
  });
});

describe("arrangeNotes", () => {
  const TUESDAY = "2026-10-13";
  const note = (
    date: string,
    place: ShoppingTrip["place"],
    lines: number,
    done = false,
    openedByHand = false,
  ) => ({
    trip: { date, place },
    lines,
    completed: done ? { at: 1, by: null } : null,
    openedByHand,
  });
  const ids = (notes: { trip: ShoppingTrip }[]) => notes.map((entry) => noteId(entry.trip));
  const arrange = (notes: ReturnType<typeof note>[]) =>
    arrangeNotes(notes, TUESDAY, (entry) => entry.lines === 0);

  it("puts what is still to do first, from today on, and the errands done at the foot", () => {
    const { toDo, done } = arrange([
      note(MONDAY, "supermarket", 5, true),
      note(TUESDAY, "bakery", 1),
      note(FRIDAY, "supermarket", 3),
      note(SATURDAY, "market", 2),
    ]);
    expect(ids(toDo)).toEqual([`${TUESDAY}.bakery`, `${FRIDAY}.supermarket`, `${SATURDAY}.market`]);
    expect(ids(done)).toEqual([`${MONDAY}.supermarket`]);
  });

  it("leaves out a note whose day is over and that has nothing on it", () => {
    const { toDo, done } = arrange([
      note(MONDAY, "drugstore", 0, false, true),
      note(TUESDAY, "drugstore", 0, false, true),
      note(SATURDAY, "drugstore", 0, false, true),
    ]);
    // Today's and Saturday's stay, empty, opened to be written on.
    expect(ids(toDo)).toEqual([`${TUESDAY}.drugstore`, `${SATURDAY}.drugstore`]);
    expect(done).toEqual([]);
  });

  it("leaves out an empty note while another one has something on it, the drugstore's too", () => {
    // The week's shopping was done on Wednesday instead of Tuesday: Tuesday's note is empty.
    const { toDo } = arrange([
      note(TUESDAY, "supermarket", 0),
      note("2026-10-14", "supermarket", 12),
      note(FRIDAY, "supermarket", 0),
      note(SATURDAY, "drugstore", 0),
    ]);
    expect(ids(toDo)).toEqual(["2026-10-14.supermarket"]);
  });

  it("keeps an empty note opened by hand, to be written on", () => {
    const { toDo } = arrange([
      note("2026-10-14", "supermarket", 12),
      note(FRIDAY, "bakery", 0, false, true),
      note(SATURDAY, "drugstore", 0, false, true),
    ]);
    expect(ids(toDo)).toEqual([
      "2026-10-14.supermarket",
      `${FRIDAY}.bakery`,
      `${SATURDAY}.drugstore`,
    ]);
  });

  it("shows the drugstore's note with something on it", () => {
    const { toDo } = arrange([
      note("2026-10-14", "supermarket", 12),
      note(SATURDAY, "drugstore", 2),
    ]);
    expect(ids(toDo)).toEqual(["2026-10-14.supermarket", `${SATURDAY}.drugstore`]);
  });

  it("shows every note of a week with nothing on any of them", () => {
    const { toDo } = arrange([
      note(TUESDAY, "supermarket", 0),
      note(FRIDAY, "supermarket", 0),
      note(SATURDAY, "drugstore", 0),
    ]);
    expect(ids(toDo)).toEqual([
      `${TUESDAY}.supermarket`,
      `${FRIDAY}.supermarket`,
      `${SATURDAY}.drugstore`,
    ]);
  });

  it("keeps an errand whose day is over while something on it is open, after those to come", () => {
    const { toDo } = arrange([note(MONDAY, "supermarket", 4), note(FRIDAY, "supermarket", 2)]);
    expect(ids(toDo)).toEqual([`${FRIDAY}.supermarket`, `${MONDAY}.supermarket`]);
  });
});

describe("daysToOpen", () => {
  it("offers the days from today on, all of a week to come and none of one gone by", () => {
    expect(daysToOpen(MONDAY, FRIDAY)).toEqual([FRIDAY, SATURDAY, SUNDAY]);
    expect(daysToOpen(MONDAY, SAT_BEFORE)).toHaveLength(7);
    expect(daysToOpen(MONDAY, "2026-10-19")).toEqual([]);
  });
});

describe("noteOpen", () => {
  const monday = { id: `${MONDAY}.supermarket` };
  const dm = { id: `${SATURDAY}.drugstore` };
  const hidden = { id: `${FRIDAY}.supermarket` };
  const notes = [monday, dm, hidden];
  const shown = [monday, dm];

  it("opens the note in the address on any screen, also one the page does not show", () => {
    for (const wide of [false, true]) {
      expect(noteOpen(MONDAY, notes, shown, { asked: dm.id, wide })).toEqual({
        week: MONDAY,
        note: dm,
        asked: true,
      });
      expect(noteOpen(MONDAY, notes, shown, { asked: hidden.id, wide })?.note).toBe(hidden);
    }
  });

  it("opens nothing without one in the address on a screen not known to be wide", () => {
    expect(noteOpen(MONDAY, notes, shown, { wide: false })).toBeUndefined();
    expect(
      noteOpen(MONDAY, notes, shown, { wide: false, next: { week: MONDAY, note: dm } }),
    ).toBeUndefined();
  });

  it("opens the next errand on a wide screen, in its own week, else the first note", () => {
    const running = "2026-10-05";
    expect(
      noteOpen(MONDAY, notes, shown, { wide: true, next: { week: running, note: dm } }),
    ).toEqual({ week: running, note: dm, asked: false });
    expect(noteOpen(MONDAY, notes, shown, { wide: true })).toEqual({
      week: MONDAY,
      note: monday,
      asked: false,
    });
    expect(noteOpen(MONDAY, [], [], { wide: true })).toBeUndefined();
  });

  it("falls back to the default where the address names no note of the week", () => {
    expect(
      noteOpen(MONDAY, notes, shown, { asked: "2026-10-20.market", wide: false }),
    ).toBeUndefined();
    expect(noteOpen(MONDAY, notes, shown, { asked: "2026-10-20.market", wide: true })?.note).toBe(
      monday,
    );
  });
});
