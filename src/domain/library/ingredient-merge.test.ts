import { describe, expect, it } from "vitest";
import { mergedGramsPer, mergedSynonyms, spellingCandidates } from "./ingredient-merge";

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
