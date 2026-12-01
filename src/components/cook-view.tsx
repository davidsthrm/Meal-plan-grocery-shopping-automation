"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { stepAfter, stepText } from "@/domain/cooking";
import { startTimer, type Timer } from "@/domain/timers";
import { useBackCloses } from "./back-closes";
import { CookTimers, TimedWords } from "./cook-timers";
import { TickIcon } from "./icons";
import { ScaledStep, useScaledLine, useServingsText, type RecipeLine } from "./servings-scale";
import { leaveSheet } from "./sheet";
import { useWakeLock } from "./wake-lock";

/**
 * "Kochen": the recipe alone on the whole screen, for the kitchen. The ingredients to tick off
 * as they are set out, the steps in large writing, the one being cooked marked, and "Weiter"
 * and "Zurück" large at the foot for a hand that is not clean. The screen stays on. On an
 * iPad the ingredients stand beside the steps. A link to "#kochen" opens it too; it needs
 * scripts, and without them the recipe page itself is there. Nothing of it is stored. Its
 * amounts are those of the stepper on the recipe page (`ServingsScale`). A time in a step
 * starts a timer (`CookTimers`), shown at the foot; they end with the view, which asks before
 * it closes.
 */
export function CookView({
  title,
  facts,
  ingredients,
  steps,
}: {
  title: string;
  /** "20 Min.": what is said besides how much is cooked. */
  facts: string;
  ingredients: RecipeLine[];
  steps: string[];
}) {
  const servings = useServingsText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const [step, setStep] = useState<number | null>(null);
  const [timers, setTimers] = useState<Timer[]>([]);
  const [asking, setAsking] = useState(false);
  useWakeLock(open);

  /**
   * Closed, by its buttons or by the browser (Escape twice, or a step back): its timers end
   * with it.
   */
  const shut = useCallback(() => {
    setOpen(false);
    setTimers([]);
    setAsking(false);
  }, []);
  const close = useCallback(() => leaveSheet(dialog.current, shut), [shut]);
  useBackCloses(open, close);
  // A running timer would end unheard: asked first.
  const leave = () => (timers.length > 0 ? setAsking(true) : close());
  const time = (at: number, seconds: number, now: number) =>
    setTimers((before) => startTimer(before, at, seconds, now));

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  useEffect(() => {
    const asked = () => {
      if (window.location.hash !== "#kochen") return;
      // Going back must not open it again.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setOpen(true);
    };
    asked();
    window.addEventListener("hashchange", asked);
    return () => window.removeEventListener("hashchange", asked);
  }, []);

  // The step being cooked comes into the middle of the screen.
  useEffect(() => {
    if (step === null || !open) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    dialog.current
      ?.querySelector(`[data-step="${step}"]`)
      ?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  }, [step, open]);

  const toggle = (id: string) =>
    setReady((before) => {
      const after = new Set(before);
      if (after.has(id)) after.delete(id);
      else after.add(id);
      return after;
    });

  if (ingredients.length === 0 && steps.length === 0) return null;
  const last = step !== null && step === steps.length - 1;
  return (
    <>
      <a
        href="#kochen"
        className="btn print:hidden"
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        Kochen
      </a>
      <dialog
        ref={dialog}
        className="store-view cook-view"
        aria-label={`Kochen: ${title}`}
        onCancel={(event) => {
          event.preventDefault();
          leave();
        }}
        onClose={shut}
      >
        {open && (
          <div className="mx-auto flex min-h-full max-w-5xl flex-col">
            <header className="store-head flex-wrap gap-y-2">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-xl leading-tight font-bold tracking-tight">{title}</h2>
                <p className="text-muted" aria-live="polite">
                  {[servings, facts].filter(Boolean).map((text) => `${text} · `)}
                  {/* "Schritt 3 von / 3" broke apart beside a "Fertig" 199px wide. */}
                  <span className="whitespace-nowrap">{stepText(step, steps.length)}</span>
                </p>
              </div>
              {asking && timers.length > 0 ? (
                <div className="flex basis-full flex-wrap items-center justify-end gap-x-3 tablet:basis-auto">
                  <span className="text-sm">
                    {timers.length === 1
                      ? "Der Timer endet beim Schließen."
                      : "Die Timer enden beim Schließen."}
                  </span>
                  <button type="button" className="btn btn-small btn-danger" onClick={close}>
                    Schließen
                  </button>
                  <button
                    type="button"
                    className="link min-h-11 text-sm"
                    autoFocus
                    onClick={() => setAsking(false)}
                  >
                    Weiterkochen
                  </button>
                </div>
              ) : (
                <button type="button" className="btn shrink-0" onClick={leave}>
                  Fertig
                </button>
              )}
            </header>

            <div className="flex-1 gap-8 px-2 pb-4 tablet:grid tablet:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] tablet:px-4">
              {ingredients.length > 0 && (
                <section
                  aria-labelledby="kochen-zutaten"
                  className="tablet:sticky tablet:top-20 tablet:self-start"
                >
                  <h3 id="kochen-zutaten" className="eyebrow mx-2 mt-4">
                    Zutaten
                  </h3>
                  <ul className="mt-1">
                    {ingredients.map((line) => (
                      <CookIngredient
                        key={line.id}
                        line={line}
                        on={ready.has(line.id)}
                        toggle={() => toggle(line.id)}
                      />
                    ))}
                  </ul>
                </section>
              )}

              <section aria-labelledby="kochen-schritte">
                <h3 id="kochen-schritte" className="eyebrow mx-2 mt-4">
                  Arbeitsschritte
                </h3>
                {steps.length === 0 ? (
                  <p className="mx-2 mt-2 text-muted">Keine Arbeitsschritte.</p>
                ) : (
                  <ol className="mt-2 space-y-2">
                    {steps.map((text, at) => (
                      // The whole step picks it (`.cook-step-pick` spans it), its times start
                      // a timer: a button inside a button is none.
                      <li
                        key={at}
                        data-step={at}
                        className="cook-step"
                        data-done={step !== null && at < step}
                      >
                        <button
                          type="button"
                          className="cook-step-pick"
                          aria-current={step === at ? "step" : undefined}
                          aria-describedby={`kochen-schritt-${at}`}
                          onClick={() => setStep(at)}
                        >
                          <span className="cook-step-number" aria-hidden>
                            {at + 1}
                          </span>
                          <span className="sr-only">Schritt {at + 1}</span>
                        </button>
                        <span id={`kochen-schritt-${at}`} className="min-w-0">
                          <ScaledStep
                            text={text}
                            written={(part) => (
                              <TimedWords
                                text={part}
                                start={(seconds, now) => time(at, seconds, now)}
                              />
                            )}
                          />
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>

            {steps.length > 0 && (
              <footer className="cook-foot">
                {/*
                 * The running timers stand at the foot, by the thumb, above the buttons: in
                 * the header they pushed the steps down each time one started (1 December
                 * 2026).
                 */}
                {timers.length > 0 && (
                  <CookTimers
                    timers={timers}
                    stop={(id) => setTimers((before) => before.filter((timer) => timer.id !== id))}
                  />
                )}
                <div className="cook-moves">
                  <button
                    type="button"
                    className="btn flex-1"
                    disabled={step === null || step === 0}
                    onClick={() => setStep((at) => stepAfter(at, steps.length, "back"))}
                  >
                    Zurück
                  </button>
                  {last ? (
                    <button type="button" className="btn btn-primary flex-[2]" onClick={leave}>
                      Fertig gekocht
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary flex-[2]"
                      onClick={() => setStep((at) => stepAfter(at, steps.length, "forward"))}
                    >
                      {step === null ? "Erster Schritt" : "Weiter"}
                    </button>
                  )}
                </div>
              </footer>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

/** An ingredient to tick off as it is set out: "300 g Mehl, gesiebt". */
function CookIngredient({
  line,
  on,
  toggle,
}: {
  line: RecipeLine;
  on: boolean;
  toggle: () => void;
}) {
  const { amount, name, scaled } = useScaledLine(line);
  const note = [
    line.note,
    line.alternative ? "Alternative" : null,
    line.optional ? "nach Belieben" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <li>
      <button type="button" className="store-row" aria-pressed={on} data-on={on} onClick={toggle}>
        <span className="tickbox tickbox-large" data-on={on} aria-hidden>
          <TickIcon />
        </span>
        <span className="store-text min-w-0">
          {amount && (
            <span className={`font-semibold tabular-nums ${scaled ? "scaled" : ""}`}>
              {amount}{" "}
            </span>
          )}
          {name}
          {note && <span className="text-muted">, {note}</span>}
        </span>
      </button>
    </li>
  );
}
