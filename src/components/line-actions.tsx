"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { editLine, markStaple } from "@/app/(app)/einkauf/actions";
import { ActionSheet, lessMotion, useCloseSheet } from "./action-sheet";
import { addDays, type IsoDate } from "@/domain/dates";
import { parseQuantity, quantityText } from "@/domain/quantity";
import {
  formatAmount,
  formatBeside,
  formatNumber,
  formatPurchase,
} from "@/domain/shopping-list/format";
import {
  isBought,
  leavesNote,
  moveDays,
  moveStartDay,
  nextMoveDay,
  notesNearby,
  type Decision,
  type PlannedLine,
} from "@/domain/shopping-list/decisions";
import { windowProblems, type LineWindow } from "@/domain/shopping-list/change-day";
import type { ShopChoice } from "@/domain/shopping-list/shop-choice";
import { noteId, readNoteId, type ShoppingTrip } from "@/domain/shopping-list/trips";
import { convert, type Amount, type Unit } from "@/domain/units";
import { dayName, PLACE_LOOK, problemText, whenNeeded } from "@/lib/list-text";
import { useOnline } from "./connection";
import { MoveIcon, PenIcon, TickIcon, TrashIcon, UndoIcon } from "./icons";
import { SubmitButton } from "./submit-button";
import { PictogramIcon } from "./pictogram";
import { ShopLogo } from "./shop-logo";
import { usePlace } from "./ticked-last";
import {
  buyAll,
  CompleteNote,
  decide,
  deviceId,
  TickButton,
  useDecisions,
  type NotePage,
  type PageLine,
} from "./ticks";
import { UndoBar, type Toast } from "./undo-bar";

/**
 * What can happen to a line in the shop besides a tick, with one hand on the trolley: the
 * bin removes it ("nicht kaufen"), the pen says what was bought instead (three of six, or
 * Geramont for Bavaria Blu), the arrow buys it on another day or in another shop. A swipe
 * to the right buys it, one to the left removes it. Holding a row opened the same as a menu
 * until 29 November 2026: the three buttons beside it do that job. Every one of them is decided on the device first, like a tick, so it works without
 * a connection and two people shopping at once never undo each other (`decide`); each can
 * be taken back for a few seconds from the bar at the foot. On a note that is planned and
 * looked over at home, the bin says the line is still at home, for this week only ("haben
 * wir noch", a form like any other), and nothing else is taken off a note there but a line
 * someone wrote by hand. The pen there changes how much is to be bought and the note beside
 * it, and puts what is always at home in the Vorrat: what was bought is said in the shop.
 */

/** The line as the plan has it, for the history of where it is bought. */
export type About = { planned: PlannedLine; item: string; shop: string | null };

/** A line as the actions need it. */
export interface ActionLine extends PageLine {
  /** The name: "Eier". */
  label: string;
  /** The line as it reads on the note: "10x Eier". */
  text: string;
  /** The amount the plan buys, in its unit. Null for a line without one. */
  purchase: Amount | null;
  /** The units an amount bought can be given in, the line's own first. */
  units: Unit[];
  about: About;
  /** Ids of the shops to offer for it (`suggestShops`), and of those behind "Alle". */
  suggested: string[];
  others: string[];
  /** False on the drugstore's note: its lines are not bought on another note. */
  movable: boolean;
  /**
   * Where "Nicht bekommen" sends it: the note of the next errand that can buy it
   * (`noteAfter`), worked out with the page so that it goes without a connection too. Null
   * where it stays on this note, not bought.
   */
  next: string | null;
  /**
   * Where a move to a day too late for its first meal offers it instead: the last note still
   * to shop that is in time and sells it (`lastNoteInTime`). Null where none is.
   */
  earlier: string | null;
  /** When its meals need it and how long it keeps: what a move warns of. Null: any day. */
  window: LineWindow | null;
  /** Said after the name, small: the shop it was named for ("Bäcker"). */
  hint?: string | null;
}

/** What the pen on a note changes about a line: how much of it to buy, and its note. */
interface LineEdit {
  /** What the plan works out, or what was written by hand: what "Wie geplant" goes back to. */
  planned: Amount | null;
  /** The household wrote an amount of its own over it. */
  edited: boolean;
  /** Only written by hand, with no plan behind it: "Geschrieben", "Wie geschrieben". */
  written: boolean;
  note: string;
  /** A typed line the catalog does not know: its entry, the kind it is under, the kinds. */
  kind: { entry: string; current: string; kinds: { id: string; name: string }[] } | null;
  /** A line of the catalog on a food note: its ingredient, and whether it is in the Vorrat. */
  pantry: { ingredient: string; staple: boolean } | null;
}

type Sheet =
  | { kind: "edit"; line: ActionLine }
  | {
      kind: "note";
      line: ActionLine;
      edit: LineEdit;
      /** A line written by hand on a food note, whose bin says "haben wir noch": "Entfernen". */
      removable: boolean;
    }
  | {
      kind: "move";
      line: ActionLine;
      rest?: { bought: Amount; rest: Amount; name: string | null };
    };

interface Host {
  page: NotePage;
  note: ShoppingTrip;
  today: IsoDate;
  choices: ShopChoice[];
  /** The notes still to shop: where a line moved without a day could join one. */
  errands: readonly ShoppingTrip[];
  open(sheet: Sheet): void;
  /** Decides, and offers to take it back: to `before`, what the line showed until now. */
  act(
    line: Pick<ActionLine, "key" | "about">,
    decision: Decision,
    before: Decision,
    text: string | null,
  ): void;
  /** Says what was just done at the foot, with "Widerrufen" doing `undo`. */
  say(text: string, undo: () => void): void;
}

const HostContext = createContext<Host | null>(null);

function useHost(): Host {
  const host = useContext(HostContext);
  if (!host) throw new Error("A line's actions need LineActions around them.");
  return host;
}

/** How far a finger moves before it is a swipe or a scroll, not a tap. */
const SLOP = 10;

