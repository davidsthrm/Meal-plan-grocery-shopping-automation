import Link from "next/link";
import type { ReactNode } from "react";
import {
  CalendarIcon,
  ChartIcon,
  GoalIcon,
  MoveIcon,
  PrinterIcon,
  TrashIcon,
} from "@/components/icons";
import { PdfLink } from "@/components/pdf-link";
import { SheetHoles } from "@/components/sheet-holes";
import { SubmitButton } from "@/components/submit-button";
import {
  addDays,
  daysFromToday,
  hasWeekBefore,
  mondayOf,
  weekDates,
  weekdayLong,
  weekdayShort,
  weekRange,
  weekShown,
  type IsoDate,
} from "@/domain/dates";
import { openingWeek } from "@/domain/planned";
import {
  contentOf,
  cookedServings,
  MEALS_WITHOUT_RECIPE,
  weekStrip,
  type Meal,
  type PlanSlot,
} from "@/domain/plan";
import { weekBalance } from "@/domain/recommend/balance";
import { ListMemory } from "@/components/list-return";
import { fromPlan } from "@/lib/origin";
import { MEAL_NAME, MEAL_WORD, recipeTone, slotText } from "@/lib/plan-text";
import { today } from "@/lib/today";
import { BACK, FORWARD } from "@/lib/transitions";
import type { Household } from "@/server/auth";
import { loadLibrary } from "@/server/library";
import { loadExtras, loadWeek } from "@/server/planning/week";
import { createSessionClient } from "@/server/supabase/server";
import { clearSlot, markSlot } from "./actions";
import { PenFold } from "./meal-pen";
import { MealSection, MealUndoBar } from "./meal-undo";
import { MoveMeal } from "./move-meal";
import { SheetButton } from "./sheet-button";
import { Balance, gridMeals, hasToday, SlotName, Today } from "./week-parts";

/**
 * The week on a phone: what there is today, large, and the week as a plain list on the pad.
 * The week is planned on the iPad and the laptop; a phone reads it and changes today's meals,
 * as plans change at five in the afternoon when nobody sits at the iPad (decided on 25
 * November 2026, the screen picked from drafts on 29 November 2026). Nothing that only
 * planning needs is read: no suggestions, no wishes, no history.
 */
