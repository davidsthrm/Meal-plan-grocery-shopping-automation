import type { CatalogIndex } from "../catalog";
import type { IsoDate } from "../dates";
import { noteToBuyOn } from "./at-home";
import { isRest, withRests } from "./present";
import { noteId, readNoteId, type ShoppingDay, type ShoppingTrip } from "./trips";
import { daysOf, type LineState, type ShoppingLine } from "./types";

/** What the household did on each note, by note (`noteId`) and line key. */
export type NoteStates = ReadonlyMap<string, Readonly<Record<string, LineState>>>;

/**
 * Every line of the notes with what the plan needs beyond a purchase (`withRests`), each
 * rest on the note it is bought on. That is its own note while the errand's day is today or
 * to come. Once the day is over, nobody goes on that errand again: Monday's shopping was
 * done, the dinner was raised on Wednesday, and the rest would have waited on Monday's note
 * among the past ones (30 November 2026). It then goes where "Doch kaufen" sends a line
 * (`noteToBuyOn`): the next errand from today on that sells it and is in time for its meal,
 * else the supermarket today. A rest decided on its own note before its day was over stays
 * there, and so does one whose meals are all past: nothing is bought for a meal eaten.
 *
 * Away from its note a rest is known by its key and the note it is the rest of
 * ("…+250g~2026-11-30.supermarket"), on whichever note it stands: it cannot meet a rest of
 * that note's own line, and as the days go by and the next errand changes it goes along,
 * until it is ticked, removed or put on the shelf, and stays on the note where that was.
 */
export function placeRests(
  lines: readonly ShoppingLine[],
  states: NoteStates,
  today: IsoDate,
  days: readonly ShoppingDay[],
  index: CatalogIndex,
): ShoppingLine[] {
  const stateOf = (trip: ShoppingTrip) => states.get(noteId(trip)) ?? {};
  // The note where a rest away from its own was decided, the last one where several were.
  const decidedOn = (key: string): ShoppingTrip | null => {
    let found: { id: string; at: number } | null = null;
    for (const [id, ofNote] of states) {
      const state = ofNote[key];
      if (decided(state) && (found === null || (state.decidedAt ?? 0) > found.at)) {
        found = { id, at: state.decidedAt ?? 0 };
      }
    }
    return found && readNoteId(found.id);
  };
  const place = (line: ShoppingLine, note: ShoppingTrip): ShoppingLine[] => {
    if (!isRest(line.key) || note.date >= today || decided(stateOf(note)[line.key])) return [line];
    const needed = daysOf(line.contributions);
    if (needed.length > 0 && needed[needed.length - 1] < today) return [line];
    const key = `${line.key}~${noteId(note)}`;
    const there = decidedOn(key) ?? noteToBuyOn(line, note, today, days, index);
    const moved = { ...line, key, shoppingDate: there.date, place: there.place };
    return withRests([moved], stateOf(there)).flatMap((part) => place(part, there));
  };
  return lines.flatMap((line) => {
    if (line.place === "drugstore") return [line];
    const note = { date: line.shoppingDate, place: line.place };
    return withRests([line], stateOf(note)).flatMap((part) => place(part, note));
  });
}

/** Ticked, removed or at home: a rest decided stays on the note where it was. */
function decided(state: LineState | undefined): state is LineState {
  return Boolean(state?.checked || state?.removed || state?.atHome === true);
}
