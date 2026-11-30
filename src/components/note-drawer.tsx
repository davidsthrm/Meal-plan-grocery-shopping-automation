"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBackCloses } from "./back-closes";
import { NoteIcon } from "./icons";
import { RestockNote } from "./restock-note";
import type { ComponentProps } from "react";

/** How long the note takes to go back up, as the stylesheet has it, or to fade for less motion. */
const UP_MS = 220;
const FADE_MS = 160;

/**
 * The note for what ran out at home, in the header of every page. It does not lead to a
 * page: it is pulled down over the one that is open, like a note on a string, and pushed
 * back up when it is done with. Anything that links to "#merkzettel" pulls it down too.
 * Without scripts the sign is a plain link to the note's own page.
 */
export function NoteDrawer({ items }: { items: ComponentProps<typeof RestockNote>["items"] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLAnchorElement>(null);
  // The note is part of the page only while it is down: what is written on it is not
  // mistaken for something the page says.
  const [down, setDown] = useState(false);

  const pullDown = useCallback(() => setDown(true), []);
  const pushUp = useCallback(() => {
    const note = dialog.current;
    if (!note?.open) return;
    note.classList.add("going");
    // Asked for less motion it fades, and goes when it has: it waited for a swing it did not
    // make (audit, 24 November 2026).
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        note.classList.remove("going");
        note.close();
        setDown(false);
      },
      still ? FADE_MS : UP_MS,
    );
  }, []);
  useBackCloses(down, pushUp);

  useEffect(() => {
    const note = dialog.current;
    if (!down || !note || note.open) return;
    // From `sm` on it hangs under its button, its string from the button's middle: from the
    // middle of an iPad it hung far from the button, over the sections (audit, 24 November
    // 2026). The stylesheet reads these only there.
    const from = button.current?.getBoundingClientRect();
    const right = from ? window.innerWidth - from.right : 0;
    note.style.setProperty("--note-right", `${right}px`);
    // The note takes the focus itself, not its field: focused, the field raised an iPhone's
    // keyboard over the note before anything was to be written (30 November 2026). Where a
    // browser does not give it to a dialog marked `autofocus` (Chromium focused nothing), it
    // is given by hand. React does not write `autoFocus` onto a dialog.
    note.autofocus = true;
    note.showModal();
    note.focus();
    if (from) {
      const left = window.innerWidth - right - note.offsetWidth;
      note.style.setProperty("--string-x", `${from.left + from.width / 2 - left}px`);
    }
  }, [down]);

  useEffect(() => {
    const asked = () => {
      if (window.location.hash !== "#merkzettel") return;
      // The address stays that of the page: going back must not pull the note down again.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      pullDown();
    };
    asked();
    window.addEventListener("hashchange", asked);
    return () => window.removeEventListener("hashchange", asked);
  }, [pullDown]);

  return (
    <>
      <a
        ref={button}
        href="/merkzettel"
        className="btn min-h-11 gap-1.5 border-note-line bg-note px-3 text-sm"
        aria-haspopup="dialog"
        aria-label={`Merkzettel, ${items.length === 1 ? "1 Eintrag" : `${items.length} Einträge`}`}
        onClick={(event) => {
          event.preventDefault();
          pullDown();
        }}
      >
        <NoteIcon />
        Merkzettel
        {items.length > 0 && <span className="tabular-nums">{items.length}</span>}
      </a>
      <dialog
        ref={dialog}
        className="note-drawer"
        tabIndex={-1}
        aria-label="Merkzettel"
        // A tap beside the note puts it away, and so does the escape key, without a jump.
        onClick={(event) => {
          if (event.target === dialog.current) pushUp();
        }}
        onCancel={(event) => {
          event.preventDefault();
          pushUp();
        }}
      >
        {down && (
          <>
            <div className="note-drawer-string" aria-hidden />
            <RestockNote items={items} onLeave={pushUp} />
            <button type="button" className="btn note-drawer-close" onClick={pushUp}>
              Zurückstecken
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
