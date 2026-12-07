import { describe, expect, it } from "vitest";
import type { PlanSlot } from "../plan";
import type { Recipe, RecipeIngredient } from "../recipe";
import { buildShoppingList } from "./build";
import { line, testIndex } from "./test-catalog";
import { singleTrip } from "./trips";

/**
 * A recipe line that keeps its own name for a product the catalog calls otherwise (what a
 * line merged into another ingredient showed): the note says what the recipe says.
 */

const MONDAY = "2026-10-12";

const recipe = (id: string, ingredients: RecipeIngredient[]): Recipe => ({
  id,
  title: id,
  kind: "cookbook",
  servings: { min: 4, max: 4, unit: null },
  ingredients,
});

const dinner = (date: string, recipeId: string): PlanSlot => ({
  id: `${date}-${recipeId}`,
  date,
  meal: "dinner",
  kind: "recipes",
  items: [{ recipeId, servings: 4 }],
});

function build(recipes: Recipe[]) {
  return buildShoppingList({
    index: testIndex,
    recipes,
    slots: recipes.map((one, at) => dinner(`2026-10-1${2 + at}`, one.id)),
    trips: singleTrip(MONDAY),
    onDemand: [],
    manualEntries: [],
  });
}

const moehren = line("karotten", 3, "Stück", { ownName: "Möhren" });

describe("a recipe's own name on the note", () => {
  it("names the line as the recipe does where only it asks for the product", () => {
    const [carrots] = build([recipe("Eintopf", [moehren])]);
    expect(carrots.label).toBe("Möhren");
    expect(carrots.forms).toEqual({ one: "Möhren", many: "Möhren" });
    expect(carrots.contributions[0].ownName).toBeUndefined();
  });

  it("names it so where every recipe on the line calls it the same", () => {
    const [carrots] = build([recipe("Eintopf", [moehren]), recipe("Salat", [moehren])]);
    expect(carrots.label).toBe("Möhren");
  });

  it("goes by the catalog's name where recipes call it otherwise, and says each one's name", () => {
    const [carrots] = build([
      recipe("Eintopf", [moehren]),
      recipe("Salat", [line("karotten", 2, "Stück")]),
    ]);
    expect(carrots.label).toBe("Karotten");
    expect(carrots.contributions.map((part) => part.ownName)).toEqual(["Möhren", undefined]);
    expect(carrots.purchase).toEqual({ quantity: 5, unit: "Stück" });
  });

  it("leaves a line without its own name as it was", () => {
    const [carrots] = build([recipe("Salat", [line("karotten", 1, "Stück")])]);
    expect(carrots.label).toBe("Karotte");
  });
});
