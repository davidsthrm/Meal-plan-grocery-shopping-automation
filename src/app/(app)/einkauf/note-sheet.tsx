import { TickIcon } from "@/components/icons";
import {
  ActionRow,
  CompleteLines,
  LineActions,
  MovedAwayRow,
  NotBoughtRow,
  type ActionLine,
} from "@/components/line-actions";
import { PictogramIcon } from "@/components/pictogram";
import { SheetHoles } from "@/components/sheet-holes";
import { ShopLogo } from "@/components/shop-logo";
import { StoreView, type StoreNote } from "@/components/store-view";
import { SubmitButton } from "@/components/submit-button";
import { SuggestingField } from "@/components/suggesting-field";
import { TickedLast, TickedPart, type TickedSection } from "@/components/ticked-last";
import {
  SyncStatus,
  TickCount,
  TickRefresh,
  type NotePage,
  type PageLine,
} from "@/components/ticks";
import type { AisleGroup, CatalogIndex, Shop } from "@/domain/catalog";
import { addDays, type IsoDate } from "@/domain/dates";
import { lastNoteInTime, noteAfter, tooLateOn, type TooLate } from "@/domain/shopping-list/at-home";
import { blocks, dayProblems, lineWindow, noteDays } from "@/domain/shopping-list/change-day";
import { decisionOf, plannedOf } from "@/domain/shopping-list/decisions";
import { DRUGSTORE_ITEMS, FOR_WHOM_MAX, QUANTITY_MAX } from "@/domain/shopping-list/drugstore";
import { formatAmount, formatPurchase } from "@/domain/shopping-list/format";
import { isRest, type ViewLine } from "@/domain/shopping-list/present";
import { coversOf } from "@/domain/shopping-list/types";
import {
  choiceOf,
  itemKey,
  suggestShops,
  type PastChoice,
  type ShopChoice,
} from "@/domain/shopping-list/shop-choice";
import {
  marketsOfNote,
  namesText,
  sectionsByShop,
  supermarketOf,
} from "@/domain/shopping-list/supermarkets";
import { noteId, type ShoppingDay, type ShoppingTrip } from "@/domain/shopping-list/trips";
import type { Unit } from "@/domain/units";
import {
  coversText,
  dayName,
  dayTitle,
  exactText,
  neededText,
  noteName,
  PLACE_LOOK,
  PLACE_NAME,
  problemText,
  sourceText,
  whenNeeded,
  whenText,
} from "@/lib/list-text";
import { chosenShop, type NoteList } from "@/server/shopping/list";
import { addDrugstoreEntry, addListEntry, markAtHome, putAwayListNote } from "./actions";
import { NoteDay, type LateAsk } from "./note-day";

