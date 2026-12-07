"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PLACES } from "@/domain/catalog";
import { isIsoDate, mondayOf, planningWeek } from "@/domain/dates";
import { noteToBuyOn, strayLines, tooLateOn } from "@/domain/shopping-list/at-home";
import { originsOf } from "@/domain/shopping-list/build";
import { blocks, dayProblems, noteDays } from "@/domain/shopping-list/change-day";
import { readDrugstoreEntry } from "@/domain/shopping-list/drugstore";
import { isRest } from "@/domain/shopping-list/present";
import { noteId, readNoteId, type ShoppingTrip } from "@/domain/shopping-list/trips";
import { coversOf, type ShoppingLine } from "@/domain/shopping-list/types";
import { daysToOpen } from "@/domain/shopping-list/week-notes";
import { parseQuantity } from "@/domain/quantity";
import { isUnit } from "@/domain/units";
import { today } from "@/lib/today";
import { requireHousehold } from "@/server/auth";
import {
  addEntry,
  changeLine,
  completeNote,
  isNote,
  loadShoppingNotes,
  moveErrand,
  moveLines,
  openNote,
  putAwayNote,
  setEntryKind,
} from "@/server/shopping/list";
import { storePantryStaple } from "@/server/settings";
import { createSessionClient } from "@/server/supabase/server";

/** What a shopping note can be told to do. Each action is the target of a plain form. */

/**
 * The week the page shows, the note the form is about, and where the form stands: on the
 * note itself, or on the page with all notes.
 */
const place = z.object({
  week: z
    .string()
    .refine(isIsoDate)
    .refine((value) => mondayOf(value) === value),
  note: z.string().max(40),
  back: z.enum(["note", "all"]),
});
const line = place.extend({ key: z.string().min(1).max(200) });

function read<T extends z.ZodType>(schema: T, form: FormData): z.infer<T> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw new Error("The form of the shopping list could not be read.");
  return parsed.data;
}

/** The note an id names. */
function noteOf(id: string): ShoppingTrip {
  const trip = readNoteId(id);
  if (!trip || !isNote(trip)) throw new Error(`${id} is no shopping note.`);
  return trip;
}

/**
 * Back where the form stands. On the note itself the page is read again where it is: sent to
 * the same address once more, it was drawn anew, the note zoomed in again, an opened line
 * closed and the iPhone's keyboard went down after every line written (audit, 24 November
 * 2026). Without scripts the form's answer is that page too.
 */
function backToList(input: z.infer<typeof place>): void {
  if (input.back !== "note") goTo(input);
  revalidatePath("/einkauf");
}

/** To the page of a note, or of all notes: where a form leads elsewhere. */
function goTo(input: z.infer<typeof place>, hash = ""): never {
  revalidatePath("/einkauf");
  redirect(
    `/einkauf?w=${input.week}${input.back === "note" ? `&zettel=${input.note}` : ""}${hash}`,
  );
}

/** Adds a line typed by hand to a note. Nothing typed adds nothing. */
export async function addListEntry(form: FormData): Promise<void> {
  const input = read(place.extend({ text: z.string().trim().max(120) }), form);
  const household = await requireHousehold();
  const trip = noteOf(input.note);
  if (input.text !== "") await addEntry(await createSessionClient(), household, trip, input.text);
  backToList(input);
}

/** Writes onto the drugstore's note: what, how many, and for whom. Nothing written adds nothing. */
export async function addDrugstoreEntry(form: FormData): Promise<void> {
  const input = read(
    place.extend({
      item: z.string().max(200),
      quantity: z.string().max(10).optional(),
      forWhom: z.string().max(200).optional(),
    }),
    form,
  );
  const household = await requireHousehold();
  const trip = noteOf(input.note);
  if (trip.place !== "drugstore") throw new Error(`${input.note} is not the drugstore's note.`);
  const entry = readDrugstoreEntry({
    item: input.item,
    quantity: input.quantity ?? "",
    forWhom: input.forWhom ?? "",
  });
  if (entry) {
    await addEntry(await createSessionClient(), household, trip, entry.text, {
      quantity: entry.quantity,
      forWhom: entry.forWhom,
    });
  }
  backToList(input);
}

/**
 * Ticks a line off, or takes the tick away. A purchase covers the line as the plan has it
 * now (`withRests`): a device sends that with its tick, this form without scripts reads it.
 */
export async function checkLine(form: FormData): Promise<void> {
  const input = read(line.extend({ checked: z.enum(["0", "1"]) }), form);
  const household = await requireHousehold();
  const db = await createSessionClient();
  const checked = input.checked === "1";
  const view = checked
    ? (await loadShoppingNotes(db, household, input.week)).notes
        .find((entry) => entry.id === input.note)
        ?.view.groups.flatMap((group) => group.lines)
        .find((entry) => entry.line.key === input.key)
    : undefined;
  await changeLine(db, household, noteOf(input.note), input.key, {
    checked,
    covers: view && coversOf(view.line),
  });
  backToList(input);
}

