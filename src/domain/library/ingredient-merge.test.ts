import { describe, expect, it } from "vitest";
import {
  groupNumbers,
  mergedGramsPer,
  mergedPantry,
  mergedSynonyms,
  spellingCandidates,
} from "./ingredient-merge";

const item = (id: string, name: string, synonyms: string[] = []) => ({ id, name, synonyms });

describe("spellingCandidates", () => {
  it("groups names that differ only in spelling, plural or a -Käse", () => {
    const groups = spellingCandidates([
      item("a", "Pecorino"),
      item("b", "Pecorino-Käse"),
      item("c", "Butternusskürbis"),
      item("d", "Butternuss-Kürbis"),
      item("e", "Forellenfilet"),
      item("f", "Forellenfilets"),
      item("g", "Gouda"),
    ]);
    expect(groups.map((group) => group.map((one) => one.id))).toEqual([
      ["a", "b"],
      ["c", "d"],
      ["e", "f"],
    ]);
  });

  it("groups an ingredient whose name is another's other name", () => {
    const groups = spellingCandidates([
      item("a", "Hackfleisch", ["gemischtes Hackfleisch"]),
      item("b", "gemischtes Hackfleisch"),
    ]);
    expect(groups).toHaveLength(1);
  });

  it("leaves neighbours and short words apart", () => {
    expect(
      spellingCandidates([
        item("a", "Gouda"),
        item("b", "Bergkäse"),
        item("c", "Ei"),
        item("d", "Eis"),
        item("e", "Käse"),
        item("f", "Butter"),
        item("g", "Butterkäse"),
      ]),
    ).toEqual([]);
  });
});

describe("mergedSynonyms", () => {
  it("keeps every name the merged ingredients had, once, without the kept name", () => {
    expect(
      mergedSynonyms(item("a", "Fenchel", ["Fenchel-Knolle"]), [
        item("b", "Fenchelknolle", ["Fenchelknollen", "fenchel"]),
      ]),
    ).toEqual(["Fenchel-Knolle", "Fenchelknollen"]);
  });
});

describe("mergedGramsPer", () => {
  it("keeps the kept ingredient's weights and adds the units only the others knew", () => {
    expect(
      mergedGramsPer({ Knolle: 300 }, [
        { Stück: 250, Knolle: 200 },
        { Stück: 1, ml: 1 },
      ]),
    ).toEqual({
      Knolle: 300,
      Stück: 250,
      ml: 1,
    });
  });
});

describe("mergedPantry", () => {
  it("follows the ingredient the most recipes use, the kept one on a tie", () => {
    expect(
      mergedPantry([
        { pantry: false, recipes: 42 },
        { pantry: true, recipes: 14 },
      ]),
    ).toBe(false);
    expect(
      mergedPantry([
        { pantry: false, recipes: 1 },
        { pantry: true, recipes: 3 },
      ]),
    ).toBe(true);
    expect(
      mergedPantry([
        { pantry: true, recipes: 1 },
        { pantry: false, recipes: 1 },
      ]),
    ).toBe(true);
  });

  it("does what the household said", () => {
    expect(mergedPantry([{ pantry: false, recipes: 9 }], true)).toBe(true);
  });
});

describe("groupNumbers", () => {
  it("reads numbers and ranges", () => {
    expect([...groupNumbers("1-3, 7,9-9")]).toEqual([1, 2, 3, 7, 9]);
  });

  it("refuses what is not one", () => {
    expect(() => groupNumbers("1-3,x")).toThrow();
    expect(() => groupNumbers("5-2")).toThrow();
    expect(() => groupNumbers("")).toThrow();
  });
});
