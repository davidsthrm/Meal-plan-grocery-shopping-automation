import "server-only";
import { addDays, monthOfWeek, type IsoDate } from "@/domain/dates";
import { filterRecipes, isNoFilter, NO_FILTER, type RecipeFilter } from "@/domain/library/filter";
import type { RecipeSummary } from "@/domain/library/summary";
import type { Meal } from "@/domain/plan";
import { weekBalance } from "@/domain/recommend/balance";
import { suggest, tagsOfWeek, varietyTags } from "@/domain/recommend/suggest";
import { monthOf } from "@/domain/season/calendar";
import { today } from "@/lib/today";
import type { Household } from "../auth";
import type { Db } from "../catalog";
import { listRecipes, loadLibraryForLists } from "../recipe-list";
import { loadExtras, loadHistory, loadWeek } from "./week";

/** How many suggestions the chooser lists. */
const SUGGESTIONS = 8;

/** What a recipe is chosen for: a meal of the week, beside what it has or instead, or none. */
export type ChoiceTarget = { date: IsoDate; meal: Meal; mode: "replace" | "add" } | "extra";

/**
 * Everything the chooser of a recipe lists, on its own page on a phone and in a meal's pane
 * on an iPad and a laptop: the suggestions for the meal, the favourites, and what the filter
 * finds. The same on both, so that a meal is offered the same recipes wherever it is planned.
 */
export async function loadChoice(
  db: Db,
  household: Household,
  week: IsoDate,
  target: ChoiceTarget,
  filter: RecipeFilter,
) {
  const meal = target === "extra" ? null : target;
  const [library, slots, history, extras, nextWeek] = await Promise.all([
    // Suggestions and "Passt zur Saison" weigh the month the week counts for.
    loadLibraryForLists(db, household, today(), monthOf(monthOfWeek(week))),
    loadWeek(db, week),
    loadHistory(db, week),
    loadExtras(db, week),
    meal ? loadWeek(db, addDays(week, 7)) : [],
  ]);
  const { recipes, categories } = library;
  const recipeOf = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const categoryName = new Map(categories.map((category) => [category.key, category.name]));
  const nameOf = (recipe: RecipeSummary) =>
    recipe.category ? (categoryName.get(recipe.category) ?? null) : null;

  const planned = new Set([
    ...slots.flatMap((slot) =>
      slot.kind === "recipes" ? slot.items.map((item) => item.recipeId) : [],
    ),
    ...extras.map((entry) => entry.recipeId),
  ]);
  const browsing = isNoFilter(filter);
  // What the meal holds now.
  const current = meal
    ? slots.find((slot) => slot.date === meal.date && slot.meal === meal.meal)
    : undefined;
  // The week without this meal: what is chosen here takes its place.
  const others = meal
    ? slots.filter((slot) => slot.date !== meal.date || slot.meal !== meal.meal)
    : slots;
  // The main ingredients and kinds of dish the rest of the week has.
  const variety = varietyTags(library.tagGroups);
  const suggestions =
    browsing && meal && meal.mode === "replace"
      ? suggest(
          recipes,
          { date: meal.date, meal: meal.meal },
          {
            balance: weekBalance(others, (id) => recipeOf.get(id), household.targets),
            planned,
            history,
            weekStart: week,
            seed: `${week}:${meal.date}:${meal.meal}`,
            variety,
            usedTags: tagsOfWeek(
              others.flatMap((slot) =>
                slot.kind === "recipes"
                  ? slot.items.flatMap((item) => recipeOf.get(item.recipeId) ?? [])
                  : [],
              ),
              variety,
            ),
          },
          SUGGESTIONS,
        )
      : [];
  const favorites = browsing
    ? filterRecipes(recipes, { ...NO_FILTER, favorites: true }).filter(
        (recipe) => !planned.has(recipe.id),
      )
    : [];
  const listed = await listRecipes(db, household, library, recipes, filter, {
    favorites: true,
    season: true,
    longAgo: true,
  });
  return {
    recipes,
    recipeOf,
    nameOf,
    slots,
    nextWeek,
    current,
    browsing,
    suggestions,
    favorites,
    listed,
    results: browsing ? [] : listed.results,
    related: listed.related.slice(0, 8),
  };
}
