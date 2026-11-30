/**
 * Back from a recipe to the list it was opened from, where it was left: the same filter, the
 * same place on the page, each shelf scrolled as it was. A link that opened the list afresh
 * showed it unfiltered and at the top, so the way back is a step back in the history whenever
 * the step before the recipe is that list.
 *
 * Where the history stands is measured once the recipe is shown, not as the list is left: a
 * list that was itself stepped back to still has the pages after it in the history's length,
 * and the second recipe opened from it led back to the list afresh. What lies over a page
 * (`back-closes.ts`) adds entries of its own, which are not counted.
 */

export const LIST_RETURN_KEY = "liste-zurueck";

/** What a list remembers as a recipe is opened from it. */
export interface LeftList {
  /** Path and query of the list: "/rezepte?kategorie=hauptgericht". */
  path: string;
  /** The path of the recipe it was left for: "/rezepte/<id>". */
  recipe: string;
  /** The pages in the history once that recipe was shown; null until it is. */
  pages: number | null;
  scrollY: number;
  /** How far each shelf of the page was scrolled sideways, in their order. */
  shelves: number[];
}

/** Reads what a list remembered, or null for anything that is not that. */
export function readLeftList(stored: string | null): LeftList | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Partial<LeftList>;
    if (typeof value.path !== "string" || !value.path.startsWith("/")) return null;
    if (typeof value.recipe !== "string" || typeof value.scrollY !== "number") return null;
    const shelves = Array.isArray(value.shelves)
      ? value.shelves.filter((left): left is number => typeof left === "number")
      : [];
    return {
      path: value.path,
      recipe: value.recipe,
      pages: typeof value.pages === "number" ? value.pages : null,
      scrollY: value.scrollY,
      shelves,
    };
  } catch {
    return null;
  }
}

/**
 * What the list remembered, once the recipe it was left for is shown: with where the history
 * stands now. Unchanged for another recipe, for one reached by a step in the history, and
 * the second time.
 */
export function withRecipeShown(
  left: LeftList,
  recipe: string,
  pages: number,
  byStep: boolean,
): LeftList {
  if (left.pages !== null || left.recipe !== recipe || byStep) return left;
  return { ...left, pages };
}

/**
 * Whether the link back to `href` ("/rezepte") on the page of `recipe` can be a step back:
 * the list was left for this recipe, nothing else was opened since, and it is the list the
 * link names.
 */
export function canStepBack(
  left: LeftList | null,
  href: string,
  recipe: string,
  pages: number,
): boolean {
  if (!left) return false;
  const pathOf = (address: string) => address.split(/[?#]/)[0];
  return pathOf(left.path) === pathOf(href) && left.recipe === recipe && left.pages === pages;
}

/**
 * Whether the list now shown is the one a recipe was opened from: it is that list, and it
 * was reached by a step in the history. Opened afresh, from a tab or a link, it starts at
 * the top.
 */
export function cameBack(left: LeftList, path: string, byStep: boolean): boolean {
  return byStep && left.path === path;
}
