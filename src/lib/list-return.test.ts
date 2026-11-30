import { describe, expect, it } from "vitest";
import { cameBack, canStepBack, readLeftList, withRecipeShown } from "./list-return";

const RECIPE = "/rezepte/7b1c";
const left = {
  path: "/rezepte?kategorie=hauptgericht",
  recipe: RECIPE,
  pages: 5,
  scrollY: 1200,
  shelves: [0, 380],
};

describe("back from a recipe to its list", () => {
  it("steps back to the list the recipe was opened from, filter and all", () => {
    expect(canStepBack(left, "/rezepte", RECIPE, 5)).toBe(true);
  });

  it("opens the list afresh after something else was opened in between", () => {
    expect(canStepBack(left, "/rezepte", RECIPE, 6)).toBe(false);
    expect(canStepBack(left, "/rezepte", RECIPE, 4)).toBe(false);
  });

  it("opens the list afresh when the link names another one, or the recipe is another", () => {
    expect(canStepBack(left, "/favoriten", RECIPE, 5)).toBe(false);
    expect(canStepBack(left, "/rezepte", "/rezepte/other", 5)).toBe(false);
    expect(canStepBack(null, "/rezepte", RECIPE, 5)).toBe(false);
    expect(canStepBack({ ...left, pages: null }, "/rezepte", RECIPE, 5)).toBe(false);
  });

  it("measures the history once the recipe is shown, and only once", () => {
    const fresh = { ...left, pages: null };
    expect(withRecipeShown(fresh, RECIPE, 7, false).pages).toBe(7);
    // Another recipe, a recipe stepped to, and a second look change nothing.
    expect(withRecipeShown(fresh, "/rezepte/other", 7, false)).toBe(fresh);
    expect(withRecipeShown(fresh, RECIPE, 7, true)).toBe(fresh);
    expect(withRecipeShown(left, RECIPE, 7, false)).toBe(left);
  });

  it("reads back only what a list stored", () => {
    expect(readLeftList(JSON.stringify(left))).toEqual(left);
    expect(readLeftList(null)).toBeNull();
    expect(readLeftList("{")).toBeNull();
    expect(readLeftList(JSON.stringify({ ...left, path: "https://example.com" }))).toBeNull();
    expect(readLeftList(JSON.stringify({ ...left, shelves: [1, "x"] }))?.shelves).toEqual([1]);
    expect(readLeftList(JSON.stringify({ ...left, pages: undefined }))?.pages).toBeNull();
    // What an earlier version stored, by the history's length.
    const old = { path: left.path, historyLength: 4, scrollY: 1200, shelves: [] };
    expect(readLeftList(JSON.stringify(old))).toBeNull();
  });

  it("puts the list back only when the history stepped back to it", () => {
    expect(cameBack(left, "/rezepte?kategorie=hauptgericht", true)).toBe(true);
    expect(cameBack(left, "/rezepte?kategorie=hauptgericht", false)).toBe(false);
    expect(cameBack(left, "/rezepte", true)).toBe(false);
  });
});