/** The heading every note has: where, and when. */
export function NoteHead({
  note,
  today: now,
  markets = [],
}: {
  note: NoteList;
  today?: IsoDate;
  /**
   * The supermarkets a supermarket note is taken to, the main one first (`marketsOfNote`):
   * their logos and names stand there instead of the cart and "Supermarkt", "Aldi & Rewe".
   */
  markets?: Shop[];
}) {
  const { trip } = note;
  const look = PLACE_LOOK[trip.place];
  const shops = trip.place === "supermarket" ? markets : [];
  return (
    <span className={`flex items-center gap-3 ${look.tone}`}>
      {shops.length > 0 ? (
        <span className="flex shrink-0 -space-x-2 print:hidden">
          {shops.slice(0, 3).map((shop) => (
            <ShopLogo key={shop.id} shop={shop} size={shops.length > 1 ? 36 : 44} />
          ))}
        </span>
      ) : (
        <span className="badge size-11 print:hidden">
          <PictogramIcon name={look.pictogram} className="h-[66%] w-[66%]" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-lg leading-tight font-bold tracking-tight">
          {shops.length > 0 ? namesText(shops.map((shop) => shop.name)) : PLACE_NAME[trip.place]}
        </span>
        <span className="block text-sm font-normal text-muted print:text-black">
          {now && trip.date === now ? "Heute" : whenText(trip)}
        </span>
      </span>
    </span>
  );
}

/** The fields that say which note of which week a form on the note is about. */
function Where({ week, note }: { week: IsoDate; note: string }) {
  return (
    <>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="note" value={note} />
      <input type="hidden" name="back" value="note" />
    </>
  );
}

/** The units an amount can be written in by hand, the line's own first. */
const AMOUNT_UNITS: readonly Unit[] = ["Stück", "g", "kg", "ml", "l", "Bund", "Packung"];

/** What a row's actions need to know of a line: the plan, the shops to offer, the units. */
interface RowContext {
  trip: ShoppingTrip;
  index: CatalogIndex;
  supermarkets: Shop[];
  choices: ShopChoice[];
  history: ReadonlyMap<string, PastChoice[]>;
  /** For where "Nicht bekommen" sends a line (`noteAfter`). */
  today: IsoDate;
  days: readonly ShoppingDay[];
  /** The notes still to shop: where a line goes that would be too late (`lastNoteInTime`). */
  errands: readonly ShoppingTrip[];
}

function actionLineOf(view: ViewLine, context: RowContext): ActionLine {
  const { trip, index, supermarkets, choices, history, today, days, errands } = context;
  const item = itemKey(view.line);
  const next = noteAfter(view.line, trip, today, days, index);
  const earlier = lastNoteInTime(view.line, trip, errands, today, index);
  const stands = choiceOf(
    trip.place,
    trip.place === "supermarket" ? (supermarketOf(view, supermarkets)?.id ?? null) : null,
    choices,
  );
  const { suggested, others } = suggestShops(view.line, choices, history.get(item) ?? [], index);
  return {
    key: view.line.key,
    checked: view.checked,
    decision: decisionOf(view),
    label: view.line.label,
    text: view.text,
    purchase: view.purchase,
    units: [...new Set([...(view.purchase ? [view.purchase.unit] : []), ...AMOUNT_UNITS])],
    about: { planned: plannedOf(view, trip), item, shop: stands?.id ?? null },
    covers: coversOf(view.line),
    suggested: suggested.map((choice) => choice.id),
    others: others.map((choice) => choice.id),
    // What the plan needs beyond a purchase is not moved: its key names no line elsewhere,
    // and the line it is the rest of would go along (`withRests`).
    movable: trip.place !== "drugstore" && !isRest(view.line.key),
    next: next && noteId(next),
    earlier: earlier && noteId(earlier),
    window: lineWindow(view.line, index),
    hint: chosenShop(index, view),
  };
}

/** The lines of a note as its ticks know them: to count and to tick, also beside the note. */
export function pageLinesOf(view: NoteList["view"]): PageLine[] {
  return view.groups
    .flatMap((group) => group.lines)
    .map((entry) => ({
      key: entry.line.key,
      checked: entry.checked,
      decision: decisionOf(entry),
      covers: coversOf(entry.line),
    }));
}

/** A note picked up: every line, to tick, to annotate, and to move to another note. */
export function NoteSheet({
  note,
  week,
  index,
  today: now,
  members,
  supermarkets,
  shoppingDays,
  errands,
  renderedAt,
  choices,
  history,
  heading = "h1",
}: {
  note: NoteList;
  week: IsoDate;
  index: CatalogIndex;
  /** Every shop a line can be moved to, and where the household bought what before. */
  choices: ShopChoice[];
  history: ReadonlyMap<string, PastChoice[]>;
  today: IsoDate;
  /** Whom a line on the drugstore's note can be for. */
  members: string[];
  /** The household's supermarkets, the main one first. */
  supermarkets: Shop[];
  /** The household's errands: where a line the shop did not have goes next. */
  shoppingDays: readonly ShoppingDay[];
  /** The notes still to shop: a line moved without a day is offered the one of its shop. */
  errands: readonly ShoppingTrip[];
  /** When the server drew the page, by its clock: ticks of this device after it count more. */
  renderedAt: number;
  /**
   * The note's title: the page's heading where it lies alone, a heading under the week's
   * where it lies beside the notes on a wide screen.
   */
  heading?: "h1" | "h2";
}) {
  const { trip, view } = note;
  const Heading = heading;
  const page: NotePage = { week, note: note.id, renderedAt };
  const pageLines = pageLinesOf(view);
  const drugstore = trip.place === "drugstore";
  const covers = coversText(view);
  // The kinds of grocery a typed line the catalog does not know can be put under.
  const kinds = [...index.aisleGroupById.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, name }) => ({ id, name }));
  // The errand on another day, earlier or later: which days work, which would leave
  // something too long before its meal (said, not stopped), which come after something is
  // needed (said, and asked about when tapped), and why the others do not.
  const lines = view.groups.flatMap((group) => group.lines).map((entry) => entry.line);
  const days = noteDays(trip.date, now).map((day) => {
    const target = { date: day, place: trip.place };
    const problems = dayProblems(lines, target, now, index);
    const late = tooLateOn(lines, trip, target, errands, now, index);
    return {
      day,
      blocked: problems.filter(blocks),
      warned: problems.filter((problem) => !blocks(problem)),
      ask: late.length > 0 ? lateAsk(late, day, choices) : null,
    };
  });
  // A supermarket note has a section per supermarket where the household moved something
  // to another one. Everything else is one walk through one shop.
  const favourites = trip.place === "supermarket" ? supermarkets : [];
  const sections = sectionsByShop(view, favourites);
  const named = sections.some((section) => section.shop && section.shop !== favourites[0]);
  const markets = marketsOfNote(view, favourites);
  // What the actions of a row need, on the note and in the view for the shop alike.
  const context: RowContext = {
    trip,
    index,
    supermarkets: favourites,
    choices,
    history,
    today: now,
    days: shoppingDays,
    errands,
  };
  const notBought = view.notBought.map((entry) => ({
    line: actionLineOf(entry.view, context),
    amount: entry.amount ? formatAmount(entry.amount) : null,
    reason: entry.view.removedReason,
  }));
  const moved = note.movedAway.map(({ line, to }) => ({
    line: {
      key: line.key,
      label: line.label,
      about: {
        planned: {
          name: line.label,
          quantity: line.purchase?.quantity ?? null,
          unit: line.purchase?.unit ?? null,
          date: trip.date,
          place: trip.place,
          shopId: null,
        },
        item: itemKey(line),
        shop: null,
      },
    },
    to,
  }));
  // Every line of the note, drawn here; where it stands, open or under "Gekauft", is the
  // device's to say (`TickedLast`).
  const rows: TickedSection[] = sections.map((section) => ({
    shop:
      named && section.shop
        ? { id: section.shop.id, name: section.shop.name, logoUrl: section.shop.logoUrl }
        : null,
    groups: section.groups.map(({ aisleGroup, lines: entries }) => ({
      name: aisleGroup.name,
      lines: entries.map((line) => ({
        key: line.line.key,
        checked: line.checked,
        decision: decisionOf(line),
        label: line.line.label,
        row: (
          <Line
            view={line}
            action={actionLineOf(line, context)}
            week={week}
            note={trip}
            shop={chosenShop(index, line)}
            drugstore={drugstore}
            kinds={kinds}
            staple={index.ingredientById.get(line.line.ingredientId ?? "")?.isPantryStaple ?? false}
          />
        ),
      })),
    })),
  }));
  // The same note for the shop: large rows, a tap buys.
  const forShop: StoreNote = {
    title:
      markets.length > 0 ? namesText(markets.map((shop) => shop.name)) : PLACE_NAME[trip.place],
    when: whenText(trip),
    markets:
      trip.place === "supermarket"
        ? markets.map(({ id, name, logoUrl }) => ({ id, name, logoUrl }))
        : [],
    look: PLACE_LOOK[trip.place],
    sections: sections.map((section) => ({
      shop:
        named && section.shop
          ? { id: section.shop.id, name: section.shop.name, logoUrl: section.shop.logoUrl }
          : null,
      groups: section.groups.map(({ aisleGroup, lines: entries }) => ({
        name: aisleGroup.name,
        lines: entries.map((entry) => actionLineOf(entry, context)),
      })),
    })),
    notBought,
    moved,
  };
  // What "Einkauf erledigt" asks about: the names, and where each would go.
  const actionLines = forShop.sections.flatMap((section) =>
    section.groups.flatMap((group) => group.lines),
  );

  return (
    <section
      aria-label={`${PLACE_NAME[trip.place]}, ${whenText(trip)}`}
      className="sheet zoom-in mt-4 print:mt-0"
    >
      <SheetHoles />
      <LineActions page={page} note={trip} today={now} choices={choices} errands={errands}>
        <div className="px-4 pt-4 pb-5 sm:px-6 print:p-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Heading>
              <NoteHead note={note} markets={markets} />
            </Heading>
            {pageLines.length > 0 && (
              <p className="text-sm text-muted tabular-nums print:hidden">
                <TickCount page={page} lines={pageLines} />
              </p>
            )}
          </div>
          {covers !== "" && <p className="mt-2 text-sm text-muted print:text-black">{covers}</p>}
          <TickRefresh />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
            <StoreView page={page} note={forShop} />
            <SyncStatus className="text-sm" />
          </div>
          {note.completed && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2 text-accent print:hidden"
            >
              <TickIcon />
              <span>
                <span className="block font-semibold">
                  Erledigt{note.completed.by ? ` von ${note.completed.by}` : ""}
                </span>
                {notBought.length > 0 && (
                  <span className="block text-sm text-ink">{notBoughtText(notBought.length)}</span>
                )}
              </span>
            </p>
          )}
          {view.groups.length === 0 && (
            <div className="mt-4 print:hidden">
              <PictogramIcon
                name={PLACE_LOOK[note.trip.place].pictogram}
                className="empty-picture"
              />
              <p className="text-muted">
                {drugstore ? "Noch nichts notiert." : "Nichts zu kaufen."}
              </p>
            </div>
          )}
          {/* Opened by hand and still empty: it can go again. */}
          {note.openedByHand && view.groups.length === 0 && notBought.length === 0 && (
            <form action={putAwayListNote} className="mt-2 print:hidden">
              <Where week={week} note={note.id} />
              <SubmitButton className="link min-h-11 text-sm">Leeren Zettel wegwerfen</SubmitButton>
            </form>
          )}

          <TickedLast page={page} sections={rows}>
            <TickedPart part="open" variant="note" />

            {moved.length > 0 && (
              <section aria-label="Verschoben" className="mb-5 print:hidden">
                <h3 className="eyebrow">Verschoben</h3>
                <ul className="mt-1">
                  {moved.map((entry) => (
                    <MovedAwayRow key={`${entry.line.key}-${noteId(entry.to)}`} {...entry} />
                  ))}
                </ul>
              </section>
            )}

            {drugstore ? (
              <DrugstoreForm week={week} note={note.id} members={members} />
            ) : (
              <>
                <form action={addListEntry} className="mt-2 flex gap-2 print:hidden">
                  <Where week={week} note={note.id} />
                  <label className="flex-1">
                    <span className="sr-only">Auf den Zettel schreiben</span>
                    <SuggestingField
                      name="text"
                      maxLength={120}
                      list="zutaten"
                      autoComplete="off"
                      className="field"
                      placeholder="Dazuschreiben"
                    />
                  </label>
                  <SubmitButton>Hinzufügen</SubmitButton>
                </form>
                <datalist id="zutaten">
                  {index.catalog.ingredients.map((ingredient) => (
                    <option key={ingredient.id} value={ingredient.name} />
                  ))}
                </datalist>
              </>
            )}

            <div className="mt-5 print:hidden">
              {/* Quiet: "Jetzt einkaufen" is the one green button on the note. */}
              <CompleteLines lines={actionLines} className="btn w-full sm:w-auto" />
            </div>

            {notBought.length > 0 && (
              <section aria-label="Nicht gekaufte Einträge" className="mt-6 print:hidden">
                <h2 className="text-base font-bold tracking-tight">Nicht gekaufte Einträge</h2>
                <ul className="mt-1">
                  {notBought.map((entry) => (
                    <NotBoughtRow key={entry.line.key} {...entry} />
                  ))}
                </ul>
              </section>
            )}

            {lines.length > 0 && !drugstore && (
              <details className="mt-3 print:hidden">
                <summary className="link inline-flex min-h-11 items-center">
                  An einem anderen Tag einkaufen
                </summary>
                <div
                  className="mt-1 flex flex-wrap gap-2"
                  role="group"
                  aria-label="Geht an diesen Tagen"
                >
                  {days
                    .filter((option) => option.blocked.length === 0)
                    .map(({ day, ask }) => (
                      <NoteDay
                        key={day}
                        fields={
                          <>
                            <Where week={week} note={note.id} />
                            <input type="hidden" name="day" value={day} />
                          </>
                        }
                        label={`Einkauf verlegen auf ${dayTitle({ date: day })}`}
                        ask={ask}
                      >
                        {dayWord(day, now)}
                      </NoteDay>
                    ))}
                </div>
                <ul className="mt-2 space-y-1 text-sm text-muted">
                  {days.map(({ day, blocked, warned }) =>
                    blocked.length > 0 ? (
                      <li key={day}>
                        <span className="font-semibold text-ink">{dayName(day)} geht nicht:</span>{" "}
                        {problemText(blocked[0])}
                        {moreText(blocked.length)}
                      </li>
                    ) : warned.length > 0 ? (
                      <li key={day} className="text-warn">
                        <span className="font-semibold">{dayName(day)}:</span>{" "}
                        {problemText(warned[0])}
                        {moreText(warned.length)}
                      </li>
                    ) : null,
                  )}
                </ul>
              </details>
            )}

            {/* At the very end: "Dazuschreiben" stays next to what is still open. */}
            <TickedPart part="bought" variant="note" />
          </TickedLast>
        </div>
      </LineActions>
    </section>
  );
}

