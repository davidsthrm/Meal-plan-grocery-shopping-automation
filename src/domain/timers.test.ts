import { describe, expect, it } from "vitest";
import { clockText, durationText, findTimes, secondsLeft, startTimer } from "./timers";

/** The words of each time found, and how long its timer runs. */
function times(text: string): [string, number][] {
  return findTimes(text).map((time) => [text.slice(time.start, time.end), time.seconds]);
}

describe("findTimes", () => {
  it("finds minutes, written out or short", () => {
    expect(times("Die Brühe angießen und zugedeckt 20 Minuten köcheln lassen.")).toEqual([
      ["20 Minuten", 1200],
    ]);
    expect(times("20 Min. ruhen lassen.")).toEqual([["20 Min.", 1200]]);
    expect(times("ca. 20 Min backen")).toEqual([["20 Min", 1200]]);
    expect(times("Noch 1 Minute rühren.")).toEqual([["1 Minute", 60]]);
    expect(times("Im Ofen 25min garen.")).toEqual([["25min", 1500]]);
  });

  it("finds hours, also with a half", () => {
    expect(times("1 Stunde gehen lassen.")).toEqual([["1 Stunde", 3600]]);
    expect(times("1 ½ Stunden schmoren.")).toEqual([["1 ½ Stunden", 5400]]);
    expect(times("1½ Stunden schmoren.")).toEqual([["1½ Stunden", 5400]]);
    expect(times("1,5 Std. schmoren.")).toEqual([["1,5 Std.", 5400]]);
    expect(times("1 1/2 Stunden schmoren.")).toEqual([["1 1/2 Stunden", 5400]]);
    expect(times("½ Stunde ziehen lassen.")).toEqual([["½ Stunde", 1800]]);
    expect(times("2 h marinieren.")).toEqual([["2 h", 7200]]);
  });

  it("reads times in words", () => {
    expect(times("Eine halbe Stunde ruhen lassen.")).toEqual([["Eine halbe Stunde", 1800]]);
    expect(times("Nach einer halben Stunde wenden.")).toEqual([["einer halben Stunde", 1800]]);
    expect(times("Eine Viertelstunde ziehen lassen.")).toEqual([["Eine Viertelstunde", 900]]);
    expect(times("Weitere fünf Minuten braten.")).toEqual([["fünf Minuten", 300]]);
    expect(times("Fünfzehn Minuten backen.")).toEqual([["Fünfzehn Minuten", 900]]);
    expect(times("Anderthalb Stunden schmoren.")).toEqual([["Anderthalb Stunden", 5400]]);
    expect(times("Eine Stunde gehen lassen.")).toEqual([["Eine Stunde", 3600]]);
  });

  it("finds seconds", () => {
    expect(times("Den Knoblauch 30 Sekunden mitbraten.")).toEqual([["30 Sekunden", 30]]);
    expect(times("30 Sek. aufschäumen.")).toEqual([["30 Sek.", 30]]);
  });

  it("runs a range to its longer end, and says it is one", () => {
    expect(times("5–7 Minuten braten.")).toEqual([["5–7 Minuten", 420]]);
    expect(times("5-7 Min. braten.")).toEqual([["5-7 Min.", 420]]);
    expect(times("5 bis 7 Minuten braten.")).toEqual([["5 bis 7 Minuten", 420]]);
    expect(times("20 – 25 Minuten backen.")).toEqual([["20 – 25 Minuten", 1500]]);
    expect(times("1–1 ½ Stunden schmoren.")).toEqual([["1–1 ½ Stunden", 5400]]);
    expect(findTimes("5–7 Minuten braten.")[0].range).toBe(true);
    expect(findTimes("7 Minuten braten.")[0].range).toBe(false);
  });

  it("takes hours and the minutes after them as one time", () => {
    expect(times("1 Stunde 30 Minuten backen.")).toEqual([["1 Stunde 30 Minuten", 5400]]);
    expect(times("1 Std. und 15 Min. backen.")).toEqual([["1 Std. und 15 Min.", 4500]]);
    expect(times("1 Minute 30 Sekunden mixen.")).toEqual([["1 Minute 30 Sekunden", 90]]);
  });

  it("finds several times in one step, each where it stands", () => {
    const text = "Zwiebeln 5 Minuten andünsten, dann zugedeckt 20 Minuten köcheln lassen.";
    expect(times(text)).toEqual([
      ["5 Minuten", 300],
      ["20 Minuten", 1200],
    ]);
    const [first] = findTimes(text);
    expect(first).toMatchObject({ start: 9, end: 18 });
    // Two times with words between them stay two.
    expect(times("1 Stunde gehen lassen, dann 30 Minuten backen.")).toEqual([
      ["1 Stunde", 3600],
      ["30 Minuten", 1800],
    ]);
  });

  it("finds a time next to a temperature and an amount", () => {
    expect(times("Bei 200 °C 20 Minuten backen.")).toEqual([["20 Minuten", 1200]]);
    expect(times("Mit 20 g Butter auf Stufe 3 2 Minuten rühren.")).toEqual([["2 Minuten", 120]]);
  });

  it("offers no timer for what is no time to start", () => {
    expect(times("Über Nacht im Kühlschrank ziehen lassen.")).toEqual([]);
    expect(times("Den Ofen auf 200 °C vorheizen.")).toEqual([]);
    expect(times("20 g Butter schmelzen.")).toEqual([]);
    expect(times("Auf Stufe 3 kneten.")).toEqual([]);
    expect(times("Einige Minuten ruhen lassen.")).toEqual([]);
    expect(times("Stundenlang köcheln lassen.")).toEqual([]);
    expect(times("2 Stängel Minze hacken.")).toEqual([]);
    expect(times("1 Handvoll Kräuter dazugeben.")).toEqual([]);
    // A moment before the end of another time.
    expect(times("10 Minuten vor Ende der Garzeit die Erbsen zugeben.")).toEqual([]);
    expect(times("In den letzten 10 Minuten ohne Deckel backen.")).toEqual([]);
    expect(times("40 Minuten backen, 10 Minuten vor Ende mit Käse bestreuen.")).toEqual([
      ["40 Minuten", 2400],
    ]);
  });
});

