import { dayAndMonth, weekdayLong, weekdayShort, type IsoDate } from "@/domain/dates";
import type { Diet } from "@/domain/library/filter";
import type { PlannedAt } from "@/domain/planned";
import { VOLUME_UNIT } from "@/domain/import/servings";
import { volumeText } from "./recipe-text";
import type { RecipeKindGroup } from "@/domain/library/grouping";
import type { MealMove } from "@/domain/move-meal";
import type { Meal, PlanSlot } from "@/domain/plan";
import type { ProteinType } from "@/domain/library/summary";
import { groupOf, type BalanceGroup, type BalanceLine } from "@/domain/recommend/balance";
import type { Reason } from "@/domain/recommend/suggest";
import { foodText } from "@/domain/vesper";

/** The words the week plan and the library use, in one place. */

/** Name of the cookie that says this device's user has seen the household's weekly goals. */
export const TARGETS_SEEN = "ziele-gesehen";

export const MEAL_NAME: Record<Meal, string> = {
  lunch: "Mittag",
  coffee: "Kaffee & Kuchen",
  dinner: "Abend",
};
/** A meal in one word, where a line is short: the phone's week. */
export const MEAL_WORD: Record<Meal, string> = {
  lunch: "Mittag",
  coffee: "Kaffee",
  dinner: "Abend",
};
/** The heading over choosing what a meal is. */
export const MEAL_PLAN: Record<Meal, string> = {
  lunch: "Mittagessen planen",
  coffee: "Kaffee & Kuchen planen",
  dinner: "Abendessen planen",
};
/** The heading over adding something to a meal. */
export const MEAL_ADD: Record<Meal, string> = {
  lunch: "Zum Mittagessen dazu",
  coffee: "Zu Kaffee & Kuchen dazu",
  dinner: "Zum Abendessen dazu",
};

export const GROUP_NAME: Record<BalanceGroup, string> = {
  vegetarian: "Vegetarisch",
  fish: "Fisch",
  poultry: "Geflügel",
  red_meat: "Fleisch",
};

/** The name of a group of recipes sorted by kind (`BY_KIND`); null for all the rest. */
export function kindGroupName(key: RecipeKindGroup | null): string {
  if (key === null) return "Sonstiges";
  return key === "sweet" ? "Kuchen & Süßes" : GROUP_NAME[key];
}

/** What counts as which kind of meal, for whoever sets the goals. */
export const GROUP_HINT: Record<BalanceGroup, string> = {
  vegetarian: "ohne Fleisch und Fisch, auch vegan",
  fish: "Fisch und Meeresfrüchte",
  poultry: "Huhn, Pute, Ente",
  red_meat: "Rind, Schwein, Lamm, Wurst",
};

/**
 * How a recipe's kind is marked: the class that sets its colour, and its name. Null for a
 * recipe that is none of the kinds the week counts.
 */
function kindMark(proteinType: ProteinType | null): { className: string; label: string } | null {
  const group = groupOf(proteinType);
  if (!group) return null;
  return {
    className: `kind-${group}`,
    label: proteinType === "vegan" ? "Vegan" : GROUP_NAME[group],
  };
}

/** Categories that are sweet: a cake is not shown as a vegetarian meal. */
const SWEET = new Set(["kuchen", "plaetzchen", "dessert"]);

/**
 * How a recipe is coloured and labelled wherever it shows: by the kind of meal the week
 * counts it as, or as something sweet. Null for a recipe that is neither.
 */
export function recipeTone(recipe: {
  proteinType: ProteinType | null;
  category: string | null;
}): { className: string; label: string | null } | null {
  if (recipe.category !== null && SWEET.has(recipe.category)) {
    return { className: "kind-sweet", label: null };
  }
  return kindMark(recipe.proteinType);
}

const DIET_KIND: Record<Diet, string> = {
  vegetarisch: "kind-vegetarian",
  vegan: "kind-vegetarian",
  fisch: "kind-fish",
  gefluegel: "kind-poultry",
  fleisch: "kind-red_meat",
};

/**
 * The class that colours one way to narrow the library down, where it has a colour of its
 * own: a diet has that of its kind of meal, cakes and desserts are sweet.
 */
export function filterTone(filter: { diet: Diet | null; category: string | null }): string {
  if (filter.diet) return DIET_KIND[filter.diet];
  return filter.category !== null && SWEET.has(filter.category) ? "kind-sweet" : "";
}

/** The kinds of meal a recipe's form offers, "keine Angabe" first. */
export const PROTEIN_OPTIONS: readonly { value: ProteinType | ""; label: string }[] = [
  { value: "", label: "keine Angabe" },
  { value: "vegetarian", label: "Vegetarisch" },
  { value: "vegan", label: "Vegan" },
  { value: "fish", label: "Fisch" },
  { value: "poultry", label: "Geflügel" },
  { value: "red_meat", label: "Fleisch" },
];

/** What a week aims for in a group: "mind. 3", "max. 2", short enough for a small tile. */
/**
 * The goal of a group of meals as the week's count says it: "mind. 3", "max. 2", or
 * "geschafft" once a week has at least as many as it aims for and no more than allowed.
 * A limit alone ("max. 2") is nothing to reach.
 */
