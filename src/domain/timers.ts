/**
 * Timers of the cooking view: the times a step names ("20 Minuten köcheln lassen"), to be
 * tapped, and what a running timer has left. A timer keeps the moment it ends, not a count
 * that goes down: a phone that slept or a tab in the background stops counting, and the time
 * left is then simply read from the clock again.
 */

/** A time named in a step, where it stands: `text.slice(start, end)`. */
export interface StepTime {
  start: number;
  end: number;
  /** How long the timer runs; for a range its longer end. */
  seconds: number;
  /** "5–7 Minuten", "5 bis 7 Minuten": the timer runs to its longer end. */
  range: boolean;
}

const FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};

const WORDS: Record<string, number> = {
  ein: 1,
  eine: 1,
  einen: 1,
  einer: 1,
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
  fünfzehn: 15,
  zwanzig: 20,
  dreißig: 30,
  vierzig: 40,
  sechzig: 60,
  anderthalb: 1.5,
  eineinhalb: 1.5,
  zweieinhalb: 2.5,
};

/** "20", "1,5", "1 ½", "1 1/2", "½", "1/2", "zwei", "eine halbe". */
const NUMBER =
  "\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔]|\\s+\\d/\\d)?|\\d+/\\d+|[½¼¾⅓⅔]" +
  `|\\b(?:(?:eine[nrm]?\\s+)?halbe[nrm]?|${Object.keys(WORDS)
    .sort((a, b) => b.length - a.length)
    .join("|")})`;
/** The units, never the start of a longer word ("Minze", "stundenlang"). */
const UNIT = "(Stunden?|Std\\.?|h|Minuten?|Min\\.?|Sekunden?|Sek\\.?)(?![a-zäöüß])";
/** "eine Viertelstunde", "eine Dreiviertelstunde". */
const QUARTERS = "\\b(?:eine[nrm]?\\s+)?(Viertel|Dreiviertel)stunde(?![a-zäöüß])";

const TIME = new RegExp(
  `${QUARTERS}|(${NUMBER})(?:\\s*(?:[-–—]|bis)\\s*(${NUMBER}))?\\s*${UNIT}`,
  "gi",
);

/** "10 Minuten vor Ende", "die letzten 10 Minuten": a moment of another time, not one to time. */
const BEFORE_END = /^\s*vor\s+(?:dem\s+|der\s+)?(?:Ende|Schluss|Ablauf)/i;
const LAST = /\bletzten\s+$/i;

function numberValue(written: string): number {
  const text = written.toLowerCase().trim();
  if (/halbe/.test(text)) return 1 / 2;
  if (text in WORDS) return WORDS[text];
  if (text in FRACTIONS) return FRACTIONS[text];
  const fraction = text.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const mixed = text.match(/^(\d+(?:[.,]\d+)?)\s*(?:([½¼¾⅓⅔])|(\d)\/(\d))?$/);
  if (!mixed) return NaN;
  const whole = Number(mixed[1].replace(",", "."));
  if (mixed[2]) return whole + FRACTIONS[mixed[2]];
  if (mixed[3]) return whole + Number(mixed[3]) / Number(mixed[4]);
  return whole;
}

function unitSeconds(unit: string): number {
  const lower = unit.toLowerCase();
  return lower.startsWith("sek") ? 1 : lower.startsWith("min") ? 60 : 3600;
}

/**
 * The times a step names, in order, with their place in the text. A time of hours and one
 * of minutes right after it are one ("1 Stunde 30 Minuten"). Not a time to start: a moment
 * before the end of another ("10 Minuten vor Ende"), and words without a number ("über
 * Nacht", "einige Minuten").
 */
export function findTimes(text: string): StepTime[] {
  const found: (StepTime & { unit: number })[] = [];
  for (const match of text.matchAll(TIME)) {
    const start = match.index;
    const end = start + match[0].length;
    if (BEFORE_END.test(text.slice(end)) || LAST.test(text.slice(0, start))) continue;
    let unit: number;
    let value: number;
    if (match[1]) {
      unit = 3600;
      value = match[1].toLowerCase() === "viertel" ? 1 / 4 : 3 / 4;
    } else {
      unit = unitSeconds(match[4]);
      // A range runs to its longer end.
      value = Math.max(numberValue(match[2]), match[3] ? numberValue(match[3]) : 0);
    }
    const seconds = Math.round(value * unit);
    if (!(seconds > 0)) continue;
    const before = found.at(-1);
    // "1 Stunde 30 Minuten", "1 Std. und 15 Min.": one time.
    if (
      before &&
      !before.range &&
      !match[3] &&
      unit < before.unit &&
      /^\s*(?:und\s+)?$/i.test(text.slice(before.end, start))
    ) {
      before.end = end;
      before.seconds += seconds;
      before.unit = unit;
      continue;
    }
    found.push({ start, end, seconds, range: match[3] !== undefined, unit });
  }
  return found.map(({ start, end, seconds, range }) => ({ start, end, seconds, range }));
}

/** A running timer: for which step, how long it was set to, and when it ends. */
export interface Timer {
  id: number;
  /** The step's index in the recipe. */
  step: number;
  seconds: number;
  /** When it ends, in milliseconds since 1970 (`Date.now()`). */
  endsAt: number;
}

/**
 * The timers with one more, started now. The same time of the same step once more, while
 * it runs, changes nothing: a second tap must not start a second timer.
 */
export function startTimer(
  timers: readonly Timer[],
  step: number,
  seconds: number,
  now: number,
): Timer[] {
  if (timers.some((timer) => timer.step === step && timer.seconds === seconds)) {
    return [...timers];
  }
  const id = Math.max(0, ...timers.map((timer) => timer.id)) + 1;
  return [...timers, { id, step, seconds, endsAt: now + seconds * 1000 }];
}

/**
 * Whole seconds a timer has left, read from the clock: never more than it was set to, and
 * 0 once it has ended.
 */
export function secondsLeft(timer: Timer, now: number): number {
  return Math.min(timer.seconds, Math.max(0, Math.ceil((timer.endsAt - now) / 1000)));
}

/** "19:58", "0:30", "1:05:00": what a timer has left, as a kitchen timer shows it. */
export function clockText(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** "20 Minuten", "1 Stunde 30 Minuten", "30 Sekunden": a time in words, to be read out. */
export function durationText(seconds: number): string {
  const parts: [number, string, string][] = [
    [Math.floor(seconds / 3600), "Stunde", "Stunden"],
    [Math.floor((seconds % 3600) / 60), "Minute", "Minuten"],
    [seconds % 60, "Sekunde", "Sekunden"],
  ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
    .join(" ");
}
