import { normalizeName, type AisleGroup, type CatalogIndex } from "../catalog";
import { addDays, type IsoDate } from "../dates";
import { lineWindow, windowProblems, type DayProblem } from "./change-day";
import { canMoveTo } from "./decisions";
import { isRest, type ViewLine } from "./present";
import { placeSells } from "./shop-choice";
import { noteId, tripsBetween, type ShoppingDay, type ShoppingTrip } from "./trips";
import { daysOf, type ShoppingLine } from "./types";

/**
 * "Haben wir schon": what the week needs and the household has at home, for the whole week
 * at once. It reads like a small note of its own: one entry per thing, by kind of grocery,
 * without the errands the lines would have been on.
 */

/** A line that is at home, with the note it would be on. */
export interface AtHomeLine {
  trip: ShoppingTrip;
  line: ViewLine;
}

/** One thing at home: Salz once, however many notes would have had it. */
interface AtHomeItem {
  label: string;
  lines: AtHomeLine[];
}

export interface AtHomeGroup {
  aisleGroup: AisleGroup;
  items: AtHomeItem[];
}

/** The lines at home as one entry per thing, by kind of grocery in the household's order. */
export function groupAtHome(lines: readonly AtHomeLine[], index: CatalogIndex): AtHomeGroup[] {
  const fallback = index.aisleGroupById.get(index.catalog.fallbackAisleGroupId);
  const groups = new Map<string, AtHomeGroup>();
  for (const entry of lines) {
    const aisleGroup = index.aisleGroupById.get(entry.line.line.aisleGroupId) ?? fallback;
    if (!aisleGroup) continue;
    const group = groups.get(aisleGroup.id) ?? { aisleGroup, items: [] };
    const label = entry.line.line.label;
    const item = group.items.find((each) => normalizeName(each.label) === normalizeName(label));
    if (item) item.lines.push(entry);
    else group.items.push({ label, lines: [entry] });
    groups.set(aisleGroup.id, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.aisleGroup.sortOrder - b.aisleGroup.sortOrder)
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => a.label.localeCompare(b.label, "de")),
    }));
}

/**
 * The note something goes on when it is bought after all: its own note while that errand is
 * still to come. Otherwise the next errand from today on that sells it and is in time for
 * its meal and from which it keeps (`windowProblems`), and where none is, a note at the supermarket today: nobody goes
 * on an errand whose day is over, nor buys for a meal after it.
 */
export function noteToBuyOn(
  line: ShoppingLine,
  trip: ShoppingTrip,
  today: IsoDate,
  days: readonly ShoppingDay[],
  index: CatalogIndex,
): ShoppingTrip {
  if (trip.date >= today) return trip;
  return errandInTime(line, today, days, index) ?? { date: today, place: "supermarket" };
}

/**
 * Where a line goes that the shop did not have ("Nicht bekommen" at "Einkauf erledigt"): the
 * next errand after this one that sells it and is in time for its meal, by the rule of
 * `noteToBuyOn`, and one the arrow could move it to (`canMoveTo`: from today on, at most a
 * week after its note). Null where it stays on its note, not bought, as the bin leaves it:
 * on the drugstore's note and for what the plan needs beyond a purchase, which have no
 * arrow; where its meals are all past, as `placeRests` leaves a rest; and where no errand
 * comes in time. Found by the review of 29 November 2026: what the shop did not have
 * counted as bought, or waited on a note that was done.
 */
export function noteAfter(
  line: ShoppingLine,
  trip: ShoppingTrip,
  today: IsoDate,
  days: readonly ShoppingDay[],
  index: CatalogIndex,
): ShoppingTrip | null {
  if (trip.place === "drugstore" || isRest(line.key)) return null;
  const needed = daysOf(line.contributions);
  if (needed.length > 0 && needed[needed.length - 1] < today) return null;
  const from = trip.date < today ? today : addDays(trip.date, 1);
  const next = errandInTime(line, from, days, index);
  return next && canMoveTo(noteId(next), trip, today) ? next : null;
}

