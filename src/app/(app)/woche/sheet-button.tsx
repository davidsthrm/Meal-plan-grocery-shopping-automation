"use client";

import { useState, type ReactNode } from "react";
import { ActionSheet } from "@/components/action-sheet";
import { PenRows } from "./meal-pen";

/**
 * A small button in words that opens a sheet of rows from the foot of the screen, as a meal's
 * pen does: "Mehr" at the head of the phone's week, "Ändern" at a meal of today. A form sent
 * from a row is done with the sheet, a link leads away from it.
 */
export function SheetButton({
  label,
  title,
  name,
  children,
}: {
  /** The button's words. */
  label: string;
  /** The sheet's heading. */
  title: string;
  /** What a screen reader names the button, where its words alone say too little. */
  name?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // From the tablet width on the sheet hangs at its button, as a meal's panel at its pen.
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button
        ref={setButton}
        type="button"
        className="btn btn-small shrink-0"
        aria-label={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <ActionSheet
          title={title}
          closeLabel="Fertig"
          anchor={button}
          onClose={() => setOpen(false)}
        >
          <PenRows>{children}</PenRows>
        </ActionSheet>
      )}
    </>
  );
}
