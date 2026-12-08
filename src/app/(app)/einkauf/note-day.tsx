"use client";

import { useState, type ReactNode } from "react";
import { ActionSheet } from "@/components/action-sheet";
import { SubmitButton } from "@/components/submit-button";
import { changeNoteDay } from "./actions";

/** What a day asks before the errand moves there, where something is needed before it. */
export interface LateAsk {
  title: string;
  /** "Gouda, Hack werden am Mittwochmittag gebraucht. Wirklich erst am Mi 9. kaufen?" */
  question: string;
  /** "Ja, alles am Mi 9." */
  yes: string;
  /** "Diese am Di 8. · Zettel Aldi", or none where none can. The rest goes with the errand. */
  earlier: string | null;
  /** Where each goes, small, where that is not said in `earlier`. */
  lines: string[];
}

/**
 * A day to do the errand of a note on instead ("An einem anderen Tag einkaufen"). Where
 * something on the note is needed before that day, it asks first: all on that day, or what
 * is needed earlier on the last note still in time for it. Escape or "Abbrechen" leaves the
 * errand where it is. Without scripts the form moves it all, as before 7 December 2026.
 */
export function NoteDay({
  fields,
  label,
  ask,
  children,
}: {
  /** The hidden fields that say which note goes to which day. */
  fields: ReactNode;
  label: string;
  ask: LateAsk | null;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <form
        action={changeNoteDay}
        onSubmit={(event) => {
          if (!ask) return;
          event.preventDefault();
          setAsking(true);
        }}
      >
        {fields}
        <SubmitButton className="chip" label={label}>
          {children}
        </SubmitButton>
      </form>
      {asking && ask && (
        <ActionSheet title={ask.title} onClose={() => setAsking(false)}>
          <div className="space-y-2 px-4 pt-2 pb-4">
            <p className="font-semibold">{ask.question}</p>
            {ask.lines.length > 0 && (
              <ul className="space-y-1 text-sm text-muted">
                {ask.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            <form action={changeNoteDay}>
              {fields}
              <SubmitButton className="btn btn-primary w-full">{ask.yes}</SubmitButton>
            </form>
            {ask.earlier && (
              <form action={changeNoteDay}>
                {fields}
                <input type="hidden" name="earlier" value="1" />
                <SubmitButton className="btn w-full">{ask.earlier}</SubmitButton>
              </form>
            )}
          </div>
        </ActionSheet>
      )}
    </>
  );
}