/**
 * Where a line goes when the day chosen for it is too late for its first meal: the last of
 * `notes`, the errands there are already, that sells it (`placeSells`), is in time for that
 * meal (`lineWindow`: a lunch on a working day the day before, a dinner on its day) and is
 * one the arrow could move it to (`canMoveTo`: none that is over). Its own place first on
 * one day. Null for a line that belongs to no meal, and where no note is in time. Decided on
 * 7 December 2026: the household sometimes buys on the meal's morning, so the app asks
 * instead of refusing, and offers this note.
 */
export function lastNoteInTime(
  line: ShoppingLine,
  from: ShoppingTrip,
  notes: readonly ShoppingTrip[],
  today: IsoDate,
  index: CatalogIndex,
): ShoppingTrip | null {
  const window = lineWindow(line, index);
  if (!window) return null;
  const own = (note: ShoppingTrip) => Number(note.place === from.place);
  return (
    notes
      .filter(
        (note) =>
          note.date <= window.first.lastErrand &&
          placeSells(note.place, line.aisleGroupId, index) &&
          canMoveTo(noteId(note), from, today) !== null,
      )
      .sort((a, b) => a.date.localeCompare(b.date) || own(a) - own(b))
      .at(-1) ?? null
  );
}

/** A line of an errand that would be too late on another day, and where it can go instead. */
export interface TooLate {
  line: ShoppingLine;
  problem: Extract<DayProblem, { kind: "too-late" }>;
  /** The last other note still in time that sells it (`lastNoteInTime`), or none. */
  to: ShoppingTrip | null;
}

/**
 * What of an errand moved to `target` ("An einem anderen Tag einkaufen") is needed before
 * that day, each with the last other note in time for it. A line bought shortly before its
 * meal anyway is not asked about, as `dayProblems` leaves it.
 */
export function tooLateOn(
  lines: readonly ShoppingLine[],
  from: ShoppingTrip,
  target: ShoppingTrip,
  notes: readonly ShoppingTrip[],
  today: IsoDate,
  index: CatalogIndex,
): TooLate[] {
  const others = notes.filter((note) => noteId(note) !== noteId(from));
  return lines.flatMap((line) => {
    const [problem] = windowProblems(lineWindow(line, index), target, "skip");
    if (problem?.kind !== "too-late") return [];
    return [{ line, problem, to: lastNoteInTime(line, from, others, today, index) }];
  });
}

/**
 * The lines of an errand moved to another day that the week, worked out with it there,
 * puts on a note before the one chosen for them (`chosen`: each line of the note, with the
 * note it was sent to). A move is stored by the note a line would be on by itself, and that
 * changes with the errand: Wednesday lunch's Hack of Tuesday's errand, done on Wednesday
 * with "Ja, alles", went to Monday's note ("later"), and its move stored on Tuesday's no
 * longer found it (7 December 2026). Each `after` line whose parts all come from one chosen
 * line, with that line's note: a line that holds what the note it lands on buys anyway is
 * left there, as moving it would take that along.
 */
export function strayLines(
  chosen: readonly { line: ShoppingLine; to: ShoppingTrip }[],
  after: readonly ShoppingLine[],
): { line: ShoppingLine; to: ShoppingTrip }[] {
  const part = (contribution: ShoppingLine["contributions"][number]) =>
    JSON.stringify(contribution.source);
  return after.flatMap((line) => {
    const from = chosen.find(({ line: was }) => {
      const parts = new Set(was.contributions.map(part));
      return line.contributions.every((each) => parts.has(part(each)));
    });
    return line.contributions.length > 0 && from && line.shoppingDate < from.to.date
      ? [{ line, to: from.to }]
      : [];
  });
}

/** The first errand from `from` on that sells the line and is in time for its meal. */
function errandInTime(
  line: ShoppingLine,
  from: IsoDate,
  days: readonly ShoppingDay[],
  index: CatalogIndex,
): ShoppingTrip | undefined {
  const fresh = index.aisleGroupById.get(line.aisleGroupId)?.freshPlace ?? null;
  return tripsBetween(days, from, addDays(from, 13)).find(
    (next) =>
      (next.place === "supermarket" || next.place === fresh) &&
      windowProblems(lineWindow(line, index), next, "too-late").length === 0,
  );
}