export function targetText(line: BalanceLine): string {
  if (
    line.min !== null &&
    line.count >= line.min &&
    (line.max === null || line.count <= line.max)
  ) {
    return "geschafft";
  }
  if (line.min !== null && line.max !== null) return `${line.min} bis ${line.max}`;
  if (line.min !== null) return `mind. ${line.min}`;
  if (line.max !== null) return `max. ${line.max}`;
  return "";
}

const weeksText = (weeks: number) => (weeks === 1 ? "einer Woche" : `${weeks} Wochen`);

function reasonText(reason: Reason): string {
  switch (reason.kind) {
    case "wanted":
      return "Auf der Wunschliste";
    case "fills_gap":
      return `${GROUP_NAME[reason.group]} fehlt diese Woche noch`;
    case "favorite":
      return "Favorit";
    case "long_ago":
      return `Zuletzt vor ${weeksText(reason.weeks)} gekocht`;
    case "recent":
      return `Erst vor ${weeksText(reason.weeks)} gekocht`;
    case "group_full":
      return `Schon genug ${GROUP_NAME[reason.group]} diese Woche`;
    case "in_season":
      return reason.foods.length > 0
        ? `Passt zur Saison: ${reason.foods.join(", ")}`
        : "Passt zur Saison";
    case "never_cooked":
      return "Noch nie gekocht";
    case "repeats":
      return `Schon ${reason.tag} diese Woche`;
    case "out_of_season":
      return `Außerhalb der Saison: ${reason.foods.join(", ")}`;
  }
}

/** How many reasons a suggestion names: more made a box of small print. */
const SHOWN_REASONS = 2;

/** The reasons that count against a recipe. */
const AGAINST: ReadonlySet<Reason["kind"]> = new Set([
  "recent",
  "group_full",
  "repeats",
  "out_of_season",
]);

/**
 * Why a recipe is suggested, in one line: the strongest two of its reasons, what speaks for
 * it before what speaks against it. A reason against after one for follows an "aber":
 * joined by the same dot, "Möchtest du kochen · Erst vor einer Woche gekocht" read as two
 * reasons for it (audit, 24 November 2026). A recipe that is there only because the week
 * needs one more meal has no reason, and then nothing is said.
 */
export function whyText(reasons: readonly Reason[]): string {
  const [first, second] = reasons.slice(0, SHOWN_REASONS);
  if (!first) return "";
  if (!second) return reasonText(first);
  if (!AGAINST.has(first.kind) && AGAINST.has(second.kind)) {
    const against = reasonText(second);
    return `${reasonText(first)}, aber ${against[0].toLowerCase()}${against.slice(1)}`;
  }
  return `${reasonText(first)} · ${reasonText(second)}`;
}

/** A planned amount: "4 Personen", "1 Springform (Ø 26 cm)". */
export function plannedText(servings: number, unit: string | null): string {
  if (unit === VOLUME_UNIT) return volumeText(servings);
  if (unit !== null) return `${servings} ${unit}`;
  return servings === 1 ? "1 Person" : `${servings} Personen`;
}

/**
 * Where a recipe is planned, as its page says it under when it was last cooked:
 * "Eingeplant: Sonntag Abend, 29. November". The button "Eingeplant" said only that it was.
 */
export function plannedAtText(planned: PlannedAt): string {
  if (planned.date === null)
    return `Eingeplant: Außerdem in der Woche vom ${dayAndMonth(planned.week)}`;
  return `Eingeplant: ${weekdayLong(planned.date)} ${MEAL_NAME[planned.meal]}, ${dayAndMonth(planned.date)}`;
}

/** A meal in a few words: "Di Abend". Within a week the weekday says which one. */
export function mealPlaceText(place: { date: IsoDate; meal: Meal }): string {
  return `${weekdayShort(place.date)} ${MEAL_NAME[place.meal]}`;
}

/** Why a meal does not move there: its leftovers, or it as leftovers, would come first. */
export function leftoversFirstText(
  leftovers: { date: IsoDate; meal: Meal },
  source: { date: IsoDate; meal: Meal },
): string {
  return `Die Reste am ${mealPlaceText(leftovers)} sind von ${mealPlaceText(source)} und müssen danach kommen.`;
}

/**
 * What dropping a meal on the place under the pointer does, said on the board while it is
 * dragged: "Hierher verschieben", "Tauscht mit Kartoffelsuppe", or why leftovers cannot go.
 */
export function dropText(move: MealMove<{ date: IsoDate; meal: Meal; name: string }>): string {
  switch (move.kind) {
    case "move":
      return "Hierher verschieben";
    case "swap":
      return `Tauscht mit ${move.other.name}`;
    case "refused":
      return leftoversFirstText(move.leftovers, move.source);
    case "stay":
      return "";
  }
}

/** What a meal without a recipe says on the plan. */
export function slotText(slot: Exclude<PlanSlot, { kind: "recipes" }>): string {
  switch (slot.kind) {
    case "free_text":
    case "away":
      return slot.label;
    case "leftovers":
      return "Reste";
    case "skipped":
      return "Keiner daheim";
  }
}

/** What a meal holds, in words: "Linsensuppe + Dinkelbaguette", "Vesper". */
export function mealText(slot: PlanSlot, titleOf: (id: string) => string | undefined): string {
  return slot.kind === "recipes"
    ? [
        ...slot.items.map((item) => titleOf(item.recipeId) ?? "Rezept"),
        ...(slot.foods ?? []).map(foodText),
      ].join(" + ")
    : slotText(slot);
}