/** Says that something is at home and need not be bought, or that it has to be bought after all. */
export async function markAtHome(form: FormData): Promise<void> {
  const input = read(line.extend({ atHome: z.enum(["0", "1"]) }), form);
  const household = await requireHousehold();
  await changeLine(await createSessionClient(), household, noteOf(input.note), input.key, {
    atHome: input.atHome === "1",
  });
  backToList(input);
}

/**
 * "Immer im Vorrat" in a line's pen: the ingredient is usually at home, and a line of the plan
 * for it stands under "Haben wir schon" this week and the weeks after (`defaultAtHome`).
 * "Nicht mehr im Vorrat" puts it on the notes again. The same as on the Vorrat page.
 */
export async function markStaple(form: FormData): Promise<void> {
  const input = read(place.extend({ ingredient: z.guid(), staple: z.enum(["0", "1"]) }), form);
  await requireHousehold();
  await storePantryStaple(await createSessionClient(), input.ingredient, input.staple === "1");
  backToList(input);
}

/**
 * "Doch kaufen" on a thing at home: every line it stands for is to be bought again. A line
 * whose errand is over goes to the next note that is in time for it (`noteToBuyOn`), and is
 * not at home there either. Each `line` field is "<note>|<key>".
 */
export async function buyAfterAll(form: FormData): Promise<void> {
  const input = read(place, form);
  const household = await requireHousehold();
  const db = await createSessionClient();
  const { atHome, index } = await loadShoppingNotes(db, household, input.week);
  const now = today();
  const lines = form.getAll("line").map(String);
  for (const value of lines) {
    const [note, key] = value.split("|");
    const entry = atHome.find(
      ({ trip, line: view }) => noteId(trip) === note && view.line.key === key,
    );
    if (!entry) continue;
    const { trip, line: view } = entry;
    await changeLine(db, household, trip, view.line.key, { atHome: false });
    const target = noteToBuyOn(view.line, trip, now, household.shoppingDays, index);
    // What the plan needs beyond a purchase stays with it: moved, it would take the part
    // bought along (`withRests`).
    if (noteId(target) === noteId(trip) || isRest(view.line.key)) continue;
    await moveLines(
      db,
      household,
      [{ key: view.line.key, origins: originsOf(view.line, trip) }],
      target,
    );
    await changeLine(db, household, target, view.line.key, { atHome: false });
  }
  // Back at what is at home while something is left there: the page started at its top,
  // far from the list "Doch kaufen" was tapped in (audit, 24 November 2026).
  const left = atHome.some(
    ({ trip, line: view }) => !lines.includes(`${noteId(trip)}|${view.line.key}`),
  );
  goTo(input, left ? "#haben-wir-schon" : "");
}

/**
 * The pen on a note: how much of a line to buy and the note beside it (a brand, an offer
 * price), in one go. The amount is written over the one the plan works out: "5" Karotten,
 * "300" g Hack. None sent leaves it as it is, an empty one or "Wie geplant" takes it back,
 * and one that cannot be read changes nothing. A typed line the catalog does not know can be
 * put under a kind of grocery as well: "Lakritzschnecken" under "Süßes". The same text
 * written again goes there by itself.
 */
export async function editLine(form: FormData): Promise<void> {
  const input = read(
    line.extend({
      quantity: z.string().max(12).optional(),
      unit: z.string().max(12).optional(),
      reset: z.enum(["1"]).optional(),
      // Not called "note": that is the shopping note the line is on. Sent only when changed:
      // the note another phone wrote meanwhile stays.
      text: z.string().trim().max(80).optional(),
      entry: z.guid().optional(),
      kind: z.string().min(1).max(64).optional(),
    }),
    form,
  );
  const household = await requireHousehold();
  const db = await createSessionClient();
  const trip = noteOf(input.note);
  const amount = amountOf(input);
  if (amount !== undefined) await changeLine(db, household, trip, input.key, { amount });
  if (input.text !== undefined) {
    await changeLine(db, household, trip, input.key, { note: input.text });
  }
  if (input.entry && input.kind) {
    // Row level security lets this find the household's own kinds only.
    const kind = await db.from("aisle_group").select("id").eq("id", input.kind).maybeSingle();
    if (kind.error) throw new Error(`load kind: ${kind.error.message}`);
    if (kind.data) await setEntryKind(db, input.entry, kind.data.id);
  }
  backToList(input);
}

/** The amount a form writes over the plan's: null for the plan's again, undefined for none. */
function amountOf(input: { quantity?: string; unit?: string; reset?: "1" }) {
  if (input.reset) return null;
  if (input.quantity === undefined) return undefined;
  const quantity = parseQuantity(input.quantity);
  if (quantity === null) return null;
  const unit = input.unit ?? "";
  return quantity !== undefined && quantity > 0 && quantity < 100000 && isUnit(unit)
    ? { quantity, unit }
    : undefined;
}

