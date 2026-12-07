import Link from "next/link";
import type { ReactNode } from "react";
import { addDays, dayAndMonth, mondayOf, weekdayLong, type IsoDate } from "@/domain/dates";
import type { RecipeSummary } from "@/domain/library/summary";
import { cookedServings, mealsOf, needsRecipe, type Meal, type PlanSlot } from "@/domain/plan";
import { progress, type BalanceLine } from "@/domain/recommend/balance";
import { foodText } from "@/domain/vesper";
import { addRecipeFor, fromPlan } from "@/lib/origin";
import {
  GROUP_NAME,
  MEAL_NAME,
  MEAL_WORD,
  recipeTone,
  slotText,
  targetText,
} from "@/lib/plan-text";
import { FORWARD } from "@/lib/transitions";
import type { GridMeal } from "./move-meal";

// What the week page draws on every device: the card of today, a dish's name and the week's
// count. The phone's week (`phone-week.tsx`) and the week to plan on (`page.tsx`) share them.

/**
 * What there is to eat today, and what the weekend holds: the two things anyone in the
 * household asks of a week that is running.
 */
/** The days `Today` speaks of: today, and what is still to come of the weekend. */
function todayAndWeekend(now: IsoDate): IsoDate[] {
  const monday = mondayOf(now);
  return [now, ...[addDays(monday, 5), addDays(monday, 6)].filter((date) => date > now)];
}

/** Whether there is anything planned for today or the weekend to show. */
export function hasToday(slots: readonly PlanSlot[], now: IsoDate): boolean {
  return todayAndWeekend(now).some((date) => slots.some((slot) => slot.date === date));
}

/** What a meal holds, as words: "Lachs mit Dill und Dinkelbaguette", "Vesper", "noch offen". */
function slotSaid(slot: PlanSlot | undefined, recipeOf: ReadonlyMap<string, RecipeSummary>) {
  if (!slot) return "noch offen";
  if (slot.kind !== "recipes") return slotText(slot);
  return [
    ...slot.items.map((item) => recipeOf.get(item.recipeId)?.title ?? "Rezept"),
    ...(slot.foods ?? []).map(foodText),
  ].join(" und ");
}

/** Today's dishes on a phone's week: large, bold and close together. */
const TODAY_ON_PHONE = "text-2xl leading-[1.15]! tracking-[-0.015em] [&_a]:font-bold";

/**
 * Today's meals, and below them Saturday and Sunday in two plain columns, each meal on a
 * line of its own with the dot of its kind: the weekend was one grey sentence the household
 * did not read (October 2026). Today's dishes are named at 19px, the strongest thing on the page
 * after the greeting (`.today-card`, 23 November 2026).
 */