/** "Mo 19.", or "Heute", "Morgen", "Übermorgen" for the days around today. */
function dayWord(date: IsoDate, today: IsoDate): string {
  if (date === today) return "Heute";
  if (date === addDays(today, 1)) return "Morgen";
  if (date === addDays(today, 2)) return "Übermorgen";
  return dayName(date);
}

/** The amount of a decision as a line says it: "3 von 6", "Geramont statt Bavaria Blu". */
function outcomeText(line: Pick<ActionLine, "label" | "purchase">, decision: Decision) {
  if (decision.kind !== "bought" && decision.kind !== "partial") return "";
  const parts: string[] = [];
  if (decision.name) parts.push(`${decision.name} statt ${line.label}`);
  const amount = decision.amount;
  if (amount && line.purchase && amount.unit === line.purchase.unit) {
    if (amount.quantity !== line.purchase.quantity) {
      parts.push(formatBeside(amount.quantity, " von ", line.purchase));
    }
  } else if (amount) {
    parts.push(`${formatAmount(amount)} gekauft`);
  }
  if (decision.kind === "partial") {
    parts.push(
      decision.remainder.kind === "discarded"
        ? "Rest nicht gekauft"
        : restTo(decision.remainder.to),
    );
  }
  return parts.join(" · ");
}

/** Where the rest of a line went: "Rest → Di 20.", or only that it went. */
function restTo(to: string): string {
  const trip = readNoteId(to);
  return trip ? `Rest → ${dayName(trip.date)}` : "Rest verschoben";
}

/** What the planned amount less the bought one leaves, where both are in units that convert. */
function restAfter(planned: Amount | null, bought: Amount): Amount | null {
  if (!planned) return null;
  const inPlanned = convert(bought.quantity, bought.unit, planned.unit);
  if (inPlanned === null || inPlanned >= planned.quantity) return null;
  return { quantity: Math.round((planned.quantity - inPlanned) * 1000) / 1000, unit: planned.unit };
}

/**
 * The actions of the lines of one note: their two sheets and the bar to take
 * a decision back. One of each for the whole note, opened for the line they are about.
 */
