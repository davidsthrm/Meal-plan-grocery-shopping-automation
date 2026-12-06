import Link from "next/link";
import {
  ArrowIcon,
  BookIcon,
  ListIcon,
  MoveIcon,
  PersonIcon,
  PlusIcon,
  StackIcon,
  TrashIcon,
} from "@/components/icons";
import { ServingsStepper } from "@/components/servings-stepper";
import { SubmitButton } from "@/components/submit-button";
import { weekDates, type IsoDate } from "@/domain/dates";
import { cookedServings, type Meal, type PlanSlot } from "@/domain/plan";
import type { RecipeSummary } from "@/domain/library/summary";
import { fromPlan } from "@/lib/origin";
import { FORWARD } from "@/lib/transitions";
import { changeServings, clearSlot } from "./actions";
import { CookMore, ExtraPortions } from "./cook-more";
import { PenFold } from "./meal-pen";
import { MoveMeal, type GridMeal } from "./move-meal";

/**
 * What a planned meal's pen holds, each a row of its sheet: how many it is for, cooking it,
 * another dish or something with it, its foods, cooking more for leftovers, another day, and
 * removing it. The same on a phone, an iPad and a laptop: a phone plans too, when the iPad is
 * out of reach (30 November 2026). On an iPad and a laptop they are the meal's pane.
 */
export function MealRows({
  week,
  date,
  meal,
  slot,
  recipeOf,
  servings,
  later,
  leftoversOn,
  moves,
  what,
  choose,
}: {
  week: IsoDate;
  date: IsoDate;
  meal: Meal;
  slot: PlanSlot;
  recipeOf: ReadonlyMap<string, RecipeSummary>;
  /** How many persons the household cooks for. */
  servings: number;
  /** The open meals after this one where leftovers can go. */
  later: { date: IsoDate; meal: Meal }[];
  /** For a meal cooked for leftovers: the meals they are eaten at, where planned. */
  leftoversOn: { date: IsoDate; meal: Meal }[];
  /** Every meal of the week, for "Auf einen anderen Tag". */
  moves: GridMeal[];
  /** The meal in words: "Montag Abend". */
  what: string;
  /**
   * On an iPad and a laptop, where another dish is chosen: in the meal's pane, which stays
   * open (6 December 2026). Without it, the chooser's page.
   */
  choose?: (mode: "replace" | "add") => string;
}) {
  const where = (
    <>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="meal" value={meal} />
    </>
  );
  const chooseHref = (mode: "replace" | "add") =>
    choose?.(mode) ?? `/woche/auswahl?w=${week}&d=${date}&m=${meal}&modus=${mode}`;
  // In the pane the page comes back with the chooser where the rows were.
  const inPane = choose ? { scroll: false, "data-keep-open": true } : {};
  // "Mehr kochen" for a meal cooked for persons that has no extra portions yet.
  const canCookMore =
    slot.kind === "recipes" &&
    !(slot.extra ?? 0) &&
    slot.items.some((item) => !recipeOf.get(item.recipeId)?.servings?.unit);
  const items = slot.kind === "recipes" ? slot.items : [];

  return (
    <>
      {items.length > 0 && (
        <div className="pen-row-block">
          <PersonIcon />
          <ul className="min-w-0 flex-1 space-y-2">
            {items.map((item) => {
              const recipe = recipeOf.get(item.recipeId);
              return (
                <li key={item.recipeId} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {items.length > 1
                      ? (recipe?.title ?? "Rezept")
                      : recipe?.servings?.unit
                        ? "Menge"
                        : "Personen"}
                  </span>
                  <ServingsStepper
                    action={changeServings}
                    fields={{ week, date, meal, recipe: item.recipeId }}
                    servings={item.servings}
                    unit={recipe?.servings?.unit ?? null}
                    title={recipe?.title ?? "dem Rezept"}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {/*
       * The recipe, and its cooking view, for as many as the meal cooks, extra portions
       * included. Back from either, the week opens with this sheet again, not Rezepte
       * (`data-keep-open`, 30 November 2026).
       */}
      {items.map((item) => {
        const recipe = recipeOf.get(item.recipeId);
        const unitless = (recipe?.servings?.unit ?? null) === null;
        const cooked = cookedServings(
          item.servings,
          slot.kind === "recipes" ? slot.extra : undefined,
          unitless,
        );
        return (
          <Link
            key={`${item.recipeId}-rezept`}
            href={`/rezepte/${item.recipeId}${fromPlan(week, date, cooked)}`}
            transitionTypes={[FORWARD]}
            className="pen-row"
            data-keep-open
          >
            <BookIcon />
            {items.length > 1 ? (recipe?.title ?? "Rezept") : "Rezept ansehen"}
          </Link>
        );
      })}
      {items.map((item) => {
        const recipe = recipeOf.get(item.recipeId);
        const unitless = (recipe?.servings?.unit ?? null) === null;
        const cooked = cookedServings(
          item.servings,
          slot.kind === "recipes" ? slot.extra : undefined,
          unitless,
        );
        return (
          <Link
            key={item.recipeId}
            href={`/rezepte/${item.recipeId}${fromPlan(week, date, cooked)}#kochen`}
            transitionTypes={[FORWARD]}
            className="pen-row"
            data-keep-open
            aria-label={`${recipe?.title ?? "Rezept"} kochen`}
          >
            <ArrowIcon />
            {items.length > 1 ? `${recipe?.title ?? "Rezept"} kochen` : "Kochen"}
          </Link>
        );
      })}
      <Link href={chooseHref("replace")} className="pen-row" {...inPane}>
        <BookIcon />
        Anderes Gericht
      </Link>
      {slot.kind === "recipes" && (
        <Link href={chooseHref("add")} className="pen-row" {...inPane}>
          <PlusIcon />
          Etwas dazu
        </Link>
      )}
      {(slot.kind === "free_text" ||
        (slot.kind === "recipes" && (slot.foods?.length ?? 0) > 0)) && (
        <Link href={`/woche/lebensmittel?w=${week}&d=${date}&m=${meal}`} className="pen-row">
          <ListIcon />
          Lebensmittel
        </Link>
      )}
      {slot.kind === "recipes" && (slot.extra ?? 0) > 0 && (
        <div className="pen-row-block">
          <StackIcon />
          <ExtraPortions
            week={week}
            date={date}
            meal={meal}
            extra={slot.extra ?? 0}
            leftoversOn={leftoversOn[0] ?? null}
            what={what}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1"
          />
        </div>
      )}
      {canCookMore && (
        <PenFold icon={<StackIcon />} label="Mehr kochen für Reste">
          <CookMore week={week} date={date} meal={meal} servings={servings} later={later} />
        </PenFold>
      )}
      {meal !== "coffee" && (
        <PenFold icon={<MoveIcon />} label="Auf einen anderen Tag">
          <MoveMeal week={week} date={date} meal={meal} days={weekDates(week)} meals={moves} />
        </PenFold>
      )}
      <form action={clearSlot} data-does="clear">
        {where}
        <SubmitButton className="pen-row text-danger">
          <TrashIcon />
          Entfernen
        </SubmitButton>
      </form>
    </>
  );
}
