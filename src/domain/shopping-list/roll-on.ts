import type { Shop } from "../catalog";
import { addDays, isoWeekday, type IsoDate } from "../dates";
import { isRest, type AisleView } from "./present";
import { sectionsByShop } from "./supermarkets";
import { noteId, type ShoppingTrip } from "./trips";
import type { ShoppingLine } from "./types";

/**
 * A note not shopped by the evening of its day goes on to the next day by itself: on
 * 1 December 2026 Monday's Aldi and Metzger notes stayed open, nothing bought, and had to be
 * moved to Tuesday by hand. Every evening again, until it is shopped.
 */

/** The hour of its day after which an errand nobody went on counts as not done. */
export const ROLL_ON_HOUR = 21;

/**
 * The first day whose notes roll on. The notes before it were shopped, or not, by the old
 * rule: what they left open would all land on one day at once.
 */
export const ROLL_ON_FROM: IsoDate = "2026-12-01";

/** The moment, where the household lives: its day and the hour of it, 0 to 23. */
export interface HouseholdNow {
  today: IsoDate;
  hour: number;
}

/** Whether a day's errands are over: the day is gone, or it is 21:00 on it. */
function over(date: IsoDate, now: HouseholdNow): boolean {
  return date < now.today || (date === now.today && now.hour >= ROLL_ON_HOUR);
}

/**
 * The day an errand of `date` not done goes to: the first after it that is not over and
 * not a Sunday, when the shops are closed. Null while its own day is not over.
 */
export function rollOnDay(date: IsoDate, now: HouseholdNow): IsoDate | null {
  if (!over(date, now)) return null;
  let day = addDays(date, 1);
  while (isoWeekday(day) === 7 || over(day, now)) day = addDays(day, 1);
  return day;
}

/**
 * What goes on: the lines of a note (`lines`) to the note of `to` at the same place, and
 * with `whole` the errand itself, as "An einem anderen Tag einkaufen" moves it.
 */
export interface Roll {
  from: ShoppingTrip;
  to: IsoDate;
  lines: ShoppingLine[];
  whole: boolean;
}

/**
 * The notes whose day is over with something still open, and where each goes. A note
 * nothing on was bought goes on whole, so that what the plan adds later is bought on the
 * new day too. On a supermarket note each shop is looked at alone (`sectionsByShop`): one
 * where something was bought was shopped, and what is open there stays, as "Einkauf
 * erledigt" asks about it; the lines of one where nothing was bought go on. The rest of a
 * line bought (`isRest`) finds its errand by itself (`placeRests`) and moves nothing.
 */
export function rollOn(
  notes: readonly { trip: ShoppingTrip; view: AisleView }[],
  now: HouseholdNow,
  supermarkets: readonly Shop[],
): Roll[] {
  const rolls: Roll[] = [];
  const seen = new Set<string>();
  for (const { trip, view } of notes) {
    if (seen.has(noteId(trip)) || trip.date < ROLL_ON_FROM) continue;
    seen.add(noteId(trip));
    const to = rollOnDay(trip.date, now);
    if (!to) continue;
    const all = view.groups.flatMap((group) => group.lines);
    const open = (lines: typeof all) =>
      lines.filter((entry) => !entry.checked && !isRest(entry.line.key)).map((entry) => entry.line);
    if (all.every((entry) => !entry.checked)) {
      if (open(all).length > 0) rolls.push({ from: trip, to, lines: open(all), whole: true });
      continue;
    }
    if (trip.place !== "supermarket") continue;
    const untouched = sectionsByShop(view, supermarkets)
      .map((section) => section.groups.flatMap((group) => group.lines))
      .filter((lines) => lines.every((entry) => !entry.checked))
      .flatMap(open);
    if (untouched.length > 0) rolls.push({ from: trip, to, lines: untouched, whole: false });
  }
  return rolls;
}