export function LineActions({
  page,
  note,
  today,
  choices,
  errands,
  children,
}: {
  page: NotePage;
  note: ShoppingTrip;
  today: IsoDate;
  choices: ShopChoice[];
  errands: readonly ShoppingTrip[];
  children: ReactNode;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const act = useCallback<Host["act"]>(
    (line, decision, before, text) => {
      void decide(page, line.key, decision, line.about).then(({ refused }) => {
        if (!refused) return;
        setToast({
          id: Date.now(),
          text: `${line.about.planned.name}: nicht gespeichert, bitte noch einmal`,
          undo: null,
        });
      });
      if (text === null) return;
      setToast({
        id: Date.now(),
        text,
        undo: () => void decide(page, line.key, before, line.about),
      });
    },
    [page],
  );

  const closeSheet = useCallback(() => setSheet(null), []);
  const doneToast = useCallback(() => setToast(null), []);

  const host = useMemo<Host>(
    () => ({
      page,
      note,
      today,
      choices,
      errands,
      open: setSheet,
      act,
      say: (text, undo) => setToast({ id: Date.now(), text, undo }),
    }),
    [page, note, today, choices, errands, act],
  );

  return (
    <HostContext.Provider value={host}>
      {children}
      {sheet && (
        <LineSheet
          key={`${sheet.kind}-${sheet.line.key}-${sheet.kind === "move" && sheet.rest ? "rest" : ""}`}
          sheet={sheet}
          onClose={closeSheet}
        />
      )}
      <UndoBar toast={toast} onDone={doneToast} />
    </HostContext.Provider>
  );
}

/**
 * The same actions once more, inside a view over the whole screen: a modal dialog makes
 * everything outside it inert, so the sheets and the bar of the note would not answer there.
 */
export function LineActionsHere({ children }: { children: ReactNode }) {
  const { page, note, today, choices, errands } = useHost();
  return (
    <LineActions page={page} note={note} today={today} choices={choices} errands={errands}>
      {children}
    </LineActions>
  );
}

/** "1 Eintrag", "3 Einträge". */
function entries(count: number): string {
  return count === 1 ? "1 Eintrag" : `${count} Einträge`;
}

/**
 * "Einkauf erledigt": asks what became of the lines still open. "Alles gekauft" buys them
 * all; "Nicht bekommen" sends each to the next errand that can buy it (`next`), with the
 * arrow's decision, and puts the others aside on this note, as the bin does. Either way the
 * bar at the foot opens exactly those lines again: it ticked a whole note with no way back
 * (audit, 24 November 2026). It asks since the review of 29 November 2026: what the shop did
 * not have counted as bought unless each line was put aside first, and what was put aside
 * waited on a note that was done, each line to be moved by hand.
 */
export function CompleteLines({
  lines,
  className,
}: {
  lines: readonly ActionLine[];
  className: string;
}) {
  const host = useHost();
  const [open, setOpen] = useState<ActionLine[] | null>(null);
  // What was chosen is done once the sheet has gone: done at once, the last line bought
  // took the button and its sheet away before the sheet's way down.
  const chosen = useRef<(() => void) | null>(null);
  const back = (asked: readonly ActionLine[]) => () => {
    for (const line of asked) void decide(host.page, line.key, { kind: "open" });
  };
  const all = (asked: ActionLine[]) => {
    buyAll(host.page, asked);
    host.say(`${entries(asked.length)} als gekauft`, back(asked));
  };
  const notGot = (asked: ActionLine[]) => {
    for (const line of asked) {
      host.act(
        line,
        line.next ? { kind: "moved", to: line.next, shopId: null } : { kind: "removed" },
        { kind: "open" },
        null,
      );
    }
    const moved = asked.filter((line) => line.next).length;
    const kept = asked.length - moved;
    host.say(
      [
        moved > 0 ? `${entries(moved)} zum nächsten Einkauf` : "",
        kept > 0 ? `${moved > 0 ? kept : entries(kept)} nicht gekauft` : "",
      ]
        .filter(Boolean)
        .join(", "),
      back(asked),
    );
  };
  return (
    <>
      <CompleteNote page={host.page} lines={lines} className={className} onAsk={setOpen} />
      {open && (
        <ActionSheet
          title={`${open.length === 1 ? "1 Eintrag ist" : `${open.length} Einträge sind`} noch offen`}
          onClose={() => {
            setOpen(null);
            chosen.current?.();
            chosen.current = null;
          }}
        >
          <OpenLinesRows
            lines={open}
            onAll={() => (chosen.current = () => all(open))}
            onNotGot={() => (chosen.current = () => notGot(open))}
          />
        </ActionSheet>
      )}
    </>
  );
}

/** What "Einkauf erledigt" asks: the open lines by name, and what became of them. */
function OpenLinesRows({
  lines,
  onAll,
  onNotGot,
}: {
  lines: readonly ActionLine[];
  onAll: () => void;
  onNotGot: () => void;
}) {
  const close = useCloseSheet();
  const names = lines
    .slice(0, 6)
    .map((line) => line.label)
    .join(", ");
  return (
    <div className="pen-rows">
      <p className="px-3 pb-2 text-muted">
        {names}
        {lines.length > 6 && ` und ${lines.length - 6} weitere`}
      </p>
      <button
        type="button"
        className="pen-row"
        onClick={() => {
          onAll();
          close();
        }}
      >
        <TickIcon />
        Alles gekauft
      </button>
      <button
        type="button"
        className="pen-row"
        onClick={() => {
          onNotGot();
          close();
        }}
      >
        <MoveIcon />
        Nicht bekommen
      </button>
    </div>
  );
}

/** The decision a line shows on this device, and what to do about it. */
function useLine(line: ActionLine) {
  const host = useHost();
  const [decision] = useDecisions(host.page, [line]);
  const bought = isBought(decision);
  const toggle = () =>
    host.act(line, bought ? { kind: "open" } : { kind: "bought" }, decision, null);
  // A swipe says so, to take it back; the box is a tick, quiet (audit, 24
  // November 2026).
  const buy = () => host.act(line, { kind: "bought" }, decision, `${line.label} gekauft`);
  const remove = () => host.act(line, { kind: "removed" }, decision, `${line.label} entfernt`);
  return { host, decision, bought, toggle, buy, remove };
}

/**
 * Follows a finger on a row: a swipe to the right buys, one to the left removes (on a note:
 * says it is at home). The row moves with the finger the
 * whole way; let go, it goes where the finger was heading, judged by how fast it was moving,
 * not only where it is.
 */
function useRowGesture(
  row: React.RefObject<HTMLElement | null>,
  face: React.RefObject<HTMLElement | null>,
  /** `left` returns false when nothing happened: the row then comes back. */
  handlers: { right: () => void; left: () => boolean | void },
) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const element = row.current;
    const moving = face.current;
    if (!element || !moving) return;
    let start: { x: number; y: number; id: number } | null = null;
    let mode: "idle" | "pending" | "swipe" = "idle";
    let offset = 0;
    let history: { x: number; t: number }[] = [];
    let swallowClick = false;

    const place = (x: number, animate: boolean) => {
      offset = x;
      moving.style.transition =
        animate && !lessMotion() ? "transform 200ms var(--ease-out)" : "none";
      moving.style.transform = x === 0 ? "" : `translateX(${x}px)`;
      element.dataset.swipe = x > 0 ? "right" : x < 0 ? "left" : "";
    };
    // Past a third of the row it follows less, as a thing pulled beyond where it gives.
    const resist = (dx: number, width: number) => {
      const free = width * 0.45;
      if (Math.abs(dx) <= free) return dx;
      const over = Math.abs(dx) - free;
      return Math.sign(dx) * (free + (over * width * 0.25) / (width * 0.25 + over));
    };
    const ignored = (target: EventTarget | null) =>
      target instanceof Element &&
      target.closest("input, select, textarea, a, details[open] > :not(summary), [data-no-swipe]");

    const down = (event: PointerEvent) => {
      if (event.button !== 0 || ignored(event.target)) return;
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      mode = "pending";
      history = [{ x: event.clientX, t: event.timeStamp }];
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (mode === "pending") {
        if (Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(dy) * 1.2) {
          mode = "swipe";
          element.setPointerCapture(event.pointerId);
        } else if (Math.abs(dy) > SLOP) {
          mode = "idle";
          start = null;
          return;
        }
      }
      if (mode !== "swipe") return;
      // From where the swipe began, not from where the finger landed: no jump at the start.
      const from = Math.sign(dx) * SLOP;
      place(resist(dx - from, element.offsetWidth), false);
      history = [...history, { x: event.clientX, t: event.timeStamp }].slice(-6);
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const wasSwipe = mode === "swipe";
      mode = "idle";
      start = null;
      if (!wasSwipe) return;
      swallowClick = true;
      const first = history[0];
      const last = history[history.length - 1];
      const velocity = last.t > first.t ? ((last.x - first.x) / (last.t - first.t)) * 1000 : 0;
      // Where the row would come to rest, thrown at that speed (Apple's projection).
      const rate = 0.99;
      const projected = offset + ((velocity / 1000) * rate) / (1 - rate);
      const width = element.offsetWidth;
      const goes = Math.abs(projected) > width * 0.35 && Math.sign(projected) === Math.sign(offset);
      if (goes && offset > 0) {
        place(0, true);
        latest.current.right();
      } else if (goes && offset < 0) {
        place(-width, true);
        window.setTimeout(
          () => {
            if (latest.current.left() === false) place(0, true);
          },
          lessMotion() ? 0 : 180,
        );
      } else {
        place(0, true);
      }
    };
    const cancel = () => {
      if (mode === "swipe") place(0, true);
      mode = "idle";
      start = null;
    };
    const click = (event: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", cancel);
    element.addEventListener("click", click, true);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", cancel);
      element.removeEventListener("click", click, true);
    };
  }, [row, face]);
}

