"use client";

import { useEffect, useState } from "react";
import { clockText, durationText, findTimes, secondsLeft, type Timer } from "@/domain/timers";
import { ClockIcon, CloseIcon } from "./icons";
import { Gaps } from "./servings-scale";

/**
 * Timers of the cooking view (`CookView`): a time in a step is a button that starts one, and
 * the running ones stand in the view's header. They live only while the view is open; the
 * sound too, which a page may play only after a tap, so it is readied by the tap that starts
 * a timer.
 */

let sound: AudioContext | null = null;

/** Readies the sound, from a tap: Safari plays none a page starts by itself. */
function readySound(): void {
  try {
    sound ??= new AudioContext();
    sound.resume().catch(() => {});
  } catch {
    // A browser without Web Audio: the bar and the vibration still say it.
  }
}

/** Three short high beeps. */
function beep(): void {
  if (!sound) return;
  sound.resume().catch(() => {});
  const now = sound.currentTime;
  for (const at of [0, 0.22, 0.44]) {
    const tone = sound.createOscillator();
    const level = sound.createGain();
    tone.frequency.value = 880;
    level.gain.setValueAtTime(0.0001, now + at);
    level.gain.exponentialRampToValueAtTime(0.4, now + at + 0.01);
    level.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.16);
    tone.connect(level).connect(sound.destination);
    tone.start(now + at);
    tone.stop(now + at + 0.18);
  }
}

/** A timer started by a tap, which readies the sound as well. */
function tapped(start: (seconds: number, now: number) => void, seconds: number): void {
  readySound();
  start(seconds, Date.now());
}

/** Words of a step with the times in them as buttons that start a timer. */
export function TimedWords({
  text,
  start,
}: {
  text: string;
  /** Starts a timer of so many seconds, at `now` (`Date.now()`). */
  start: (seconds: number, now: number) => void;
}) {
  const times = findTimes(text);
  if (times.length === 0) return <Gaps text={text} />;
  const parts = [];
  let written = 0;
  for (const time of times) {
    parts.push(<Gaps key={`${written}-text`} text={text.slice(written, time.start)} />);
    const words = durationText(time.seconds);
    parts.push(
      <button
        key={time.start}
        type="button"
        className="cook-time"
        aria-label={
          time.range ? `Timer ${words} starten, bis zum längeren Ende` : `Timer ${words} starten`
        }
        onClick={() => tapped(start, time.seconds)}
      >
        <ClockIcon />
        {text.slice(time.start, time.end)}
      </button>,
    );
    written = time.end;
  }
  parts.push(<Gaps key={`${written}-text`} text={text.slice(written)} />);
  return parts;
}

/**
 * The running timers, side by side: the step each is for and the time left. Each is
 * stopped by its cross; one that has ended flashes and beeps until a tap anywhere on it.
 */
export function CookTimers({
  timers,
  stop,
}: {
  timers: readonly Timer[];
  stop: (id: number) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // Read from the clock four times a second: a second is never skipped or shown twice.
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, []);

  const ringing = timers.some((timer) => secondsLeft(timer, now) === 0);
  useEffect(() => {
    if (!ringing) return;
    const ring = () => {
      beep();
      navigator.vibrate?.([200, 100, 200]);
    };
    ring();
    const again = window.setInterval(ring, 2000);
    return () => {
      window.clearInterval(again);
      navigator.vibrate?.(0);
    };
  }, [ringing]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <ul aria-label="Timer" className="flex flex-wrap gap-2">
        {timers.map((timer) => {
          const left = secondsLeft(timer, now);
          const done = left === 0;
          const step = `Schritt ${timer.step + 1}`;
          return (
            <li key={timer.id} className="cook-timer" data-done={done || undefined}>
              <span className="text-sm">{step}</span>
              <span role="timer" className="cook-timer-clock">
                {clockText(left)}
              </span>
              <button
                type="button"
                className="cook-timer-stop"
                aria-label={
                  done ? `Timer ${step} ist abgelaufen, ausschalten` : `Timer ${step} stoppen`
                }
                onClick={() => stop(timer.id)}
              >
                {done ? "Aus" : <CloseIcon />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="min-w-0 flex-1 basis-32 text-xs text-muted">
        Klingelt nur, solange Kochen offen ist.
      </p>
    </div>
  );
}