/** " Dasselbe gilt für 2 weitere Zeilen.", after the first of `count` problems of a day. */
function moreText(count: number): string {
  if (count < 2) return "";
  return ` Dasselbe gilt für ${count - 1} ${count === 2 ? "weitere Zeile" : "weitere Zeilen"}.`;
}

/**
 * What a day asks where something on the note is needed before it: all on that day, or what
 * is needed earlier on the last note still in time for each (`tooLateOn`). Decided on 7
 * December 2026: the household sometimes buys on the meal's morning, and is asked instead
 * of refused.
 */
function lateAsk(late: readonly TooLate[], day: IsoDate, choices: readonly ShopChoice[]): LateAsk {
  const names = late.map(({ line }) => line.label);
  const first = [...late].sort(
    (a, b) =>
      a.problem.neededOn.localeCompare(b.problem.neededOn) ||
      Number(b.problem.lunch) - Number(a.problem.lunch),
  )[0].problem;
  const once = late.every(({ problem }) => whenNeeded(problem) === whenNeeded(first));
  const on = dayName(day);
  // The note by the shop it is bought at: the main supermarket for the supermarket's.
  const shop = (to: ShoppingTrip) =>
    choices.find((choice) => choice.place === to.place)?.name ?? PLACE_NAME[to.place];
  const going = late.flatMap(({ line, to }) => (to ? [{ line, to }] : []));
  const targets = [...new Set(going.map(({ to }) => noteId(to)))];
  const one = targets.length === 1 ? going[0].to : null;
  return {
    title: `Einkauf am ${on}`,
    question: `${names.join(", ")} ${names.length === 1 ? "wird" : "werden"} ${once ? "am" : "ab"} ${whenNeeded(first)} gebraucht. Wirklich erst am ${on} kaufen?`,
    yes: `Ja, alles am ${on}`,
    earlier:
      going.length === 0
        ? null
        : one
          ? `Diese am ${dayName(one.date)} kaufen (Zettel ${shop(one)}), den Rest am ${on}`
          : `Diese früher kaufen, den Rest am ${on}`,
    lines:
      going.length === 0
        ? ["Kein Zettel davor ist noch rechtzeitig."]
        : one && going.length === late.length
          ? []
          : late.map(({ line, to }) =>
              to
                ? `${line.label}: am ${dayName(to.date)}, Zettel ${shop(to)}`
                : `${line.label}: kein Zettel davor, bleibt dabei`,
            ),
  };
}