export async function PhoneWeek({
  household,
  asked,
}: {
  household: Household;
  /** The week in the address, if one was asked for. */
  asked: string | undefined;
}) {
  const now = today();
  const db = await createSessionClient();
  // Titles and kinds of the dishes: the library is kept for the household between requests.
  const libraryRead = loadLibrary(db, household);
  const running = mondayOf(now);
  // Leftovers of today's meal may be eaten in the next week: "Widerrufen" gives them back.
  const [runningSlots, followingSlots] = await Promise.all([
    loadWeek(db, running),
    loadWeek(db, addDays(running, 7)),
  ]);
  const thisWeek = openingWeek(now, runningSlots);
  const week = weekShown(asked, thisWeek, household.firstWeek);
  const [library, slots, extras] = await Promise.all([
    libraryRead,
    week === running
      ? runningSlots
      : week === addDays(running, 7)
        ? followingSlots
        : loadWeek(db, week),
    loadExtras(db, week),
  ]);
  const recipeOf = new Map(library.recipes.map((recipe) => [recipe.id, recipe]));
  const balance = weekBalance(slots, (id) => recipeOf.get(id), household.targets);
  // The same rule as on the iPad: on the week that is running and on the week the planner
  // opens on, once something is planned for today or the weekend.
  const showToday = (week === running || week === thisWeek) && hasToday(runningSlots, now);

  const moves = gridMeals(runningSlots, recipeOf);
  // Today's meal changed in place: what it is instead, another day, or nothing.
  const change = (meal: Meal, slot: PlanSlot | undefined, name: ReactNode, held: ReactNode) => {
    const what = `${weekdayLong(now)} ${MEAL_NAME[meal]}`;
    const where = (
      <>
        <input type="hidden" name="week" value={running} />
        <input type="hidden" name="date" value={now} />
        <input type="hidden" name="meal" value={meal} />
      </>
    );
    const leftovers = [...runningSlots, ...followingSlots]
      .filter((other) => other.kind === "leftovers" && slot && other.ofSlotId === slot.id)
      .map((on) => `${on.date}.${on.meal}`);
    return (
      <MealSection
        label={what}
        className="min-w-0"
        week={running}
        date={now}
        meal={meal}
        said={`${weekdayShort(now)} ${MEAL_NAME[meal]}`}
        was={slot ? contentOf(slot) : null}
        leftovers={leftovers}
      >
        {/* "Ändern" beside the meal's name, not beside its dish: today's dishes need the
            whole width of a phone at their size. Drawn into the line, so that it does not
            push the dish down. */}
        <div className="-my-2 flex items-center justify-between gap-3">
          {name}
          <SheetButton label="Ändern" title={what} name={`${what} ändern`}>
            {/* As on the page that plans a meal: coffee has none of these, and does not move. */}
            {meal !== "coffee" &&
              MEALS_WITHOUT_RECIPE.map((option) => (
                <form key={option.label} action={markSlot}>
                  {where}
                  <input type="hidden" name="kind" value={option.kind} />
                  <input type="hidden" name="label" value={option.label} />
                  <SubmitButton className="pen-row">{option.label}</SubmitButton>
                </form>
              ))}
            {slot && meal !== "coffee" && (
              <PenFold icon={<MoveIcon />} label="Auf einen anderen Tag">
                <MoveMeal
                  week={running}
                  date={now}
                  meal={meal}
                  days={weekDates(running)}
                  meals={moves}
                />
              </PenFold>
            )}
            {slot && (
              <form action={clearSlot} data-does="clear">
                {where}
                <SubmitButton className="pen-row text-danger">
                  <TrashIcon />
                  Entfernen
                </SubmitButton>
              </form>
            )}
          </SheetButton>
        </div>
        {held}
      </MealSection>
    );
  };

  const strip = new Map(weekStrip(week, slots, null).map((day) => [day.date, day.meals]));
  // In the running week the pad starts with today; the days that are over go to its foot.
  const { ahead, past } = daysFromToday(week, now);
  const day = (date: IsoDate, over: boolean) => (
    <li key={date} id={`tag-${date}`} className="week-line scroll-mt-4">
      <h2 className="week-line-day">
        <b className={over ? "text-muted" : ""}>{weekdayShort(date)}</b>
        <span>{Number(date.slice(8))}.</span>
      </h2>
      <div className="min-w-0">
        {(strip.get(date) ?? []).map(({ meal, slot }) => (
          <div key={meal} className="week-line-meal">
            <span className="week-line-label">{MEAL_WORD[meal]}</span>
            {slot?.kind === "recipes" ? (
              <div className="min-w-0">
                {slot.items.map((item) => {
                  const recipe = recipeOf.get(item.recipeId);
                  // The recipe's page starts with as much as the meal cooks, as from the iPad.
                  const cooked = cookedServings(
                    item.servings,
                    slot.extra,
                    (recipe?.servings?.unit ?? null) === null,
                  );
                  return (
                    <Link
                      key={item.recipeId}
                      href={`/rezepte/${item.recipeId}${fromPlan(week, date, cooked)}`}
                      prefetch
                      transitionTypes={[FORWARD]}
                      className="week-line-dish"
                    >
                      <span
                        aria-hidden
                        className={`dot dot-first ${(recipe && recipeTone(recipe)?.className) || "kind-none"}`}
                      />
                      <span className="dish-name min-w-0">{recipe?.title ?? "Rezept"}</span>
                    </Link>
                  );
                })}
              </div>
            ) : slot ? (
              <SlotName size="text-base" className="font-bold">
                {slotText(slot)}
              </SlotName>
            ) : (
              <p className="text-muted">offen</p>
            )}
          </div>
        ))}
      </div>
    </li>
  );

  return (
    <div className="mx-auto max-w-5xl">
      {/* Back from a recipe, the week stands where it was left. */}
      <ListMemory />
      <MealUndoBar />
      {showToday && (
        <Today
          now={now}
          week={week}
          slots={runningSlots}
          recipeOf={recipeOf}
          dated
          phone
          change={change}
        />
      )}

      <div className={`flex items-center justify-between gap-3 ${showToday ? "mt-7" : ""}`}>
        {/* Across two months the week breaks at the dash, never inside a day. */}
        <h1 className="min-w-0 text-lg leading-snug font-bold tracking-tight">
          <span className="eyebrow block">Wochenplan</span>
          {weekRange(week).replace(/\. /g, ".\u00a0")}
        </h1>
        <SheetButton label="Mehr" title="Mehr zur Woche">
          <Balance lines={balance} className="mx-3 mb-3" />
          <Link href="/woche/ziele" className="pen-row">
            <GoalIcon />
            Ziele der Woche
          </Link>
          <Link href="/woche/statistik" transitionTypes={[FORWARD]} className="pen-row">
            <ChartIcon />
            Statistik
          </Link>
          <Link href={`/woche/verlauf?w=${week}`} transitionTypes={[FORWARD]} className="pen-row">
            <CalendarIcon />
            Alle Wochen
          </Link>
          {/* The plan's PDF, as "Drucken" on the iPad: shared from the installed app. */}
          {slots.length + extras.length > 0 && (
            <PdfLink
              href={`/woche/pdf?w=${week}`}
              name={`Wochenplan ${weekRange(week)}`}
              target="_blank"
              rel="noreferrer"
              className="pen-row"
            >
              <PrinterIcon />
              <span>Drucken</span>
            </PdfLink>
          )}
          {extras.length > 0 && (
            <p className="mx-3 mt-2 text-sm">
              <span className="text-muted">Außerdem: </span>
              {extras.map((extra) => recipeOf.get(extra.recipeId)?.title ?? "Rezept").join(", ")}
            </p>
          )}
          <p className="mx-3 mt-3 border-t border-line pt-3 text-sm text-muted">
            Geplant wird am iPad oder Laptop.
          </p>
        </SheetButton>
      </div>

      <div className="sheet mt-3">
        <SheetHoles />
        <ol className="relative divide-y divide-rule">
          {ahead.map((date) => day(date, false))}
          {past.length > 0 && (
            <li className="px-4 pt-4 pb-1" aria-hidden>
              <span className="eyebrow">Vorbei</span>
            </li>
          )}
          {past.map((date) => day(date, true))}
        </ol>
      </div>

      <nav aria-label="Woche wechseln" className="mt-4 flex items-center justify-between gap-3">
        {/* Not before the week the household started with the app. */}
        {hasWeekBefore(week, household.firstWeek) ? (
          <Link
            href={`/woche?w=${addDays(week, -7)}`}
            prefetch
            transitionTypes={[BACK]}
            className="link inline-flex min-h-11 items-center"
            aria-label="Vorige Woche"
          >
            ← Vorige Woche
          </Link>
        ) : (
          <a
            aria-disabled="true"
            aria-label="Vorige Woche"
            className="link inline-flex min-h-11 items-center opacity-30"
          >
            ← Vorige Woche
          </a>
        )}
        <Link
          href={`/woche?w=${addDays(week, 7)}`}
          prefetch
          transitionTypes={[FORWARD]}
          className="link inline-flex min-h-11 items-center"
          aria-label="Nächste Woche"
        >
          Nächste Woche →
        </Link>
      </nav>
    </div>
  );
}