/**
 * One line with its actions. In the view for the shop the whole row is the button that buys
 * it; on the note the box does, and the text opens what the line is for (`children`).
 */
export function ActionRow({
  line,
  variant,
  atHome,
  edit,
  removable = true,
  className = "",
  children,
}: {
  line: ActionLine;
  variant: "store" | "note";
  /**
   * On a food note: the form that says the line is still at home this week, with the fields
   * that name it. Its bin does that instead of removing, and so does a swipe to the left.
   */
  atHome?: { action: (form: FormData) => void | Promise<void>; fields: ReactNode };
  /**
   * On a note: what its pen changes, the amount and the note. There, planned and looked over
   * at home, the pen said what was bought and ticked the line (November 2026).
   */
  edit?: LineEdit;
  /** Whether the line can be removed. On a note only one written by hand needs to be. */
  removable?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const { host, decision, bought, toggle, buy, remove } = useLine(line);
  const row = useRef<HTMLLIElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const homeForm = useRef<HTMLFormElement>(null);
  const home = variant === "note" && atHome !== undefined;
  const change = edit
    ? () => host.open({ kind: "note", line, edit, removable: home && removable })
    : null;
  // Sent like a tap on the bin. Without a connection the form is stopped before it goes
  // (the bar at the foot says so), and the row comes back.
  const toHome = () => {
    homeForm.current?.requestSubmit();
    return navigator.onLine;
  };
  useRowGesture(row, face, {
    right: () => {
      if (!bought) buy();
    },
    left: home ? toHome : remove,
  });

  // Under "Gekauft" a line goes a moment after it was ticked; opened, it stays until closed.
  const place = usePlace(line.key);
  const hold = place?.hold;
  useEffect(() => {
    const element = row.current;
    if (!element || !hold) return;
    const toggled = () => hold(line.key, element.querySelector("details[open]") !== null);
    element.addEventListener("toggle", toggled, true);
    return () => {
      element.removeEventListener("toggle", toggled, true);
      hold(line.key, false);
    };
  }, [hold, line.key]);

  // A line removed folds away (`data-gone`): gone at once, the lines below it jumped up. A
  // line ticked folds out of its place the same way, and unfolds under "Gekauft".
  const gone = decision.kind === "removed" || place?.folding;
  if (decision.kind === "moved" && leavesNote(decision, host.page.note)) {
    const to = readNoteId(decision.to);
    return (
      <li className={`moved-line ${className}`}>
        <span className="min-w-0 flex-1 truncate">{line.label}</span>
        <span className="shrink-0 tabular-nums">→ {to ? dayName(to.date) : ""}</span>
      </li>
    );
  }
  // Another shop on this note: the line stays and says where, until the page has it there.
  const shopNow =
    decision.kind === "moved"
      ? host.choices.find((choice) => choice.shopId && choice.shopId === decision.shopId)
      : undefined;
  const outcome = shopNow ? `bei ${shopNow.name}` : outcomeText(line, decision);
  const actions = (
    <span className="row-actions print:hidden" data-no-swipe>
      {line.movable && (
        <button
          type="button"
          className="icon-button"
          aria-label={`${line.label} verschieben`}
          title="Verschieben"
          onClick={() => host.open({ kind: "move", line })}
        >
          <MoveIcon />
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label={`${line.label}: Menge oder ${change ? "Notiz" : "Produkt"} ändern`}
        title="Ändern"
        onClick={change ?? (() => host.open({ kind: "edit", line }))}
      >
        <PenIcon />
      </button>
      {home ? (
        <form
          ref={homeForm}
          action={atHome.action}
          className="contents"
          // The line leaves the note: the bar says so, and puts it back. Without it, getting
          // it back took the page of all notes and "Doch kaufen" (audit, 24 November 2026).
          onSubmit={(event) => {
            const back = new FormData(event.currentTarget);
            back.set("atHome", "0");
            host.say(`${line.label} gestrichen`, () => void atHome.action(back));
          }}
        >
          {atHome.fields}
          <input type="hidden" name="atHome" value="1" />
          <SubmitButton
            className="icon-button"
            label={`${line.label}: haben wir noch, nur diese Woche`}
            title="Haben wir noch, nur diese Woche"
          >
            <TrashIcon />
          </SubmitButton>
        </form>
      ) : (
        <button
          type="button"
          className="icon-button"
          aria-label={`${line.label} entfernen`}
          title="Entfernen"
          onClick={remove}
        >
          <TrashIcon />
        </button>
      )}
    </span>
  );

  return (
    <li
      ref={row}
      className={`swipe-row ${variant === "note" ? "tick-line" : ""} ${className}`}
      data-line={line.key}
      data-at-home={home || undefined}
      data-gone={gone || undefined}
      data-arrived={place?.arrived || undefined}
    >
      <span className="swipe-under" aria-hidden>
        <span className="swipe-buy">
          <TickIcon />
          Gekauft
        </span>
        <span className="swipe-remove">
          {home ? "Haben wir noch" : "Entfernen"}
          <TrashIcon />
        </span>
      </span>
      <div ref={face} className="swipe-face">
        {variant === "store" ? (
          <button
            type="button"
            className="store-row min-w-0 flex-1 border-0"
            aria-pressed={bought}
            data-on={bought}
            onClick={toggle}
          >
            <span className="tickbox tickbox-large" data-on={bought} aria-hidden>
              <TickIcon />
            </span>
            <span className="min-w-0">
              <span className="store-text block">
                {line.text}
                {line.hint && <span className="text-muted"> · {line.hint}</span>}
              </span>
              {outcome && <span className="block text-sm text-muted">{outcome}</span>}
            </span>
          </button>
        ) : (
          <>
            <TickButton
              page={host.page}
              line={line}
              label={line.text}
              about={line.about}
              className="print:hidden"
            />
            <span
              aria-hidden
              className="mt-1 hidden size-3 shrink-0 border border-black print:block"
            />
            <div className="min-w-0 flex-1">
              {children}
              {outcome && <p className="-mt-1 mb-1 text-sm text-muted print:hidden">{outcome}</p>}
            </div>
          </>
        )}
        {actions}
      </div>
    </li>
  );
}

/**
 * Something that was on this note and is bought on another one now, quietly: "Eier → Di".
 * A tap on it brings it back.
 */
export function MovedAwayRow({
  line,
  to,
}: {
  line: { key: string; label: string; about: About };
  to: ShoppingTrip;
}) {
  const host = useHost();
  const page: PageLine = {
    key: line.key,
    checked: false,
    decision: { kind: "moved", to: noteId(to), shopId: null },
  };
  const [decision] = useDecisions(host.page, [page]);
  const back = decision.kind !== "moved";
  return (
    <li className="moved-line">
      <span className="min-w-0 flex-1 truncate">{line.label}</span>
      {back ? (
        <span className="shrink-0">wird zurückgeholt</span>
      ) : (
        <>
          <span className="shrink-0 tabular-nums">→ {dayName(to.date)}</span>
          <button
            type="button"
            className="icon-button print:hidden"
            aria-label={`${line.label} zurückholen`}
            title="Zurückholen"
            onClick={() =>
              host.act(
                line,
                { kind: "open" },
                page.decision as Decision,
                `${line.label} zurückgeholt`,
              )
            }
          >
            <UndoIcon />
          </button>
        </>
      )}
    </li>
  );
}

/**
 * Something not bought on purpose: removed, or the rest of a line bought in part. "Wieder
 * aufnehmen" puts it back on the note, to buy.
 */
export function NotBoughtRow({
  line,
  amount,
  reason,
}: {
  line: ActionLine;
  /** How much of it was not bought: "3 Stück". */
  amount: string | null;
  reason: string | null;
}) {
  const host = useHost();
  const [decision] = useDecisions(host.page, [line]);
  const page = line.decision ?? { kind: "removed" };
  // Taken back on this device: it stands on the note again.
  if (decision.kind !== page.kind) return null;
  return (
    <li className="flex min-h-11 items-center gap-3 border-b border-rule">
      <span className="min-w-0 flex-1">
        {line.label}
        {amount && <span className="text-muted tabular-nums"> · {amount}</span>}
        {reason && <span className="block text-sm text-muted">{reason}</span>}
      </span>
      <button
        type="button"
        className="link min-h-11 shrink-0 text-sm print:hidden"
        onClick={() =>
          host.act(line, { kind: "open" }, decision, `${line.label} wieder auf dem Zettel`)
        }
      >
        Wieder aufnehmen
      </button>
    </li>
  );
}

/** The step a stepper takes for an amount: one piece, 50 g, half a litre. */
function stepOf(unit: Unit, quantity: number): number {
  if (unit === "g" || unit === "ml") return quantity >= 200 ? 50 : 10;
  if (unit === "kg" || unit === "l") return 0.5;
  return 1;
}

/** The sheet a line opens: what was bought instead, where it is bought, or how much of it. */
function LineSheet({ sheet, onClose }: { sheet: Sheet; onClose: () => void }) {
  const title =
    sheet.kind !== "move"
      ? sheet.line.label
      : sheet.rest
        ? `Rest: ${formatAmount(sheet.rest.rest)} ${sheet.line.label}`
        : `${sheet.line.label} verschieben`;

  return (
    <ActionSheet title={title} onClose={onClose}>
      <SheetForm sheet={sheet} />
    </ActionSheet>
  );
}

function SheetForm({ sheet }: { sheet: Sheet }) {
  const close = useCloseSheet();
  return sheet.kind === "edit" ? (
    <EditForm line={sheet.line} onDone={close} />
  ) : sheet.kind === "note" ? (
    <NoteForm line={sheet.line} edit={sheet.edit} removable={sheet.removable} onDone={close} />
  ) : (
    <MoveForm line={sheet.line} rest={sheet.rest} onDone={close} />
  );
}

/**
 * What was bought: how much of what the plan says ("3 von 6"), and what instead (Geramont
 * for Bavaria Blu). Less than planned asks what becomes of the rest.
 */
function EditForm({ line, onDone }: { line: ActionLine; onDone: () => void }) {
  const { host, decision } = useLine(line);
  const already = decision.kind === "bought" || decision.kind === "partial" ? decision : null;
  const [unit, setUnit] = useState<Unit>(already?.amount?.unit ?? line.purchase?.unit ?? "Stück");
  // The amount as typed, read where it is used: read at every key, "1," was 1 and "1,5"
  // became 15 kg (audit, 24 November 2026).
  const [text, setText] = useState(
    quantityText(already?.amount?.quantity ?? line.purchase?.quantity ?? null),
  );
  const read = parseQuantity(text);
  const quantity = read !== null && read !== undefined && read > 0 ? read : null;
  const [name, setName] = useState(already?.name ?? "");
  const step = stepOf(unit, line.purchase?.quantity ?? 1);
  const bought: Amount | null = quantity !== null && quantity > 0 ? { quantity, unit } : null;
  const rest = bought ? restAfter(line.purchase, bought) : null;
  const product = name.trim() === "" || name.trim() === line.label ? null : name.trim();
  const sameAmount =
    !bought ||
    (line.purchase &&
      bought.unit === line.purchase.unit &&
      bought.quantity === line.purchase.quantity);
  const what = product ?? line.label;

  const take = () => {
    host.act(
      line,
      { kind: "bought", amount: sameAmount ? null : bought, name: product },
      decision,
      product ? `${product} statt ${line.label} gekauft` : `${what} gekauft`,
    );
    onDone();
  };
  const discard = () => {
    if (!bought) return;
    host.act(
      line,
      { kind: "partial", amount: bought, name: product, remainder: { kind: "discarded" } },
      decision,
      `${formatAmount(bought)} ${what} gekauft, Rest nicht`,
    );
    onDone();
  };

  return (
    <div className="space-y-5 px-4 pt-2 pb-4">
      {line.purchase && (
        <div>
          <span className="font-semibold">Gekauft</span>
          <span className="mt-2 flex items-center gap-2">
            <span className="stepper">
              <button
                type="button"
                aria-label="Weniger"
                disabled={quantity === null || quantity <= step}
                onClick={() => setText(quantityText(Math.max(step, (quantity ?? step) - step)))}
              >
                −
              </button>
              <span className="stepper-value min-w-[5.5rem] justify-center text-lg">
                <input
                  aria-label={`Menge von ${line.label}`}
                  inputMode="decimal"
                  className="w-12 bg-transparent text-center"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                {unit === line.purchase.unit && (
                  <span className="text-muted whitespace-nowrap">
                    von {formatNumber(line.purchase.quantity)}
                  </span>
                )}
              </span>
              <button
                type="button"
                aria-label="Mehr"
                onClick={() => setText(quantityText((quantity ?? 0) + step))}
              >
                +
              </button>
            </span>
            <select
              aria-label="Einheit"
              className="field w-24"
              value={unit}
              onChange={(event) => setUnit(event.target.value as Unit)}
            >
              {line.units.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </select>
          </span>
        </div>
      )}
      <label className="block">
        <span className="font-semibold">Anderes Produkt</span>
        <input
          className="field mt-1"
          maxLength={80}
          autoComplete="off"
          placeholder={`statt ${line.label}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {rest ? (
        <div className="space-y-2">
          <p className="text-muted">
            Es fehlen noch {formatAmount(rest)} {line.label}.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn"
              onClick={() =>
                host.open({
                  kind: "move",
                  line,
                  rest: { bought: bought as Amount, rest, name: product },
                })
              }
            >
              Rest verschieben
            </button>
            <button type="button" className="btn" onClick={discard}>
              Rest verwerfen
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary w-full" onClick={take}>
          Gekauft
        </button>
      )}
    </div>
  );
}

/**
 * On a note, planned and looked over at home: how much of a line to buy and the note beside
 * it ("Angebot 1,29"), saved in one go, and for a typed line the catalog does not know, its
 * kind of grocery; a line written by hand can be removed there. What was bought is said in
 * the shop. Like every form but a tick, it needs
 * a connection.
 */
function NoteForm({
  line,
  edit,
  removable,
  onDone,
}: {
  line: ActionLine;
  edit: LineEdit;
  removable: boolean;
  onDone: () => void;
}) {
  const { page } = useHost();
  const { remove } = useLine(line);
  const online = useOnline();
  // The amount the line shows now, changed or planned.
  const shown = {
    text: quantityText(line.purchase?.quantity ?? null),
    unit: line.purchase?.unit ?? "Stück",
  };
  const [text, setText] = useState(shown.text);
  const [unit, setUnit] = useState<Unit>(shown.unit);
  const [kind, setKind] = useState(edit.kind?.current);
  // Null while empty, undefined while it cannot be read.
  const quantity = parseQuantity(text);
  const step = stepOf(unit, line.purchase?.quantity ?? 1);
  const planned = edit.planned;
  // Left alone, the amount is not sent: a note written alone would have made the plan's
  // amount a change of its own. Set to the plan's, it is the plan again, not "(Plan: 10x)".
  const kept = text === shown.text && unit === shown.unit;
  const asPlanned = planned
    ? quantityText(quantity ?? null) === quantityText(planned.quantity) && unit === planned.unit
    : quantity === null;
  const origin = edit.written ? "geschrieben" : "geplant";
  const save = useRef<HTMLButtonElement>(null);
  const pantry = edit.pantry;
  // The choice is set here: a button sending the form to a function of the page does not
  // add its own name and value, and the server could not read which one was pressed.
  const toPantry = (staple: boolean) => async (form: FormData) => {
    form.set("staple", staple ? "1" : "0");
    try {
      await markStaple(form);
    } finally {
      onDone();
    }
  };

  return (
    <form
      className="space-y-5 px-4 pt-2 pb-4"
      // Return in a field saves. Left to the browser, it pressed the form's first button,
      // "Wie geplant", and a changed amount quietly went back to the plan's (audit, 24
      // November 2026).
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        event.currentTarget.requestSubmit(save.current);
      }}
      action={async (form) => {
        // A note left as it was is not sent: another phone may have written one since the
        // sheet opened, and the field it showed empty erased it (audit, 24 November 2026).
        if (form.get("text") === edit.note) form.delete("text");
        // The sheet goes once the server has it, and the line under it says the new amount.
        try {
          await editLine(form);
        } finally {
          onDone();
        }
      }}
    >
      <input type="hidden" name="week" value={page.week} />
      <input type="hidden" name="note" value={page.note} />
      <input type="hidden" name="back" value="note" />
      <input type="hidden" name="key" value={line.key} />
      {kept ? null : asPlanned ? (
        <input type="hidden" name="reset" value="1" />
      ) : (
        <>
          <input type="hidden" name="quantity" value={text} />
          <input type="hidden" name="unit" value={unit} />
        </>
      )}
      <fieldset>
        <legend className="font-semibold">Menge</legend>
        <span className="mt-2 flex items-center gap-2">
          <span className="stepper">
            <button
              type="button"
              aria-label="Weniger"
              disabled={!quantity || quantity <= step}
              onClick={() => setText(quantityText(Math.max(step, (quantity ?? step) - step)))}
            >
              −
            </button>
            <span className="stepper-value min-w-[5.5rem] justify-center text-lg">
              <input
                aria-label={`Menge von ${line.label}`}
                inputMode="decimal"
                autoComplete="off"
                maxLength={8}
                className="min-h-11 w-16 bg-transparent text-center"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </span>
            <button
              type="button"
              aria-label="Mehr"
              onClick={() => setText(quantityText((quantity ?? 0) + step))}
            >
              +
            </button>
          </span>
          <select
            aria-label={`Einheit von ${line.label}`}
            className="field field-select w-28"
            value={unit}
            onChange={(event) => setUnit(event.target.value as Unit)}
          >
            {line.units.map((each) => (
              <option key={each} value={each}>
                {each}
              </option>
            ))}
          </select>
        </span>
        {edit.edited && (
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {edit.written ? "Geschrieben" : "Geplant"}:{" "}
            {planned ? formatPurchase(planned) : "ohne Menge"}
            <SubmitButton className="link min-h-11" name="reset" value="1">
              Wie {origin}
            </SubmitButton>
          </span>
        )}
      </fieldset>
      <label className="block">
        <span className="font-semibold">Notiz</span>
        {/* Not "note": that field names the shopping note the form belongs to. */}
        <input
          name="text"
          defaultValue={edit.note}
          maxLength={80}
          autoComplete="off"
          className="field mt-1"
          placeholder="z. B. Marke"
        />
      </label>
      {/* Typed, and unknown to the catalog: it stood under "Sonstiges" until the household
          said what it is. The same text written again goes there too. */}
      {edit.kind && (
        <label className="block">
          <span className="font-semibold">Gehört zu</span>
          <select
            className="field field-select mt-1"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            {edit.kind.kinds.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {/* Sent only when changed: saved as it was, an unsorted line would be put under
          "Sonstiges" for good. */}
      {edit.kind && kind !== edit.kind.current && (
        <>
          <input type="hidden" name="entry" value={edit.kind.entry} />
          <input type="hidden" name="kind" value={kind} />
        </>
      )}
      <SubmitButton ref={save} className="btn btn-primary w-full">
        Speichern
      </SubmitButton>
      {/* The lasting Vorrat, one deliberate step apart from the bin's "only this week": the
          shelf that said "Haben wir schon" read as this, and Gouda seemed learned for good
          (7 December 2026). It goes at once, as on the Vorrat page, not with "Speichern". */}
      {pantry && (
        <div className="border-t border-rule pt-3">
          <input type="hidden" name="ingredient" value={pantry.ingredient} />
          {pantry.staple ? (
            <div className="flex min-h-11 items-center gap-2">
              <span className="tickbox" data-on aria-hidden>
                <TickIcon />
              </span>
              <PantryText title="Im Vorrat" />
              <SubmitButton className="link min-h-11 shrink-0 text-sm" formAction={toPantry(false)}>
                Nicht mehr im Vorrat
              </SubmitButton>
            </div>
          ) : (
            <SubmitButton
              className="flex min-h-11 w-full items-center gap-2 text-left"
              formAction={toPantry(true)}
            >
              <span className="tickbox" data-on={false} aria-hidden>
                <TickIcon />
              </span>
              <PantryText title="Immer im Vorrat" />
            </SubmitButton>
          )}
        </div>
      )}
      {/* For a slip of the pen. It was in the menu a held row opened, which is gone since
          29 November 2026: the three signs beside a row do the rest. */}
      {removable && (
        <button
          type="button"
          className="btn btn-danger w-full"
          onClick={() => {
            remove();
            onDone();
          }}
        >
          Entfernen
        </button>
      )}
      {/* The bar that says so lies under the sheet. */}
      {!online && (
        <p className="text-sm text-warn">Offline: Das geht erst wieder mit Verbindung.</p>
      )}
    </form>
  );
}

/** What the Vorrat row of the pen says, and in small what it does. */
function PantryText({ title }: { title: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block font-semibold">{title}</span>
      <span className="block text-sm text-muted">jede Woche als vorhanden</span>
    </span>
  );
}

/**
 * The days offered as chips, in their order: today, tomorrow and the note's own day, made
 * up to three with the days after. The others are in "Datum wählen".
 */
function quickDays(days: readonly IsoDate[], noteDate: IsoDate, today: IsoDate): IsoDate[] {
  const quick = [...new Set([today, addDays(today, 1), noteDate])]
    .filter((each) => days.includes(each))
    .sort();
  for (const each of days) {
    if (quick.length >= 3) break;
    if (quick.length === 0 || each > quick[quick.length - 1]) quick.push(each);
  }
  return quick;
}

/**
 * Where it is bought instead: another day, another shop, or both, decided once. The days
 * from today, also before the note, up to a week after it; the shops that sell it, where it was bought before first, and
 * the others behind "Alle Geschäfte".
 */
function MoveForm({
  line,
  rest,
  onDone,
}: {
  line: ActionLine;
  rest?: { bought: Amount; rest: Amount; name: string | null };
  onDone: () => void;
}) {
  const { host, decision } = useLine(line);
  const { today, note, choices } = host;
  const here =
    choices.find((choice) => choice.id === line.about.shop) ??
    choices.find((choice) => choice.place === note.place);
  const days = moveDays(note.date, today);
  const start = moveStartDay(note.date, today);
  const [day, setDayOnly] = useState<IsoDate>(rest ? nextMoveDay(note.date, today) : start);
  const [shop, setShopOnly] = useState<string | undefined>(here?.id);
  const [all, setAll] = useState(false);
  // A day tapped is a day meant; one left as the form started may only not have been thought of.
  const [dayPicked, setDayPicked] = useState(false);
  const [asking, setAsking] = useState<"nearby" | "late" | null>(null);
  const setDay = (each: IsoDate) => {
    setDayOnly(each);
    setDayPicked(true);
    setAsking(null);
  };
  const setShop = (each: string) => {
    setShopOnly(each);
    setAsking(null);
  };
  // The answers of a question take the place of the button that asked it: focus goes there.
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) question.current?.querySelector("button")?.focus();
  }, [asking]);
  const picked = choices.find((choice) => choice.id === shop);
  const quick = quickDays(days, note.date, today);
  const later = days.filter((each) => !quick.includes(each));
  const offered = line.suggested.flatMap((id) => choices.find((choice) => choice.id === id) ?? []);
  const others = line.others.flatMap((id) => choices.find((choice) => choice.id === id) ?? []);
  const same = day === note.date && shop === here?.id;

  const target = picked && { date: day, place: picked.place };
  // Said, not stopped: the salad for Sunday may well be bought on Wednesday.
  const warning =
    target && noteId(target) !== noteId(note)
      ? windowProblems(line.window, target, "too-late")[0]
      : undefined;
  const wordsOn = (date: IsoDate, choice = picked) =>
    [
      date !== note.date ? `auf ${dayName(date)}` : null,
      choice && choice.id !== here?.id ? `bei ${choice.name}` : null,
    ].filter(Boolean);
  const words = wordsOn(day);
  // The place has a note on another day already: asked whether the line joins it, before a
  // second note for the same shop starts on a day nobody chose (December 2026).
  const nearby = target && !dayPicked ? notesNearby(target, note, host.errands, today) : [];
  // Too late for its first meal: asked first, with the last note still in time that sells it,
  // at the shop chosen where that note is of its place (decided 7 December 2026).
  const late = warning?.kind === "too-late" ? warning : undefined;
  const sooner = late && line.earlier ? readNoteId(line.earlier) : null;
  const soonerAt =
    sooner &&
    (picked?.place === sooner.place
      ? picked
      : choices.find((choice) => choice.place === sooner.place));
  // That note is where it is now: going there leaves it there.
  const stays = sooner && noteId(sooner) === noteId(note) && soonerAt?.id === here?.id;

  const go = (date: IsoDate, choice = picked) => {
    if (!choice) return;
    const to = noteId({ date, place: choice.place });
    const words = wordsOn(date, choice);
    if (rest) {
      host.act(
        line,
        {
          kind: "partial",
          amount: rest.bought,
          name: rest.name,
          remainder: {
            kind: "moved",
            to,
            shopId: choice.shopId,
            amount: rest.rest,
            entryId: deviceId(),
          },
        },
        decision,
        `Rest ${words.join(" ")}`,
      );
    } else {
      host.act(
        line,
        { kind: "moved", to, shopId: choice.shopId },
        decision,
        `${line.label} ${words.join(" ")}`,
      );
    }
    onDone();
  };

  const shopRow = (choice: ShopChoice) => (
    <label key={choice.id} className="choice-row">
      <input
        type="radio"
        name="shop"
        value={choice.id}
        checked={shop === choice.id}
        onChange={() => setShop(choice.id)}
        className="sr-only"
      />
      {choice.shopId || choice.logoUrl ? (
        <ShopLogo shop={{ name: choice.name, logoUrl: choice.logoUrl }} size={28} />
      ) : (
        <span className={`badge size-7 ${PLACE_LOOK[choice.place].tone}`}>
          <PictogramIcon name={PLACE_LOOK[choice.place].pictogram} className="h-[70%] w-[70%]" />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{choice.name}</span>
      {choice.id === here?.id && <span className="text-sm text-muted">jetzt</span>}
      <span className="choice-check" aria-hidden>
        <TickIcon />
      </span>
    </label>
  );

  return (
    <div className="space-y-5 px-4 pt-2 pb-4">
      <fieldset>
        <legend className="font-semibold">Tag</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {quick.map((each) => (
            <button
              key={each}
              type="button"
              className="chip min-h-11"
              aria-pressed={day === each}
              data-on={day === each}
              onClick={() => setDay(each)}
            >
              {dayWord(each, today)}
            </button>
          ))}
          <label className="chip min-h-11" data-on={later.includes(day)}>
            <span className="sr-only">Datum wählen</span>
            <select
              className="bg-transparent"
              value={later.includes(day) ? day : ""}
              onChange={(event) => event.target.value && setDay(event.target.value)}
            >
              <option value="">Datum wählen</option>
              {later.map((each) => (
                <option key={each} value={each}>
                  {dayName(each)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {warning && <p className="mt-2 text-sm text-warn">{problemText(warning)}</p>}
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Geschäft</legend>
        <div className="mt-1">
          {offered.map((choice) => shopRow(choice))}
          {others.length > 0 && !all && (
            <button type="button" className="link min-h-11" onClick={() => setAll(true)}>
              Alle Geschäfte
            </button>
          )}
          {all && others.map(shopRow)}
        </div>
      </fieldset>
      {asking === "late" && late ? (
        <div ref={question} role="group" aria-labelledby="move-ask" className="space-y-2">
          <p id="move-ask" className="font-semibold">
            Wird am {whenNeeded(late)} gebraucht. Wirklich erst am {dayName(day)} kaufen?
          </p>
          <button type="button" className="btn btn-primary w-full" onClick={() => go(day)}>
            Ja, am {dayName(day)}
          </button>
          {sooner && soonerAt && !(stays && rest) && (
            <button
              type="button"
              className="btn w-full"
              onClick={() => (stays ? onDone() : go(sooner.date, soonerAt))}
            >
              Am {dayName(sooner.date)} kaufen · Zettel {soonerAt.name}
            </button>
          )}
        </div>
      ) : asking === "nearby" && picked ? (
        <div ref={question} role="group" aria-labelledby="move-ask" className="space-y-2">
          <p id="move-ask" className="font-semibold">
            {picked.name} hat schon einen Zettel{" "}
            {nearby.map((each) => `am ${dayName(each.date)}`).join(" und ")}
          </p>
          {nearby.map((each, at) => (
            <button
              key={each.date}
              type="button"
              className={`btn w-full ${at === 0 ? "btn-primary" : ""}`}
              onClick={() => go(each.date)}
            >
              Auf den Zettel vom {dayName(each.date)}
            </button>
          ))}
          <button type="button" className="btn w-full" onClick={() => go(day)}>
            Neuer Zettel am {dayName(day)}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={same || !target}
          onClick={() =>
            nearby.length > 0 ? setAsking("nearby") : late ? setAsking("late") : go(day)
          }
        >
          {same ? "Tag oder Geschäft wählen" : `${rest ? "Rest" : line.label} ${words.join(" ")}`}
        </button>
      )}
    </div>
  );
}