export function Today({
  now,
  week,
  slots,
  recipeOf,
  dated,
  phone = false,
  change,
  cooking = null,
}: {
  now: IsoDate;
  /** The week the page shows, which the recipes named here lead back to. */
  week: IsoDate;
  slots: PlanSlot[];
  recipeOf: ReadonlyMap<string, RecipeSummary>;
  /** Whether the card says the date: not where the greeting above already does. */
  dated: boolean;
  /**
   * Drawn for a phone's week: the date small beside "Heute", the meals by their short name
   * and today's dishes large, the first thing the screen shows (picked from drafts on 29
   * November 2026).
   */
  phone?: boolean;
  /**
   * Draws each of today's meals from its name and what it holds, to change it there:
   * "Ändern" on a phone.
   */
  change?: (meal: Meal, slot: PlanSlot | undefined, name: ReactNode, held: ReactNode) => ReactNode;
  /** Today's meal that comes next, where it is cooked from one recipe with steps. */
  cooking?: Meal | null;
}) {
  const monday = mondayOf(now);
  const weekend = todayAndWeekend(now).slice(1);
  const at = (date: IsoDate, meal: Meal) =>
    slots.find((slot) => slot.date === date && slot.meal === meal);
  // Coffee on Sunday is said only when there is some.
  const mealsOn = (date: IsoDate) =>
    mealsOf(date).filter((meal) => meal !== "coffee" || at(date, meal));
  const meal = (date: IsoDate, which: Meal, size: string) => {
    const slot = at(date, which);
    const name = <p className="eyebrow">{(phone ? MEAL_WORD : MEAL_NAME)[which]}</p>;
    const held =
      slot?.kind === "recipes" ? (
        <ul className="mt-0.5 space-y-1">
          {slot.items.map((item) => {
            const recipe = recipeOf.get(item.recipeId);
            const title = (
              <KindTitle
                recipe={recipe}
                id={item.recipeId}
                week={week}
                day={date}
                size={size}
                servings={{ planned: item.servings, extra: slot.extra }}
              />
            );
            if (date !== now || which !== cooking) return <li key={item.recipeId}>{title}</li>;
            // The meal that comes next: its cooking view, for as many as it is planned for.
            // Beside the dish, and under it where the card is too narrow for both. Green words
            // on the green's pastel: the screen's one green button stays "Speichern".
            const cooked = cookedServings(
              item.servings,
              slot.extra,
              (recipe?.servings?.unit ?? null) === null,
            );
            return (
              <li
                key={item.recipeId}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
              >
                <div className="min-w-0 flex-[1_1_9rem]">{title}</div>
                <Link
                  href={`/rezepte/${item.recipeId}${fromPlan(week, date, cooked)}#kochen`}
                  prefetch
                  transitionTypes={[FORWARD]}
                  className="btn shrink-0 bg-accent-soft text-accent"
                  aria-label={`${recipe?.title ?? "Rezept"} kochen`}
                >
                  Kochen
                </Link>
              </li>
            );
          })}
          {(slot.foods?.length ?? 0) > 0 && (
            <li className="text-sm">
              <span className="text-muted">Dazu: </span>
              {slot.foods?.map(foodText).join(", ")}
            </li>
          )}
        </ul>
      ) : slot ? (
        <SlotName size={size} className="font-semibold">
          {slotSaid(slot, recipeOf)}
        </SlotName>
      ) : (
        <p className="text-muted">{slotSaid(slot, recipeOf)}</p>
      );
    return (
      <li key={which} className="min-w-0">
        {change && date === now ? (
          change(which, slot, name, held)
        ) : (
          <>
            {name}
            {held}
          </>
        )}
      </li>
    );
  };

  return (
    <section
      aria-label="Heute"
      className={`card today-card px-4 py-3.5 sm:px-5 ${phone ? "today-phone" : ""}`}
    >
      <h2 className="text-lg font-bold tracking-tight">
        {phone ? (
          <>
            Heute
            <span className="ml-2.5 text-sm font-medium tracking-normal text-muted">
              {weekdayLong(now)}, {dayAndMonth(now)}
            </span>
          </>
        ) : dated ? (
          <>
            Heute, {weekdayLong(now)}
            <span className="font-normal text-muted"> · {dayAndMonth(now)}</span>
          </>
        ) : (
          "Heute"
        )}
      </h2>
      {/* On a phone today's dishes stand one under the other, each on a whole line at 19px
          and breaking between its words only: side by side, a column of 125 to 150px cut
          "Kartoffelsupp|e" (audit, 24 November 2026). From sm on they stand side by side. */}
      <ul
        className={`grid gap-x-4 sm:grid-cols-2 max-sm:[&_a]:hyphens-manual ${phone ? "mt-3 gap-y-3.5" : "mt-1.5 gap-y-2.5"}`}
      >
        {mealsOn(now).map((which) => meal(now, which, phone ? TODAY_ON_PHONE : "text-lg"))}
      </ul>
      {weekend.length > 0 && (
        // On the board the weekend stands in its own columns beside today's.
        <section aria-label="Am Wochenende" className="mt-3.5 lg:hidden">
          <h3 className="eyebrow">Am Wochenende</h3>
          <div className="weekend-days mt-1.5">
            {weekend.map((date) => (
              <div key={date} className="weekend-day">
                <Link href={`/woche?w=${monday}#tag-${date}`} className="font-bold tracking-tight">
                  {weekdayLong(date)}
                </Link>
                <ul className="mt-1 space-y-1.5">
                  {mealsOn(date).map((which) => meal(date, which, "text-sm"))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

/**
 * The size of a dish's name on the week: the name size of the scale where there is room, the
 * text size on a phone, where beside the stepper a name at 19px broke into syllables
 * ("Cur-rysahne", 22 November 2026).
 */
const DISH_SIZE = "text-base sm:text-lg";

/**
 * The fill of a planned meal: the green's pastel once it is complete, the amber's while a
 * typed dish still has no recipe (`needsRecipe`). An open meal stays paper. Decided on 7
 * December 2026: it was not visible which meals were still open, and a typed meal's
 * ingredients are missing from the list.
 */
export function mealFill(slot: PlanSlot | null | undefined): string {
  return !slot ? "" : needsRecipe(slot) ? "meal-no-recipe" : "meal-complete";
}

/**
 * Says that a typed meal has no recipe yet, with "+ Rezept" beside it: the recipe added
 * takes the place of the words, as the pane's "Rezept hinzufügen" does. On the board the
 * short form, "⚠ Kein Rezept"; a screen reader hears the sentence there too. The link lies
 * above the meal's pen (`.recipe-add`), not inside it: a tap on it adds the recipe, a tap
 * elsewhere on the meal opens its pane (7 December 2026).
 */
export function RecipeMissing({ date, meal, what }: { date: IsoDate; meal: Meal; what: string }) {
  return (
    <div className="recipe-missing">
      <p>
        <span className="lg:sr-only">Achtung: Noch kein Rezept vorhanden</span>
        <span aria-hidden className="max-lg:hidden">
          ⚠ Kein Rezept
        </span>
      </p>
      <Link
        href={addRecipeFor(date, meal)}
        className="recipe-add"
        aria-label={`${what}: Rezept hinzufügen`}
      >
        + Rezept
      </Link>
    </div>
  );
}

/**
 * A meal without a recipe ("Vesper", leftovers, a meal away) with the grey dot of no kind in
 * front, so that it lines up with the names of dishes.
 */
export function SlotName({
  size = DISH_SIZE,
  className = "",
  children,
}: {
  /** The size of its words: smaller in a card of the weekend, larger for today. */
  size?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <p className={`flex items-start gap-2 ${size} leading-snug ${className}`}>
      <span aria-hidden className="dot dot-first kind-none" />
      <span className="dish-name min-w-0">{children}</span>
    </p>
  );
}

/**
 * A recipe's title as a link to it, with the dot of its kind in front. Pictograms on their
 * pastel are for the recipe cards and the shopping notes: on the week they made every row a
 * row of tiles (22 November 2026).
 */
export function KindTitle({
  recipe,
  id,
  week,
  day,
  size = DISH_SIZE,
  servings,
  plain = false,
}: {
  recipe: RecipeSummary | undefined;
  id: string;
  /** The week of the plan the title stands on: the recipe's page leads back to it. */
  week: IsoDate;
  /** The day it stands on, where the way back lands when it cannot step back. */
  day?: IsoDate;
  /** The size of its words: smaller in a card of the weekend, larger for today. */
  size?: string;
  /**
   * The meal's servings and its extra portions: the recipe's page starts with as much as the
   * meal cooks.
   */
  servings?: { planned: number; extra?: number };
  /** Its name only, no link: the meal on an iPad or a laptop is its pen as a whole. */
  plain?: boolean;
}) {
  const cooked =
    servings &&
    cookedServings(servings.planned, servings.extra, (recipe?.servings?.unit ?? null) === null);
  return (
    <span className={`flex items-start gap-2 leading-snug ${size}`}>
      <span
        aria-hidden
        className={`dot dot-first ${(recipe && recipeTone(recipe)?.className) || "kind-none"}`}
      />
      {plain ? (
        <span className="dish-name min-w-0 font-semibold">{recipe?.title ?? "Rezept"}</span>
      ) : (
        <Link
          href={`/rezepte/${id}${fromPlan(week, day, cooked)}`}
          prefetch
          transitionTypes={[FORWARD]}
          className="dish-name min-w-0 font-semibold decoration-line underline-offset-4 hover:underline"
        >
          {recipe?.title ?? "Rezept"}
        </Link>
      )}
    </span>
  );
}

/** The week counted: how many meals of each kind, against what the household aims for. */
export function Balance({
  lines,
  className = "mt-4",
}: {
  lines: BalanceLine[];
  className?: string;
}) {
  return (
    // One quiet row of counts, each kind a small dot in its colour, and the goal beside it:
    // four pastel tiles were the loudest thing on the page (22 November 2026). The row is the
    // way to the goals: "Ziele ändern" below it took a row of its own on a phone.
    <Link
      href="/woche/ziele"
      aria-label="Ziele ändern"
      className={`balance-link block ${className}`}
    >
      <ul aria-label="Ausgewogenheit der Woche" className="balance-row">
        {lines.map((line) => (
          <li
            key={line.group}
            className={`kind-${line.group}`}
            data-over={progress(line)?.over || undefined}
          >
            <span className="dot" aria-hidden />
            <span className="font-bold tabular-nums">{line.count}</span>
            <span>{GROUP_NAME[line.group]}</span>
            <span className="text-xs text-muted">{targetText(line)}</span>
          </li>
        ))}
      </ul>
    </Link>
  );
}

/** Every meal of a week in a word, for the grid of "Auf einen anderen Tag". */
export function gridMeals(
  slots: readonly PlanSlot[],
  recipeOf: ReadonlyMap<string, RecipeSummary>,
): GridMeal[] {
  return slots.map((slot) => ({
    id: slot.id,
    date: slot.date,
    meal: slot.meal,
    kind: slot.kind,
    ofSlotId: slot.kind === "leftovers" ? slot.ofSlotId : null,
    name:
      slot.kind === "recipes"
        ? (recipeOf.get(slot.items[0]?.recipeId ?? "")?.title ?? "Rezept")
        : slotText(slot),
  }));
}