/** Says that an errand is done: everything still open on its note is ticked. */
export async function completeListNote(form: FormData): Promise<void> {
  const input = read(place, form);
  const household = await requireHousehold();
  const db = await createSessionClient();
  const note = (await loadShoppingNotes(db, household, input.week)).notes.find(
    (entry) => entry.id === input.note,
  );
  if (note) {
    const open = note.view.groups
      .flatMap((group) => group.lines)
      .filter((entry) => !entry.checked)
      .map((entry) => ({ key: entry.line.key, covers: coversOf(entry.line) }));
    await completeNote(db, household, note.trip, open);
  }
  backToList(input);
}

/**
 * Does an errand on another day, earlier or later: every line of its note moves to the note
 * of that day at the same place. Refused only for a day that is over; that something would
 * be too late or not keep so long is said, and asked about on the page. With `earlier`, what
 * is needed before that day goes to the last other note still in time for it
 * (`tooLateOn`), worked out here again, and the rest goes with the errand. A form without
 * scripts moves it all.
 */
export async function changeNoteDay(form: FormData): Promise<void> {
  const input = read(
    place.extend({ day: z.string().refine(isIsoDate), earlier: z.enum(["1"]).optional() }),
    form,
  );
  const household = await requireHousehold();
  const db = await createSessionClient();
  const { notes, index } = await loadShoppingNotes(db, household, input.week);
  const note = notes.find((entry) => entry.id === input.note);
  if (!note) goTo(input);
  const lines = note.view.groups.flatMap((group) => group.lines).map((entry) => entry.line);
  const target = { date: input.day, place: note.trip.place };
  const now = today();
  if (
    !noteDays(note.trip.date, now).includes(input.day) ||
    dayProblems(lines, target, now, index).some(blocks)
  ) {
    goTo(input);
  }
  // What is needed before that day, asked about on the page: worked out here again, from the
  // notes the page offers, those still to shop of the week and of the running week where the
  // page reads it too (from Saturday on).
  let earlier: { line: ShoppingLine; to: ShoppingTrip }[] = [];
  if (input.earlier) {
    const running = mondayOf(now);
    const more =
      input.week === planningWeek(now) && input.week !== running
        ? (await loadShoppingNotes(db, household, running)).notes
        : [];
    const open = [...more, ...notes].filter((each) => each.completed === null);
    earlier = tooLateOn(
      lines,
      note.trip,
      target,
      open.map((each) => each.trip),
      now,
      index,
    ).flatMap(({ line: entry, to }) => (to ? [{ line: entry, to }] : []));
  }
  for (const { line: entry, to } of earlier) {
    await moveLines(db, household, [{ key: entry.key, origins: originsOf(entry, note.trip) }], to);
  }
  const rest = lines.filter((entry) => !earlier.some((each) => each.line === entry));
  // The lines go, and so does the errand: what the plan needs later is bought on the new day
  // by itself, and what keeps from there, such as milk for Sunday, needs no errand of its own.
  await moveLines(
    db,
    household,
    rest.map((entry) => ({ key: entry.key, origins: originsOf(entry, note.trip) })),
    target,
  );
  await moveErrand(db, household, note.trip, input.day);
  // Worked out with the errand on its new day, a note before the one chosen can draw a line
  // the errand bought, and the move stored on the old day's list no longer finds it: stored
  // again from where it lands (7 December 2026).
  const chosen = [...earlier, ...rest.map((entry) => ({ line: entry, to: target }))];
  const after = (await loadShoppingNotes(db, household, input.week)).notes.flatMap((each) =>
    each.view.groups.flatMap((group) => group.lines).map((entry) => entry.line),
  );
  for (const { line: entry, to } of strayLines(chosen, after)) {
    const landed = { date: entry.shoppingDate, place: entry.place };
    await moveLines(db, household, [{ key: entry.key, origins: originsOf(entry, landed) }], to);
  }
  goTo({ ...input, note: noteId(target) });
}

/**
 * "Neuer Zettel": opens a note for a place on a day of the week from today on, and shows it
 * to be written on. A note that is there already is simply shown.
 */
export async function openListNote(form: FormData): Promise<void> {
  const input = read(
    z.object({
      week: place.shape.week,
      place: z.enum(PLACES),
      day: z.string().refine(isIsoDate),
    }),
    form,
  );
  const household = await requireHousehold();
  if (!daysToOpen(input.week, today()).includes(input.day)) {
    redirect(`/einkauf?w=${input.week}`);
  }
  const trip = { date: input.day, place: input.place };
  await openNote(await createSessionClient(), household.id, trip);
  revalidatePath("/einkauf");
  redirect(`/einkauf?w=${input.week}&zettel=${noteId(trip)}`);
}

/** Puts away a note opened by hand that nothing is written on. */
export async function putAwayListNote(form: FormData): Promise<void> {
  const input = read(place, form);
  const household = await requireHousehold();
  const db = await createSessionClient();
  const { notes } = await loadShoppingNotes(db, household, input.week);
  const note = notes.find((entry) => entry.id === input.note);
  const empty =
    note &&
    note.view.groups.every((group) => group.lines.length === 0) &&
    note.view.notBought.length === 0;
  if (note?.openedByHand && empty) await putAwayNote(db, note.trip);
  goTo({ ...input, back: "all" });
}
