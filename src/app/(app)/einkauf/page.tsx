import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BACK, FORWARD } from "@/lib/transitions";
import { BackLink } from "@/components/back-link";
import Link from "next/link";
import { ArrowIcon, NoteIcon } from "@/components/icons";
import { PictogramIcon } from "@/components/pictogram";
import { PrintButton } from "@/components/print-button";
import { PdfLink } from "@/components/pdf-link";
import { KeepForTheShop } from "@/components/service-worker";
import { SheetHoles } from "@/components/sheet-holes";
import { ShopLogo } from "@/components/shop-logo";
import { SubmitButton } from "@/components/submit-button";
import { TickCount } from "@/components/ticks";
import type { Shop } from "@/domain/catalog";
import {
  addDays,
  mondayOf,
  planningWeek,
  weekRange,
  type IsoDate,
  hasWeekBefore,
  weekdayLong,
  weekdayShort,
  weekShown,
} from "@/domain/dates";
import { familyName } from "@/domain/family";
import { byDayAndMeal, needsRecipe } from "@/domain/plan";
import { groupAtHome, type AtHomeGroup } from "@/domain/shopping-list/at-home";
import { ROLL_ON_FROM } from "@/domain/shopping-list/roll-on";
import { marketsOfNote, namesText } from "@/domain/shopping-list/supermarkets";
import { noteId } from "@/domain/shopping-list/trips";
import {
  arrangeNotes,
  daysToOpen,
  justFinished,
  nextErrand,
  noteOpen,
  nothingOnTheNotes,
} from "@/domain/shopping-list/week-notes";
import { dayName, noteName, PLACE_LOOK, PLACE_NAME, whenText } from "@/lib/list-text";
import { hasErrandFrom, pagesForTheShop } from "@/lib/offline-pages";
import { addRecipeFor } from "@/lib/origin";
import { MEAL_NAME } from "@/lib/plan-text";
import { printRules } from "@/lib/note-paper";
import { momentNow, today } from "@/lib/today";
import { TICKS_WAITING_COOKIE } from "@/lib/tick-sync";
import { PANES_COOKIE } from "@/lib/wide-screen";
import { requireHousehold } from "@/server/auth";
import { loadShoppingNotes, rollOnErrands, type NoteList } from "@/server/shopping/list";
import { loadOwnRestock } from "@/server/shopping/restock";
import { createSessionClient } from "@/server/supabase/server";
import { buyAfterAll } from "./actions";
import { NoteHead, NoteSheet, pageLinesOf } from "./note-sheet";
import { NoteRows } from "./note-rows";
import { OpenNote } from "./open-note";
import { WideScreen } from "./wide-screen";

