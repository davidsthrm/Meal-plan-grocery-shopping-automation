import { describe, expect, it } from "vitest";
import { answer, arrange, offered, QUESTIONS, WORDS } from "./filter-questions";

/** The groups of Entdecken, in the order `facets` gives them. */
const groups = [
  "auswahl",
  "zeit",
  "kost",
  "art",
  "gruppe-Aufwand",
  "gruppe-Gericht",
  "gruppe-Hauptzutat",
  "gruppe-Küche",
  "buch",
].map((key) => ({ key }));
const keys = (list: readonly { key: string }[]) => list.map((group) => group.key);

describe("the filter as questions", () => {
  it("puts Zeit, Ernährung and Zutat in the search row and the rest under Mehr", () => {
    const words = arrange(
      groups,
      WORDS.map((word) => word.key),
    );
    expect(words.switches).toEqual({ key: "auswahl" });
    expect(keys(words.first)).toEqual(["zeit", "kost", "gruppe-Hauptzutat"]);
    expect(keys(words.rest)).toEqual([
      "art",
      "gruppe-Aufwand",
      "gruppe-Gericht",
      "gruppe-Küche",
      "buch",
    ]);
  });

  it("asks five questions on a phone and keeps the rest for Weitere Filter", () => {
    const sheet = arrange(groups, QUESTIONS);
    expect(keys(sheet.first)).toEqual(["zeit", "kost", "art", "gruppe-Hauptzutat", "gruppe-Küche"]);
    expect(keys(sheet.rest)).toEqual(["gruppe-Aufwand", "gruppe-Gericht", "buch"]);
  });

  it("has no question for a group a page lacks, and no switches where it has none", () => {
    // A library without tags of a main ingredient, on a page without the switches.
    const sheet = arrange(
      groups.filter((group) => !["auswahl", "gruppe-Hauptzutat"].includes(group.key)),
      QUESTIONS,
    );
    expect(sheet.switches).toBeNull();
    expect(keys(sheet.first)).toEqual(["zeit", "kost", "art", "gruppe-Küche"]);
  });

  it("offers the choices with recipes behind them, and those that are on", () => {
    const options = [
      { key: "a", count: 3, on: false },
      { key: "b", count: 0, on: false },
      { key: "c", count: 0, on: true },
    ];
    expect(keys(offered(options))).toEqual(["a", "c"]);
  });

  it("answers with what is on, or egal", () => {
    expect(answer([])).toBe("egal");
    expect(answer(["Vegetarisch"])).toBe("Vegetarisch");
    expect(answer(["Hähnchen", "Rind"])).toBe("Hähnchen, Rind");
  });
});
