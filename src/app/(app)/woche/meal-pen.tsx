"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ActionSheet, useCloseSheet } from "@/components/action-sheet";
import { PenIcon } from "@/components/icons";

/**
 * The meal whose pen is open: its id, or its place where nothing is planned. A change made in
 * the sheet comes back as a new page, which may draw the meal afresh: the sheet opens again
 * as it was, so that the persons can be stepped more than once. A meal keeps its id while it
 * is changed or moved.
 */
let openMeal: string | null = null;

/** Puts away the pane that is open, at once: another meal was tapped and takes its place. */
let putAway: (() => void) | null = null;

/**
 * The one pen of a meal and what it opens: everything that changes the meal, each a row of
 * its own. On a phone a sheet from the foot of the screen, opened by a pen on the meal's
 * line. On an iPad and a laptop the meal itself is the pen (`whole`): a tap anywhere on it
 * opens a pane down the right edge, and the week makes room for it; the signs in the board's
 * cells were too many and too small (30 November 2026). While planning, a meal was its
 * name, a stepper and a row of five signs, about 150 points on a phone, and a week four
 * screens long (decided on 25 November 2026).
 */
export function MealPen({
  id,
  what,
  label = `${what} bearbeiten`,
  whole = false,
  sign = whole ? null : <PenIcon />,
  opened = false,
  leave,
  children,
}: {
  /** The meal's id, or "<date>.<meal>" where nothing is planned. */
  id: string;
  /** The meal in words: "Montag Abend". */
  what: string;
  /** What the pen is called: "Montag Abend bearbeiten", or "… planen" where it is open. */
  label?: string;
  /** The whole meal is the pen, as on an iPad or a laptop. */
  whole?: boolean;
  /** What it shows: a pen, the quiet "+" of an open meal, or nothing. */
  sign?: ReactNode;
  /**
   * The address names this meal for choosing a recipe (`waehlen`): the pane is open, also
   * when the page came back with it after a pick in another meal's pane.
   */
  opened?: boolean;
  /**
   * Where the page goes when the pane is closed while it chooses: the week without the meal
   * named, so that the meal's pane holds its rows again, and a reload no chooser.
   */
  leave?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  // A form of the pane was sent: the page that comes back is the one to show.
  const sending = useRef(false);
  const [open, setOpen] = useState<"no" | "yes" | "again">(() =>
    openMeal === id || opened ? "again" : "no",
  );
  // Named by the address once more, after the page came back: open again, without entrance.
  const [named, setNamed] = useState(opened);
  if (named !== opened) {
    setNamed(opened);
    if (opened && open === "no") setOpen("again");
  }
  // What a form of the pane does ("plan", "clear"), until the page comes back with the meal
  // changed: the pane is gone at once, and the meal answers the tap (`data-doing`).
  const [sent, setSent] = useState<{ does: string; rows: ReactNode } | null>(null);
  const doing = sent && sent.rows === children ? sent.does : undefined;

  // While it is open, a pen tapped on another meal puts it away at once. The meal stays in
  // sight beside the pane, which takes width from the week.
  useLayoutEffect(() => {
    if (open === "no") return;
    // Opened by the address, another meal's pane is still there: this one takes its place.
    if (putAway) putAway();
    openMeal = id;
    const away = () => setOpen("no");
    putAway = away;
    if (whole) {
      button
        ?.closest("section")
        ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
    return () => {
      if (putAway === away) putAway = null;
    };
  }, [open, whole, button, id]);

  return (
    <>
      <button
        ref={setButton}
        type="button"
        className={whole ? "pen-button pen-whole" : "pen-button"}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open !== "no"}
        data-doing={doing}
        title={whole ? undefined : "Bearbeiten"}
        onClick={() => {
          if (open !== "no") return;
          const other = putAway;
          other?.();
          openMeal = id;
          // In place of another one, the pane is simply there: it does not come in again.
          setOpen(other ? "again" : "yes");
        }}
      >
        {sign}
      </button>
      {open !== "no" && (
        <ActionSheet
          title={what}
          closeLabel="Fertig"
          pane={whole}
          // The pane starts at the week's top: what is above it keeps its width.
          anchor={whole ? button?.closest<HTMLElement>(".week-sheet") : undefined}
          still={open === "again"}
          onClose={() => {
            openMeal = null;
            setOpen("no");
            // Only rewriting the address left the chooser in the meal: opened again, its
            // pane chose instead of holding the meal's rows (6 December 2026).
            if (leave && !sending.current) router.replace(leave, { scroll: false });
            sending.current = false;
          }}
        >
          <PenRows
            onSend={() => (sending.current = true)}
            onSent={(does) => setSent({ does, rows: children })}
          >
            {children}
          </PenRows>
        </ActionSheet>
      )}
    </>
  );
}

/**
 * The rows of the sheet. A step of the persons or of the extra portions leaves it open; any
 * other form is done with it, and a link leads away from it.
 */
export function PenRows({
  onSend,
  onSent,
  children,
}: {
  /** A form that is done with the sheet was sent. */
  onSend?: () => void;
  /** A form that says what it does was sent (`data-does`). */
  onSent?: (does: string) => void;
  children: ReactNode;
}) {
  const close = useCloseSheet();
  return (
    <div
      className="pen-rows"
      onClickCapture={(event: MouseEvent<HTMLDivElement>) => {
        // The recipe and its cooking view keep the meal open: back from them, the sheet is
        // there again (30 November 2026). Every other link leaves the meal.
        const link = (event.target as Element).closest("a");
        if (link && !link.hasAttribute("data-keep-open")) openMeal = null;
      }}
      onSubmit={(event: FormEvent<HTMLDivElement>) => {
        const form = event.target as HTMLElement;
        // A step, or a food added beside the recipes in the chooser: the pane stays.
        if (form.closest(".stepper") || form.hasAttribute("data-stays")) return;
        onSend?.();
        // Chosen in an open meal's pane: the meal reads as planned, and the pane stays until
        // the page comes back with the next open meal's pane in its place.
        if (form.querySelector("input[name='weiter']")) return onSent?.("plan");
        if (form.dataset.does) onSent?.(form.dataset.does);
        openMeal = null;
        close();
      }}
    >
      {children}
    </div>
  );
}

/** A row of the sheet that opens what it holds under it: "Mehr kochen für Reste". */
export function PenFold({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className="pen-row"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {icon}
        {label}
      </button>
      {open && <div className="pen-fold">{children}</div>}
    </div>
  );
}

/**
 * What an open meal's pane holds until its recipes arrive: the address is set to choose for
 * the meal (`waehlen`), and the page comes back with the chooser in the pane. The pane is
 * there at the tap; the recipes follow with the page.
 */
export function ChooseHere({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(href, { scroll: false });
  }, [router, href]);
  return (
    <p className="px-1 py-3 text-muted" role="status">
      Rezepte werden geladen …
    </p>
  );
}