export const metadata: Metadata = { title: "Einkaufszettel" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** How many lines a note shows of itself while it lies among the others. */
const PREVIEW = 7;

/**
 * The shopping notes of a week. Every errand has a note of its own: the supermarket on
 * Monday, the market on Saturday. They lie next to each other as small notes; one is picked
 * up to work through it. On a wide screen, an iPad held across or a laptop, the notes are
 * rows at the left and the open one lies beside them (`.panes`).
 */
export default async function ShoppingPage(props: PageProps<"/einkauf">) {
  const params = await props.searchParams;
  // Whether the device said its screen is wide enough for the notes beside the open one.
  const wide = (await cookies()).get(PANES_COOKIE)?.value === "1";
  const household = await requireHousehold();
  const now = today();
  const moment = momentNow();
  const thisWeek = planningWeek(now);
  const running = mondayOf(now);
  const week = weekShown(one(params.w), thisWeek, household.firstWeek);
  // From Saturday on the page opens on the week ahead, while that day's market and dm are
  // notes of the running week: its notes are read too, for the next errand. Also beside a
  // note picked up: on a wide screen the notes lie next to it.
  const readRunning = week === thisWeek && week !== running;
  const db = await createSessionClient();
  const read = () =>
    Promise.all([
      loadShoppingNotes(db, household, week),
      loadOwnRestock(now),
      readRunning ? loadShoppingNotes(db, household, running).then((each) => each.notes) : [],
    ] as const);
  // A note not shopped by the evening of its day goes on to the next day (`rollOn`), before
  // the page shows it: on the week the page opens on, which holds the running week's notes,
  // and the week before, whose notes may not have been looked at since their evening.
  // Not while ticks of this device wait for the server: made offline in the shop, they
  // would stay on the note it moved away from.
  const ticksWaiting = (await cookies()).get(TICKS_WAITING_COOKIE)?.value === "1";
  const opening = (week === thisWeek || week === running) && !ticksWaiting;
  const before = addDays(running, -7);
  const [first, weekBefore] = await Promise.all([
    read(),
    opening && addDays(before, 6) >= ROLL_ON_FROM
      ? loadShoppingNotes(db, household, before).then((each) => each.notes)
      : [],
  ]);
  const rolled =
    opening &&
    (await rollOnErrands(
      db,
      household,
      [...weekBefore, ...first[2], ...first[0].notes],
      first[0].supermarkets,
    ));
  const [
    { notes, atHome, index, members, supermarkets, readAt, choices, history, slots },
    noted,
    runningNotes,
  ] = rolled ? await read() : first;
  // Typed meals without a recipe: their ingredients are on no note.
  const withoutRecipe = slots.filter(needsRecipe).sort(byDayAndMeal);
  // The notes of the running week are kept on the device for the shop, and the next errand
  // with them when it lies in the week after. From Saturday on the week ahead keeps today's
  // notes of the running week with its own.
  const trips = notes.map((note) => note.trip);
  const keep =
    (week === thisWeek || week === running) &&
    pagesForTheShop(
      week,
      trips,
      now,
      hasErrandFrom(trips, now)
        ? []
        : (await loadShoppingNotes(db, household, addDays(week, 7))).notes.map((note) => note.trip),
      runningNotes.map((note) => note.trip),
    );

  // The notes still to shop, of this week and the running one: where a line moved to a shop
  // without a day is asked to join the note that shop has already.
  const errands = [
    ...new Map(
      [...runningNotes, ...notes]
        .filter((note) => note.completed === null)
        .map((note) => [note.id, note.trip]),
    ).values(),
  ];
  const open = notes.reduce((sum, note) => sum + note.open, 0);
  const atHomeGroups = groupAtHome(atHome, index);
  // "Bei den Stührmanns": the household's name where it is a family name.
  const family = familyName(household.name);
  const done = notes.reduce((sum, note) => sum + note.done, 0);
  // What is still to do first; an errand done goes to the foot. A note with nothing on it to
  // buy is not shown while others have something, unless it was opened by hand to write on.
  const arranged = arrangeNotes(notes, now, (note) =>
    note.view.groups.every((group) => group.lines.length === 0),
  );
  // The week the page opens on starts with its next errand, large, a tap away from the shop.
  // From Saturday on that is the week ahead, and the errand can be a note of the week before.
  const next =
    week === thisWeek
      ? nextErrand(
          [
            { week: running, notes: runningNotes },
            { week, notes: arranged.toDo },
          ],
          now,
        )
      : undefined;
  const nothing = nothingOnTheNotes(open + done, atHome.length, next);
  // The note that lies open: the one in the address, and on a screen the device said is wide
  // without one the next errand, else the first note. A page drawn before the device said so
  // is read once more where it would be drawn otherwise (`WideScreen`).
  const inOrder = [...arranged.toDo, ...arranged.done];
  const asked = one(params.zettel);
  const shown = noteOpen(week, notes, inOrder, { asked, wide, next });
  const picked = shown?.asked ? shown.note : undefined;
  const ask = !wide && noteOpen(week, notes, inOrder, { asked, wide: true, next }) !== undefined;
  const marketsOf = (note: NoteList) =>
    note.trip.place === "supermarket" ? marketsOfNote(note.view, supermarkets) : [];
  const justDone = (note: NoteList) =>
    note.completed !== null && justFinished(note.completed.at, moment);
  const tile = (note: NoteList) => (
    <li key={note.id}>
      <NoteTile note={note} week={week} today={now} markets={marketsOf(note)} />
    </li>
  );
  const row = (note: NoteList, of: IsoDate) => (
    <NoteRow
      note={note}
      week={of}
      today={now}
      markets={marketsOf(note)}
      renderedAt={readAt}
      selected={note.id === shown?.note.id}
      justDone={justDone(note)}
    />
  );

  return (
    <div className="mx-auto max-w-5xl">
      {/* Printed, the note has the size and the layout of its PDF. */}
      {shown && <style>{printRules()}</style>}
      {/* The week's head: on a phone not over a note picked up, which has its way back. */}
      <div
        className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-2.5 ${
          picked ? "max-lg:hidden" : ""
        } ${shown ? "print:hidden" : ""}`}
      >
        <div>
          <p className="eyebrow">
            Einkaufszettel
            {open + done + atHome.length > 0 && (
              <span className="font-normal">
                {" "}
                · {open} offen{done > 0 ? `, ${done} gekauft` : ""}
              </span>
            )}
          </p>
          <h1 className="title mt-0.5">{weekRange(week)}</h1>
        </div>
        {/* The week as one control, as on the plan; the plan itself a word next to it. All in
            one row on a phone: the arrows are signs, as on the plan. */}
        <nav
          aria-label="Woche wechseln"
          className="flex flex-wrap items-center gap-1.5 max-sm:text-sm sm:gap-x-3"
        >
          <span className="capsule">
            {/* Not before the week the household started with the app. */}
            {hasWeekBefore(week, household.firstWeek) ? (
              <Link
                href={`/einkauf?w=${addDays(week, -7)}`}
                prefetch
                transitionTypes={[BACK]}
                aria-label="Vorige Woche"
              >
                <ArrowIcon back />
              </Link>
            ) : (
              <a aria-disabled="true" aria-label="Vorige Woche" className="opacity-30">
                <ArrowIcon back />
              </a>
            )}
            {week !== thisWeek && (
              <Link
                href={`/einkauf?w=${thisWeek}`}
                prefetch
                transitionTypes={[thisWeek > week ? FORWARD : BACK]}
              >
                Aktuelle
              </Link>
            )}
            <Link
              href={`/einkauf?w=${addDays(week, 7)}`}
              prefetch
              transitionTypes={[FORWARD]}
              aria-label="Nächste Woche"
            >
              <ArrowIcon />
            </Link>
          </span>
          <Link href={`/woche?w=${week}`} className="link inline-flex min-h-11 items-center">
            Zum Wochenplan
          </Link>
        </nav>
      </div>

      {/* Said once above the notes, on a phone and beside the open note alike, so that nobody
          takes the list for complete (7 December 2026). */}
      {withoutRecipe.length > 0 && (
        <p
          className={`recipe-missing mt-3 ${picked ? "max-lg:hidden" : ""} ${shown ? "print:hidden" : ""}`}
        >
          <span>
            <span aria-hidden>⚠ </span>Ohne Rezept, Zutaten fehlen:
          </span>
          {withoutRecipe.map((slot) => (
            <span key={slot.id} className="inline-flex items-center gap-1.5">
              {slot.label} ({weekdayShort(slot.date)})
              <Link
                href={addRecipeFor(slot.date, slot.meal)}
                className="recipe-add"
                aria-label={`${weekdayLong(slot.date)} ${MEAL_NAME[slot.meal]}: Rezept hinzufügen`}
              >
                + Rezept
              </Link>
            </span>
          ))}
        </p>
      )}

      <div className={shown ? "panes" : undefined}>
        {/* The notes of the week: tiles, or on a wide screen rows beside the open one. */}
        <div
          className={`pane-list ${picked ? "max-lg:hidden" : ""} ${shown ? "print:hidden" : ""}`}
        >
          {nothing && <PictogramIcon name="wagen" className="empty-picture mt-6" />}
          {nothing && (
            <p className="text-muted">
              {family
                ? `Bei den ${family} steht noch nichts auf den Einkaufszetteln.`
                : "Noch nichts auf den Einkaufszetteln."}{" "}
              Sie füllen sich aus dem{" "}
              <Link href={`/woche?w=${week}`} className="link underline">
                Wochenplan
              </Link>
              .
            </p>
          )}

          <ul
            aria-label="Zettel"
            className={`tiles mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 ${
              shown ? "lg:hidden" : ""
            }`}
          >
            {/* The next errand is its note itself, first and in a row of its own, as wide as
                the other notes, with "Jetzt einkaufen" on it: one tap from the page to the
                shop. Chosen on 24 November 2026: large and apart from the notes, it did not
                show which note was meant. */}
            {next && (
              <li className="next-errand sm:col-span-2 lg:col-span-3">
                <section
                  aria-labelledby="naechster-einkauf"
                  className="sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)]"
                >
                  <h2 id="naechster-einkauf" className="eyebrow mb-2">
                    Nächster Einkauf
                  </h2>
                  <NoteTile
                    note={next.note}
                    week={next.week}
                    today={now}
                    markets={marketsOf(next.note)}
                  >
                    <p className="px-4 pt-1 pb-4">
                      <Link
                        href={`/einkauf?w=${next.week}&zettel=${next.note.id}#laden`}
                        className="btn btn-primary"
                      >
                        Jetzt einkaufen
                      </Link>
                    </p>
                  </NoteTile>
                </section>
              </li>
            )}
            {arranged.toDo.filter((note) => note.id !== next?.note.id).map(tile)}
            {noted.length > 0 && (
              <li>
                <a href="#merkzettel" className="note lift flex h-full flex-col px-4 pt-6 pb-4">
                  <span className="flex items-center gap-2 text-lg font-bold tracking-tight">
                    <NoteIcon />
                    Merkzettel
                  </span>
                  <span className="note-lines mt-2 block flex-1">
                    {noted.slice(0, PREVIEW).map((item) => (
                      <span key={item.id} className="block truncate py-1">
                        {item.text}
                      </span>
                    ))}
                  </span>
                  <span className="muted mt-2 text-sm">
                    {entriesText(noted.length)}, noch auf keinem Zettel
                  </span>
                </a>
              </li>
            )}
          </ul>

          {/* The same notes as rows, the next errand first, those done under "Erledigt":
              arrow up and down open the one above or below. */}
          {shown && (
            <NoteRows>
              <ul aria-label="Zettel" className="mt-4 space-y-0.5">
                {next && (
                  <li>
                    <h2 className="eyebrow mb-1 px-2.5">Nächster Einkauf</h2>
                    {row(next.note, next.week)}
                  </li>
                )}
                {arranged.toDo
                  .filter((note) => note.id !== next?.note.id)
                  .map((note) => (
                    <li key={note.id}>{row(note, week)}</li>
                  ))}
                {noted.length > 0 && (
                  <li>
                    <a href="#merkzettel" className="note-row">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-[0.6rem] bg-note">
                        <NoteIcon />
                      </span>
                      <span className="text-lg leading-tight font-bold tracking-tight">
                        Merkzettel
                      </span>
                      <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">
                        {entriesText(noted.length)}
                      </span>
                    </a>
                  </li>
                )}
              </ul>
              {arranged.done.length > 0 && (
                <section aria-label="Erledigt" className="mt-6">
                  <h2 className="eyebrow px-2.5">Erledigt</h2>
                  <ul aria-label="Erledigte Zettel" className="mt-1 space-y-0.5">
                    {arranged.done.map((note) => (
                      <li key={note.id}>{row(note, week)}</li>
                    ))}
                  </ul>
                </section>
              )}
            </NoteRows>
          )}

          {daysToOpen(week, now).length > 0 && (
            <OpenNote week={week} days={daysToOpen(week, now)} />
          )}

          {arranged.done.length > 0 && (
            <section aria-labelledby="erledigt" className={`mt-10 ${shown ? "lg:hidden" : ""}`}>
              <h2 id="erledigt" className="eyebrow">
                Erledigt
              </h2>
              {/* Small, as a meal of the week: two in a row on a phone, more where there is
                  room. */}
              <ul
                aria-label="Erledigte Zettel"
                className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
              >
                {arranged.done.map((note) => (
                  <li key={note.id}>
                    <DoneTile
                      note={note}
                      week={week}
                      today={now}
                      markets={marketsOf(note)}
                      justDone={justDone(note)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {atHomeGroups.length > 0 && (
            <AtHomeList groups={atHomeGroups} week={week} inPane={shown !== undefined} />
          )}

          {/* One link: a chip for every note wrapped onto three rows on a phone. A note on its
              own is a PDF from its page. */}
          {open > 0 && (
            <p className="mt-8 border-t border-line pt-2">
              <PdfLink
                href={`/einkauf/pdf?w=${week}`}
                name={`Einkaufszettel ${weekRange(week)}`}
                className="link inline-flex min-h-11 items-center gap-1.5"
              >
                Alle Zettel als PDF
              </PdfLink>
            </p>
          )}
        </div>

        {/* The open note: picked up over the whole page on a phone, beside the notes on a wide
            screen. Printed, it is the note alone. */}
        {shown && (
          <div className={`pane-note ${picked ? "" : "max-lg:not-print:hidden"}`}>
            <OpenSheet
              shown={shown}
              // Drawn afresh when it is picked in the address: on an iPad turned upright,
              // "Jetzt einkaufen" on the next errand's tile leads to it with #laden, which only
              // a view for the shop that comes new opens.
              key={picked ? picked.id : `${shown.note.id}:default`}
              heading={wide ? "h2" : "h1"}
              week={week}
              index={index}
              today={now}
              members={members}
              supermarkets={supermarkets}
              shoppingDays={household.shoppingDays}
              errands={errands}
              renderedAt={readAt}
              choices={choices}
              history={history}
            />
          </div>
        )}
      </div>
      {keep && <KeepForTheShop pages={keep} readAt={readAt} />}
      <WideScreen ask={ask} />
    </div>
  );
}

/**
 * A note open: on a phone with the way back to all notes, and wherever it lies "Drucken" and
 * "Als PDF" above it.
 */
function OpenSheet({
  shown,
  week,
  ...sheet
}: { shown: { week: IsoDate; note: NoteList }; week: IsoDate } & Omit<
  React.ComponentProps<typeof NoteSheet>,
  "note" | "week"
>) {
  const notePdf = `/einkauf/pdf?w=${shown.week}&zettel=${shown.note.id}`;
  const noteTitle = `Einkaufszettel ${noteName(shown.note.trip)}`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end print:hidden">
        {/* Beside the notes, the way back is not needed. */}
        <span className="lg:hidden">
          <BackLink href={`/einkauf?w=${week}`}>Alle Zettel</BackLink>
        </span>
        <span className="flex gap-2">
          {shown.note.open > 0 && <PrintButton href={notePdf} name={noteTitle} />}
          <PdfLink href={notePdf} name={noteTitle} className="btn btn-small">
            Als PDF
          </PdfLink>
        </span>
      </div>
      <NoteSheet note={shown.note} week={shown.week} {...sheet} />
    </>
  );
}

/**
 * "Haben wir schon": what the week needs and is at home, each thing once by kind of grocery.
 * "Doch kaufen" puts it on the note that buys it next.
 */
function AtHomeList({
  groups: atHomeGroups,
  week,
  inPane,
}: {
  groups: AtHomeGroup[];
  week: IsoDate;
  /** Under the notes in the narrow pane of a wide screen: one column there. */
  inPane: boolean;
}) {
  return (
    // A row to open, under a hairline: a white card with an edge was a box among the notes
    // (audit, 24 November 2026).
    <details id="haben-wir-schon" className="mt-8 border-t border-line pt-1">
      <summary className="flex min-h-11 items-center justify-between gap-3 font-semibold">
        <span>Haben wir schon</span>
        <span className="text-sm font-normal text-muted tabular-nums">
          {atHomeGroups.reduce((sum, group) => sum + group.items.length, 0)}
        </span>
      </summary>
      <p className="text-sm text-muted">
        Wird für die Woche gebraucht, steht aber auf keinem Zettel. „Doch kaufen“ schreibt es auf
        den Zettel, der es als Nächstes kauft.
      </p>
      <div className={`mt-3 gap-x-10 sm:columns-2 ${inPane ? "lg:columns-1" : "lg:columns-3"}`}>
        {atHomeGroups.map(({ aisleGroup, items }) => (
          <section
            key={aisleGroup.id}
            aria-label={aisleGroup.name}
            className="mb-4 break-inside-avoid-column"
          >
            <h3 className="eyebrow">{aisleGroup.name}</h3>
            <ul className="mt-1">
              {items.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 border-b border-rule py-0.5"
                >
                  <span className="min-w-0">{item.label}</span>
                  <form action={buyAfterAll}>
                    <input type="hidden" name="week" value={week} />
                    <input type="hidden" name="note" value={noteId(item.lines[0].trip)} />
                    <input type="hidden" name="back" value="all" />
                    {item.lines.map(({ trip, line }) => (
                      <input
                        key={`${noteId(trip)}|${line.line.key}`}
                        type="hidden"
                        name="line"
                        value={`${noteId(trip)}|${line.line.key}`}
                      />
                    ))}
                    <SubmitButton
                      className="link min-h-11 text-sm whitespace-nowrap"
                      label={`${item.label} doch kaufen`}
                    >
                      Doch kaufen
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}

/**
 * A note's name as it shows: its supermarkets, "Aldi & Rewe", or its place. A link to the note
 * starts its name for a screen reader with it, so that what is read out is what is seen.
 */
function shownName(note: NoteList, markets: Shop[]): string {
  return markets.length > 0
    ? namesText(markets.map((shop) => shop.name))
    : PLACE_NAME[note.trip.place];
}

/** What a link to a note is called: "Aldi & Rewe, Montag, 23. November: 3 offen". */
function noteLabel(note: NoteList, markets: Shop[]): string {
  return `${shownName(note, markets)}, ${whenText(note.trip)}: ${
    note.completed ? "erledigt" : `${note.open} offen`
  }`;
}

/** What a note with nothing on it says. */
function nothingText(note: NoteList): string {
  return note.trip.place === "drugstore" ? "Noch nichts notiert" : "Nichts zu kaufen";
}

/** "1 Eintrag", "3 Einträge". */
function entriesText(count: number): string {
  return count === 1 ? "1 Eintrag" : `${count} Einträge`;
}

/**
 * A note as a row beside the open one, on a wide screen: its place or supermarkets and its
 * day, as its tile has them, and how much is open, with this device's ticks the page does not
 * know yet (`TickCount`). The open one is selected. A note done is one compact line, pale, as
 * its small tile below 64rem: its supermarkets or place, its day and its stamp.
 */
function NoteRow({
  note,
  week,
  today: now,
  markets,
  renderedAt,
  selected,
  justDone,
}: {
  note: NoteList;
  week: IsoDate;
  today: IsoDate;
  markets: Shop[];
  renderedAt: number;
  selected: boolean;
  /** Finished moments ago: its stamp is pressed on (`justFinished`). */
  justDone: boolean;
}) {
  const lines = pageLinesOf(note.view);
  const link = {
    href: `/einkauf?w=${week}&zettel=${note.id}`,
    "aria-label": noteLabel(note, markets),
    "aria-current": selected || undefined,
    "data-row": true,
  };
  return note.completed ? (
    <Link {...link} className="note-row done-row">
      <SmallMark note={note} markets={markets} />
      <span className="min-w-0 truncate">
        <span className="font-semibold">{shownName(note, markets)}</span>{" "}
        <span className="text-sm text-muted">{shortDay(note, now)}</span>
      </span>
      <DoneStamp note={note} pressed={justDone} />
    </Link>
  ) : (
    <Link {...link} className="note-row">
      <NoteHead note={note} today={now} markets={markets} />
      <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">
        {lines.length === 0 ? (
          nothingText(note)
        ) : (
          <TickCount page={{ week, note: note.id, renderedAt }} lines={lines} />
        )}
      </span>
    </Link>
  );
}

/**
 * A note as it lies among the others: its heading, its first lines, and how much is open.
 * The next errand carries "Jetzt einkaufen" on it (`children`): beside the note's link, not in
 * it, as the heart on a recipe card, and both on the sheet that lifts.
 */
function NoteTile({
  note,
  week,
  today: now,
  markets,
  children,
}: {
  note: NoteList;
  week: IsoDate;
  today: IsoDate;
  /** The supermarkets a supermarket note is taken to, the main one first. */
  markets: Shop[];
  children?: React.ReactNode;
}) {
  const lines = note.view.groups.flatMap((group) => group.lines);
  const more = lines.length - PREVIEW;
  const href = `/einkauf?w=${week}&zettel=${note.id}`;
  const label = noteLabel(note, markets);
  const sheet = "sheet lift relative flex h-full flex-col";
  const face = (
    <>
      <SheetHoles />
      {lines.length === 0 ? (
        // Nothing to buy: a slim strip with its place, its day and that it is empty. A full
        // page for an empty note made the shopping notes look like more work than they are.
        <span className="flex items-center justify-between gap-3 px-4 pt-2.5 pb-3">
          <NoteHead note={note} today={now} markets={markets} />
          <span className="shrink-0 text-sm text-muted">{nothingText(note)}</span>
        </span>
      ) : (
        // As tall as what is on it.
        <span className="flex flex-1 flex-col px-4 pt-2.5 pb-3">
          {/* How many are open stands beside the head: at the foot it took a row of its own. */}
          <span className="flex items-start justify-between gap-3">
            <NoteHead note={note} today={now} markets={markets} />
            <span className="mt-0.5 shrink-0 text-sm text-muted tabular-nums">
              {`${note.open} offen${note.done > 0 ? `, ${note.done} gekauft` : ""}`}
            </span>
          </span>
          <span className="mt-2 block flex-1 text-sm">
            {lines.slice(0, PREVIEW).map((entry) => (
              <span
                key={entry.line.key}
                className={`block truncate border-b border-rule py-1 ${
                  entry.checked ? "text-muted line-through" : ""
                }`}
              >
                {entry.text}
              </span>
            ))}
          </span>
          {more > 0 && <span className="mt-1.5 text-sm text-muted">und {more} weitere</span>}
        </span>
      )}
    </>
  );
  return children ? (
    <div className={sheet}>
      <Link href={href} aria-label={label} className="flex flex-1 flex-col">
        {face}
      </Link>
      {children}
    </div>
  ) : (
    <Link href={href} className={sheet} aria-label={label}>
      {face}
    </Link>
  );
}

/**
 * A note done, small under "Erledigt", as a meal of the week is: its supermarkets or place,
 * its day and the stamp of who made the last tick, pale, without lines or counts. A tap opens
 * it as any note. Chosen on 7 December 2026: as full tiles the errands done took as much room
 * as those still to shop.
 */
function DoneTile({
  note,
  week,
  today: now,
  markets,
  justDone,
}: {
  note: NoteList;
  week: IsoDate;
  today: IsoDate;
  markets: Shop[];
  /** Finished moments ago: its stamp is pressed on (`justFinished`). */
  justDone: boolean;
}) {
  return (
    <Link
      href={`/einkauf?w=${week}&zettel=${note.id}`}
      aria-label={noteLabel(note, markets)}
      className="done-tile"
    >
      <span className="flex w-full min-w-0 items-center gap-2">
        <SmallMark note={note} markets={markets} />
        <span className="truncate leading-tight font-semibold">{shownName(note, markets)}</span>
      </span>
      <span className="mt-0.5 text-sm text-muted">{shortDay(note, now)}</span>
      <DoneStamp note={note} pressed={justDone} />
    </Link>
  );
}

/** A note's day in few letters, "Mo 1.", or "Heute". */
function shortDay(note: NoteList, now: IsoDate): string {
  return note.trip.date === now ? "Heute" : dayName(note.trip.date);
}

/** The logos of a note's supermarkets, small, or its place's pictogram on its pastel. */
function SmallMark({ note, markets }: { note: NoteList; markets: Shop[] }) {
  const look = PLACE_LOOK[note.trip.place];
  return markets.length > 0 ? (
    <span className="flex shrink-0 -space-x-1.5">
      {markets.slice(0, 3).map((shop) => (
        <ShopLogo key={shop.id} shop={shop} size={24} />
      ))}
    </span>
  ) : (
    <span className={look.tone}>
      <span className="badge size-6 rounded-[0.4rem]">
        <PictogramIcon name={look.pictogram} className="h-[70%] w-[70%]" />
      </span>
    </span>
  );
}

/**
 * The stamp of an errand done: who made the last tick, "✓ Lena", or "✓ Erledigt" where that
 * is not known. Done moments ago, it is pressed on (`.stamp-pressed`); on every later visit
 * it is simply there.
 */
function DoneStamp({ note, pressed }: { note: NoteList; pressed: boolean }) {
  return (
    <span className={`done-stamp ${pressed ? "stamp-pressed" : ""}`}>
      ✓ {note.completed?.by ?? "Erledigt"}
    </span>
  );
}
