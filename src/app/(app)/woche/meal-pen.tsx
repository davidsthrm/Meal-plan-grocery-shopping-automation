"use client";

import { useLayoutEffect, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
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
  children: ReactNode;
}) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState<"no" | "yes" | "again">(() =>
    openMeal === id ? "again" : "no",
  );
  // What a form of the pane does ("plan", "clear"), until the page comes back with the meal
  // changed: the pane is gone at once, and the meal answers the tap (`data-doing`).
  const [sent, setSent] = useState<{ does: string; rows: ReactNode } | null>(null);
  const doing = sent && sent.rows === children ? sent.does : undefined;

  // While it is open, a pen tapped on another meal puts it away at once. The meal stays in
  // sight beside the pane, which takes width from the week.
  useLayoutEffect(() => {
    if (open === "no") return;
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
  }, [open, whole, button]);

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
          }}
        >
          <PenRows onSent={(does) => setSent({ does, rows: children })}>{children}</PenRows>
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
  onSent,
  children,
}: {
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
        if (form.closest(".stepper")) return;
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