/** "Heute", "Morgen", or the day: a chip for doing the errand on another day. */
function dayWord(day: IsoDate, today: IsoDate): string {
  if (day === today) return "Heute";
  if (day === addDays(today, 1)) return "Morgen";
  return dayName(day);
}

/** "2 Einträge nicht gekauft". */
export function notBoughtText(count: number): string {
  return count === 1 ? "1 Eintrag nicht gekauft" : `${count} Einträge nicht gekauft`;
}

/**
 * Writing on the drugstore's note: what, with typical drugstore items suggested while typing,
 * how many, and for whom if it is for someone in particular.
 */
function DrugstoreForm({
  week,
  note,
  members,
}: {
  week: IsoDate;
  note: string;
  members: string[];
}) {
  return (
    <form
      action={addDrugstoreEntry}
      className="mt-2 grid grid-cols-[1fr_5rem] gap-2 sm:grid-cols-[1fr_5rem_10rem_auto] print:hidden"
    >
      <Where week={week} note={note} />
      <label>
        <span className="label">Was</span>
        <SuggestingField
          name="item"
          required
          maxLength={80}
          list="drogerie"
          autoComplete="off"
          className="field"
          placeholder="z. B. Duschgel"
        />
      </label>
      <label>
        <span className="label">Menge</span>
        <input
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          max={QUANTITY_MAX}
          defaultValue={1}
          className="field"
        />
      </label>
      <label className="col-span-2 sm:col-span-1">
        <span className="label">Für wen</span>
        <SuggestingField
          name="forWhom"
          maxLength={FOR_WHOM_MAX}
          list="familie"
          autoComplete="off"
          className="field"
          placeholder="optional"
        />
      </label>
      <SubmitButton className="btn col-span-2 self-end sm:col-span-1">Hinzufügen</SubmitButton>
      <datalist id="drogerie">
        {DRUGSTORE_ITEMS.map((item) => (
          <option key={item.name} value={item.name} />
        ))}
      </datalist>
      <datalist id="familie">
        {members.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </form>
  );
}

/**
 * One line of a note: a box to tick, the text, and behind it what it is for. Moving it,
 * changing its amount and note, and "haben wir noch, nur diese Woche" are the arrow, the pen
 * and the bin at the end of the line, and only there: the same buttons once more in the
 * opened line made it a wall of buttons (October 2026), and the forms it held, four on every
 * line, became one editor per note, the pen's (November 2026).
 */
function Line({
  view,
  action,
  week,
  note,
  shop,
  drugstore,
  kinds,
  staple,
}: {
  view: ViewLine;
  /** The line as its actions know it: the bin, pen and arrow, and the swipe. */
  action: ActionLine;
  week: IsoDate;
  note: ShoppingTrip;
  /** The shop, where the line names one on purpose. */
  shop: string | null;
  /** A line of the drugstore's note: written by hand, sorted by the drugstore's sections. */
  drugstore: boolean;
  /** The kinds of grocery, in the order of a walk through the shop. */
  kinds: Pick<AisleGroup, "id" | "name">[];
  /** Its ingredient is in the Vorrat, usually at home. */
  staple: boolean;
}) {
  const { line } = view;
  const here = noteId(note);
  const where = (
    <>
      <Where week={week} note={here} />
      <input type="hidden" name="key" value={line.key} />
    </>
  );
  const exact = exactText(view);
  const typed = line.contributions.flatMap((entry) =>
    entry.source.type === "manual" ? [{ id: entry.source.entryId, text: entry.originalText }] : [],
  );
  const needed = line.trip === "later" ? neededText(view) : "";
  const planned = line.purchase ? formatPurchase(line.purchase) : "ohne Menge";
  // A line only written by hand has no plan behind it: its amount is what was written.
  const written = typed.length > 0 && typed.length === line.contributions.length;
  const origin = written ? "Geschrieben" : "Plan";

  return (
    <ActionRow
      line={action}
      variant="note"
      // Still at home, a line is not bought this week: the bin says so, instead of removing.
      // What the drugstore's note holds is written by hand, and its bin removes it.
      atHome={drugstore ? undefined : { action: markAtHome, fields: where }}
      edit={{
        planned: line.purchase,
        edited: view.edited,
        written,
        note: view.note ?? "",
        // Typed, and unknown to the catalog. The drugstore's sections are not kinds of grocery.
        kind:
          !drugstore && line.ingredientId === null && typed.length > 0
            ? { entry: typed[0].id, current: line.aisleGroupId, kinds }
            : null,
        // What the catalog knows can be in the Vorrat; the drugstore's things are not food.
        pantry:
          !drugstore && line.ingredientId !== null
            ? { ingredient: line.ingredientId, staple }
            : null,
      }}
      removable={drugstore || written}
      className="print:py-0.5"
    >
      <details>
        <summary className="tick-text flex min-h-11 items-center py-1 print:min-h-0 print:py-0">
          <span>
            {view.text}
            {shop && <span className="text-sm text-muted print:text-black"> · {shop}</span>}
            {view.edited && (
              <span className="text-sm text-muted print:hidden">
                {" "}
                ({origin}: {planned})
              </span>
            )}
          </span>
        </summary>
        <div className="mt-1 mb-2 rounded-lg bg-accent-soft/50 p-3 text-sm print:hidden">
          {(line.contributions.length > 0 || needed !== "" || exact !== "") && (
            <section aria-label="Wofür" className="space-y-1">
              {/* The day is said here, not on the line: on every line it was too much. */}
              {needed !== "" && <p className="font-semibold">Gebraucht {needed}</p>}
              <ul>
                {line.contributions.map((entry, at) => (
                  <li key={at}>
                    {sourceText(entry)}
                    {entry.origin && noteId(entry.origin) !== here && (
                      <span className="text-muted"> · verschoben von {noteName(entry.origin)}</span>
                    )}
                  </li>
                ))}
              </ul>
              {exact !== "" && <p className="text-muted">Genau: {exact}</p>}
            </section>
          )}
        </div>
      </details>
    </ActionRow>
  );
}