describe("timers", () => {
  const start = Date.UTC(2026, 10, 25, 18, 0, 0);

  it("counts from the moment it ends, not down", () => {
    const [timer] = startTimer([], 1, 1200, start);
    expect(secondsLeft(timer, start)).toBe(1200);
    expect(secondsLeft(timer, start + 1)).toBe(1200);
    expect(secondsLeft(timer, start + 2000)).toBe(1198);
    // The phone slept for ten minutes: the time left is right at once.
    expect(secondsLeft(timer, start + 600_000)).toBe(600);
    expect(secondsLeft(timer, start + 1_200_000)).toBe(0);
    expect(secondsLeft(timer, start + 9_000_000)).toBe(0);
  });

  it("never shows more than it was set to, read a moment early", () => {
    const [timer] = startTimer([], 0, 60, start);
    expect(secondsLeft(timer, start - 300)).toBe(60);
  });

  it("runs several side by side, each to its own end", () => {
    let timers = startTimer([], 1, 300, start);
    timers = startTimer(timers, 2, 1200, start + 60_000);
    expect(timers.map((timer) => timer.id)).toEqual([1, 2]);
    const later = start + 300_000;
    expect(timers.map((timer) => secondsLeft(timer, later))).toEqual([0, 960]);
    // One stopped, the next one started gets an id of its own.
    timers = startTimer(
      timers.filter((timer) => timer.id !== 1),
      0,
      60,
      later,
    );
    expect(timers.map((timer) => timer.id)).toEqual([2, 3]);
  });

  it("starts the same time of the same step only once while it runs", () => {
    const timers = startTimer([], 1, 1200, start);
    expect(startTimer(timers, 1, 1200, start + 500)).toEqual(timers);
    expect(startTimer(timers, 1, 300, start + 500)).toHaveLength(2);
  });

  it("shows the time left as a kitchen timer does", () => {
    expect(clockText(1200)).toBe("20:00");
    expect(clockText(1198)).toBe("19:58");
    expect(clockText(30)).toBe("0:30");
    expect(clockText(0)).toBe("0:00");
    expect(clockText(3900)).toBe("1:05:00");
  });

  it("says a time in words", () => {
    expect(durationText(1200)).toBe("20 Minuten");
    expect(durationText(60)).toBe("1 Minute");
    expect(durationText(3600)).toBe("1 Stunde");
    expect(durationText(5400)).toBe("1 Stunde 30 Minuten");
    expect(durationText(30)).toBe("30 Sekunden");
    expect(durationText(90)).toBe("1 Minute 30 Sekunden");
  });
});
