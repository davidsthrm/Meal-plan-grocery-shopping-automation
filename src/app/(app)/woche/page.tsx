import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SegmentPill } from "@/components/segment-pill";
import { WeekDone } from "@/components/week-done";
import { BACK, FORWARD, SWAP } from "@/lib/transitions";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowIcon,
  BookIcon,
  CalendarIcon,
  CameraIcon,
  ChartIcon,
  DiceIcon,
  PenIcon,
  PlusIcon,
  PrinterIcon,
  TickIcon,
  WishIcon,
} from "@/components/icons";
import { ListMemory } from "@/components/list-return";
import { PdfLink } from "@/components/pdf-link";
import { ResetWeek } from "@/components/reset-week";
import { SheetHoles } from "@/components/sheet-holes";
import { ServingsStepper } from "@/components/servings-stepper";
import { SubmitButton } from "@/components/submit-button";
import {
  addDays,
  dayAndMonth,
  daysFromToday,
  isoWeekday,
  mondayOf,
  monthOfWeek,
  weekDates,
  weekdayLong,
  weekdayShort,
  weekRange,
  type IsoDate,
  hasWeekBefore,
  weekShown,
} from "@/domain/dates";
import {
  BY_KIND,
  groupRecipes,
  readWishGrouping,
  WISH_GROUPINGS,
  wishGrouping,
  type WishGrouping,
} from "@/domain/library/grouping";
import { EFFORT_NAME, type Effort, type TagGroup } from "@/domain/library/tags";
import { firstName, salutation } from "@/domain/family";
import type { RecipeSummary } from "@/domain/library/summary";
import { openingWeek } from "@/domain/planned";
import {
  contentOf,
  LEFTOVER_DAYS,
  mealsOf,
  MEALS,
  needsRecipe,
  nextOpenMeal,
  openMealsAfter,
  readMealPlace,
  slotKey,
  weekPlanned,
  type Meal,
  type PlanExtra,
  type PlanSlot,
} from "@/domain/plan";
import { weekBalance } from "@/domain/recommend/balance";
import {
  hintedMeals,
  suggest,
  suggestWeek,
  tagsOfWeek,
  varietyTags,
  type Suggestion,
} from "@/domain/recommend/suggest";
import { monthOf } from "@/domain/season/calendar";
import { readFilter } from "@/domain/library/filter";
import { foodText } from "@/domain/vesper";
import {
  kindGroupName,
  MEAL_NAME,
  mealPlaceText,
  mealText,
  recipeTone,
  plannedText,
  slotText,
  TARGETS_SEEN,
  whyText,
} from "@/lib/plan-text";
import { addRecipeFor, fromPlan } from "@/lib/origin";
import { hourNow, today } from "@/lib/today";
import { loadSelf, requireHousehold } from "@/server/auth";
import { loadLibrary, mealToCook } from "@/server/library";
import { loadSeasonalFoods, withSeason } from "@/server/season";
import { isSaved, loadExtras, loadHistory, loadWeek } from "@/server/planning/week";
import { createSessionClient } from "@/server/supabase/server";
import { onTablet } from "@/server/tablet";
import { ChooserPane } from "./chooser-pane";
import { ChooseHere, MealPen } from "./meal-pen";
import { MealRows } from "./meal-rows";
import { MealSection, MealUndoBar } from "./meal-undo";
import type { GridMeal } from "./move-meal";
import { PhoneWeek } from "./phone-week";
import {
  Balance,
  gridMeals,
  hasToday,
  KindTitle,
  mealFill,
  RecipeMissing,
  SlotName,
  Today,
} from "./week-parts";
import { SheetButton } from "./sheet-button";
import { WeekBoard } from "./week-board";
import {
  acceptSuggestions,
  changeExtraServings,
  needsNoRecipe,
  describeExtra,
  planExtra,
  planRecipe,
  resetWeekPlan,
  saveWeekPlan,
} from "./actions";

export const metadata: Metadata = { title: "Wochenplan" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** How many different suggestions a meal can be asked for before they come round again. */
const PROPOSALS = 12;

export default async function WeekPage(props: PageProps<"/woche">) {
  const params = await props.searchParams;
  const household = await requireHousehold();
  // Whoever opens the plan on a device for the first time is shown what the household aims
  // for in a week, and can change it: whoever made the household is asked, everyone else
  // is welcomed and shown what was set.
  if (!(await cookies()).has(TARGETS_SEEN)) {
    const me = await loadSelf();
    redirect(me.role === "admin" ? "/woche/ziele?start=1" : "/willkommen");
  }
  // A phone reads the week and changes today's meals; it is planned on the iPad and the
  // laptop. Nothing of the planning is read for it (decided on 25 November 2026).
  if (!(await onTablet())) return <PhoneWeek household={household} asked={one(params.w)} />;
  const now = today();
  const db = await createSessionClient();
  // The library does not depend on the week: it is read while the week is found.
  const libraryRead = loadLibrary(db, household);
  // What each recipe is made with that has a season: suggestions weigh the week's month.
  const seasonalRead = loadSeasonalFoods(db, household);
  // The running week decides which week the planner opens on, and what there is today.
  const running = mondayOf(now);
  const runningSlots = await loadWeek(db, running);
  const thisWeek = openingWeek(now, runningSlots);
  const week = weekShown(one(params.w), thisWeek, household.firstWeek);
  // The meal someone asked a suggestion for, and how often they asked for another one.
  const askedFor = one(params.frage) ?? "";
  const draw = Math.max(0, Math.floor(Number(one(params.v)) || 0));
  const placingId = one(params.rezept) ?? null;

  const [library, seasonal, slots, nextSlots, history, extras, saved, self, cooking] =
    await Promise.all([
      libraryRead,
      seasonalRead,
      // The running week was read already.
      week === running ? runningSlots : loadWeek(db, week),
      // Leftovers of Sunday's dinner can be eaten in the next week.
      loadWeek(db, addDays(week, 7)),
      loadHistory(db, week),
      loadExtras(db, week),
      isSaved(db, week),
      loadSelf(),
      // "Kochen" on the card "Heute", for the meal that comes next.
      mealToCook(db, runningSlots, now, hourNow()),
    ]);
  // Whoever opens the plan is greeted by the name they gave themselves, if they gave one.
  const greeting = firstName(self.name);
  const recipeOf = new Map(library.recipes.map((recipe) => [recipe.id, recipe]));
  const placing = placingId ? (recipeOf.get(placingId) ?? null) : null;
  // The second view of a week: what it needs outside its meals.
  const showExtras = one(params.t) === "extra" && !placing;
  const slotAt = (date: IsoDate, meal: Meal) =>
    slots.find((slot) => slot.date === date && slot.meal === meal);
  // The open meals in the days after a meal: where its leftovers can go.
  const taken = new Set([...slots, ...nextSlots].map((slot) => slotKey(slot.date, slot.meal)));
  const laterMeals = (date: IsoDate, meal: Meal) =>
    openMealsAfter({ date, meal }, taken, addDays(date, LEFTOVER_DAYS));
  // A meal cooked for leftovers says on which meal they are eaten: mostly one, more where
  // "Mehr kochen" was used again once its extra portions were back to none.
  const leftoversOn = (slot: PlanSlot | undefined) =>
    [...slots, ...nextSlots]
      .filter((other) => other.kind === "leftovers" && slot && other.ofSlotId === slot.id)
      .map((on) => ({ date: on.date, meal: on.meal }));
  // Leftovers say which meal they are from, where it is in this week.
  const leftoversOf = (slot: PlanSlot | undefined) => {
    const from =
      slot?.kind === "leftovers" && slot.ofSlotId
        ? slots.find((other) => other.id === slot.ofSlotId)
        : undefined;
    return from ? `von ${weekdayShort(from.date)} ${MEAL_NAME[from.meal]}` : undefined;
  };

  // Every meal of the week in a word, for the grid of "Auf einen anderen Tag".
  const moves = gridMeals(slots, recipeOf);
  const balance = weekBalance(slots, (id) => recipeOf.get(id), household.targets);
  const days = weekDates(week);
  // In the running week the sheet starts with today; the days that are over go to its foot.
  const { ahead, past } = daysFromToday(week, now);
  // Nothing is suggested for meals that are over, and coffee on Sunday stays optional.
  const open = days
    .filter((date) => date >= now)
    .flatMap((date) => MEALS.filter((meal) => !slotAt(date, meal)).map((meal) => ({ date, meal })));
  const planned = new Set(
    slots.flatMap((slot) =>
      slot.kind === "recipes" ? slot.items.map((item) => item.recipeId) : [],
    ),
  );
  // The main ingredients and kinds of dish the week has: a second of them counts against.
  const variety = varietyTags(library.tagGroups);
  const context = {
    balance,
    planned,
    history,
    weekStart: week,
    seed: week,
    variety,
    usedTags: tagsOfWeek(
      [...planned].flatMap((id) => recipeOf.get(id) ?? []),
      variety,
    ),
  };
  // Suggestions weigh what is in season in the month the week counts for.
  const suggestable = withSeason(library.recipes, seasonal, monthOf(monthOfWeek(week)));
  // What would complete the week. Nothing of it is put on the plan unasked, and a plan the
  // household saved is done with suggestions.
  const picks = placing || showExtras || saved ? [] : suggestWeek(suggestable, open, context);
  const pickAt = (date: IsoDate, meal: Meal) =>
    picks.find((pick) => pick.date === date && pick.meal === meal)?.suggestion;
  // A few of them are offered in their meal: the ones with the most to say for them.
  const hinted = hintedMeals(picks, week);
  // The answer to "Was könnten wir kochen?": the pick for that meal first, then the next best
  // one each time another is asked for, and round again when the list is through.
  const question = open.find((slot) => `${slot.date}.${slot.meal}` === askedFor);
  let proposal: Suggestion | undefined;
  if (question && !placing && !showExtras) {
    const first = pickAt(question.date, question.meal);
    const ranked = suggest(
      suggestable,
      question,
      { ...context, seed: `${week}:${question.date}:${question.meal}` },
      PROPOSALS,
    ).filter((entry) => entry.recipe.id !== first?.recipe.id);
    const list = first ? [first, ...ranked] : ranked;
    proposal = list.length > 0 ? list[draw % list.length] : undefined;
  }
  // The meal whose pane chooses a recipe (`waehlen`), or, after a pick in an open meal's
  // pane (`weiter`), the next open meal of the week, with what was just picked.
  const justPicked = placing || showExtras ? null : readMealPlace(one(params.weiter), week);
  const choosing =
    placing || showExtras
      ? null
      : justPicked
        ? nextOpenMeal(justPicked, taken, addDays(week, 6))
        : readMealPlace(one(params.waehlen), week);
  const picked = justPicked && slotAt(justPicked.date, justPicked.meal);
  const chooser = choosing && (
    <ChooserPane
      household={household}
      week={week}
      date={choosing.date}
      meal={choosing.meal}
      mode={!justPicked && one(params.modus) === "add" ? "add" : "replace"}
      filter={justPicked ? readFilter({}) : readFilter(params)}
      done={
        picked && justPicked
          ? {
              text: `${weekdayLong(justPicked.date)} ${MEAL_NAME[justPicked.meal]}: ${mealText(picked, (id) => recipeOf.get(id)?.title)}`,
              foods:
                picked.kind === "free_text"
                  ? {
                      what: `${weekdayLong(justPicked.date)} ${MEAL_NAME[justPicked.meal]}`,
                      href: `/woche/lebensmittel?w=${week}&d=${justPicked.date}&m=${justPicked.meal}`,
                    }
                  : null,
            }
          : null
      }
    />
  );
  const wishes = library.recipes.filter(
    (recipe) => recipe.wanted && !context.planned.has(recipe.id),
  );

  const weekLink = (monday: IsoDate) =>
    `/woche?w=${monday}${placing ? `&rezept=${placing.id}` : ""}${showExtras ? "&t=extra" : ""}`;
  // "What is there to eat today?" is asked of the week that is running, and on the week the
  // planner opens on, which from Saturday on is the next one. Not on any other: tapping
  // forward to next week on a Tuesday showed the card again (audit, 24 November 2026).
  const showToday =
    (week === running || week === thisWeek) &&
    !placing &&
    !showExtras &&
    hasToday(runningSlots, now);

  // A day of the sheet with its meals. One that is over is said so and drawn quieter.
  const dayRow = (date: IsoDate, over: boolean) => (
    <li
      key={date}
      id={`tag-${date}`}
      data-weekday={isoWeekday(date)}
      // On the board each day is the column of its weekday, Monday first, whichever day
      // the sheet starts with below it.
      style={{ gridColumn: isoWeekday(date) }}
      className="week-day grid scroll-mt-4 gap-x-4 gap-y-2.5 px-4 py-3 sm:grid-cols-2 sm:px-5 sm:py-4"
    >
      {/* On an iPad upright the day stands above its meals: beside them, each meal had a
          third of the width and a long dish ran into its stepper. The gap clears the
          highlighter, which reaches past the name: "Heute" stood right against it. On the
          board it heads its column. */}
      <h2 className="flex items-baseline gap-3 sm:col-span-2 lg:col-span-1 lg:block">
        <span
          className={`text-lg font-bold tracking-tight ${date === now ? "marked" : ""} ${over ? "text-muted" : ""}`}
        >
          {weekdayLong(date)}
        </span>
        {date === now ? (
          <span className="text-sm font-semibold text-accent lg:mt-1 lg:block">Heute</span>
        ) : (
          <span className="text-sm text-muted lg:block">{dayAndMonth(date)}</span>
        )}
      </h2>
      {mealsOf(date).map((meal) => (
        <MealCell
          key={meal}
          week={week}
          date={date}
          meal={meal}
          slot={slotAt(date, meal)}
          proposal={question?.date === date && question.meal === meal ? proposal : undefined}
          hint={hinted.has(`${date}.${meal}`) ? pickAt(date, meal) : undefined}
          draw={draw}
          chooser={choosing?.date === date && choosing.meal === meal ? chooser : undefined}
          recipeOf={recipeOf}
          placing={placing}
          later={laterMeals(date, meal)}
          servings={household.defaultServings}
          leftoversOf={leftoversOf(slotAt(date, meal))}
          leftoversOn={leftoversOn(slotAt(date, meal))}
          moves={moves}
        />
      ))}
    </li>
  );

  const title = (
    <div className="week-title">
      {greeting ? (
        /*
         * A large title, as on the first screen of an app: the day small above it, the
         * greeting large with the name in the green of the logo, and the week below as
         * the heading of the page.
         */
        <>
          {/* On the board today's column says it, and the week has to fit the screen. */}
          <p className="font-medium text-muted lg:hidden">
            {weekdayLong(now)}, {dayAndMonth(now)}
          </p>
          <p className="greeting mt-1 lg:mt-0">
            {salutation(hourNow())}, <span className="text-accent">{greeting}</span>
          </p>
          <h1 className="mt-1.5 text-lg font-semibold tracking-tight text-muted">
            Wochenplan
            <span aria-hidden className="mx-2 text-line">
              ·
            </span>
            {/* A week across two months takes a second line on a phone: it breaks at the
                dash, never inside a day ("30. November – / 6. Dezember"). */}
            <span className="text-ink">{weekRange(week).replace(/\. /g, ".\u00a0")}</span>
          </h1>
        </>
      ) : (
        <>
          <p className="eyebrow">Wochenplan</p>
          <h1 className="title mt-1">{weekRange(week)}</h1>
        </>
      )}
    </div>
  );
  // Back, the running week and forward as one control; all weeks and the statistics next to
  // it, signs on a phone, so that the row stays one line on every week (22 November 2026).
  const weekNav = (
    <nav
      aria-label="Woche wechseln"
      className="week-nav flex items-center gap-1.5 max-sm:text-sm sm:gap-x-3 lg:gap-x-1.5"
    >
      <span className="capsule">
        {/* Not before the week the household started with the app. */}
        {hasWeekBefore(week, household.firstWeek) ? (
          <Link
            href={weekLink(addDays(week, -7))}
            prefetch
            transitionTypes={[BACK]}
            aria-label="Vorige Woche"
          >
            <ArrowIcon back />
          </Link>
        ) : (
          <a aria-disabled="true" aria-label="Vorige Woche" className="opacity-30">
            <ArrowIcon back />
          </a>
        )}
        {week !== thisWeek && (
          <Link
            href={weekLink(thisWeek)}
            prefetch
            transitionTypes={[thisWeek > week ? FORWARD : BACK]}
          >
            Aktuelle
          </Link>
        )}
        <Link
          href={weekLink(addDays(week, 7))}
          prefetch
          transitionTypes={[FORWARD]}
          aria-label="Nächste Woche"
        >
          <ArrowIcon />
        </Link>
      </span>
      <Link
        href={`/woche/verlauf?w=${week}`}
        transitionTypes={[FORWARD]}
        className="link inline-flex min-h-11 items-center gap-1.5 max-sm:px-3 lg:hidden"
        aria-label="Alle Wochen"
        title="Alle Wochen"
      >
        <CalendarIcon />
        <span className="max-sm:hidden lg:hidden">Alle Wochen</span>
      </Link>
      <Link
        href="/woche/statistik"
        transitionTypes={[FORWARD]}
        className="link inline-flex min-h-11 items-center gap-1.5 max-sm:px-3 lg:px-3"
        aria-label="Statistik"
        title="Statistik"
      >
        <ChartIcon />
        <span className="max-sm:hidden lg:hidden">Statistik</span>
      </Link>
    </nav>
  );

  return (
    // From 64rem on the parts above the plan stand in three rows beside "Heute", so that the
    // whole week fits the screen below them (`.week-page`).
    <div className="week-page mx-auto max-w-5xl">
      {/* Back from a recipe, the plan stands where it was left: at the meal being planned. */}
      <ListMemory />
      <MealUndoBar />
      {showToday ? (
        /*
         * Once something is planned for today or the weekend, it stands next to the greeting
         * like a widget on a large screen, and under it on a phone.
         */
        <div className="grid gap-x-10 gap-y-5 lg:contents">
          <div className="flex flex-col gap-4 lg:contents">
            {title}
            {weekNav}
          </div>
          <Today
            now={now}
            week={week}
            slots={runningSlots}
            recipeOf={recipeOf}
            dated={!greeting}
            cooking={cooking}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 lg:contents">
          {title}
          {weekNav}
        </div>
      )}

      <Balance lines={balance} className="week-balance mt-4 lg:mt-0" />
      {/* A week ahead planned to its last meal is celebrated, once. */}
      {week > running && (
        <WeekDone
          week={week}
          planned={weekPlanned(slots, week)}
          meals={slots.filter((slot) => slot.meal !== "coffee").length}
        />
      )}

      {placing ? (
        <div className="week-placing mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 lg:mt-0">
          <p>
            <span className="font-semibold">{placing.title}</span> einplanen: Mahlzeit wählen.
          </p>
          <span className="flex flex-wrap items-center gap-4">
            <form action={planExtra}>
              <input type="hidden" name="week" value={week} />
              <input type="hidden" name="recipe" value={placing.id} />
              <SubmitButton className="btn btn-small">Zu keiner Mahlzeit</SubmitButton>
            </form>
            <Link href={`/woche?w=${week}`} className="link min-h-11">
              Abbrechen
            </Link>
          </span>
        </div>
      ) : (
        /*
         * The two views of the week on the left; on the right what can be done with the
         * whole plan, saving it last. On a phone they wrap below the views.
         */
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 lg:contents">
          <nav aria-label="Ansicht" className="week-views segmented">
            <SegmentPill name="pill-woche" at={showExtras ? 1 : 0} of={2} />
            <Link
              href={`/woche?w=${week}`}
              transitionTypes={[SWAP]}
              className="segment"
              aria-current={showExtras ? undefined : "page"}
            >
              Mahlzeiten
            </Link>
            <Link
              href={`/woche?w=${week}&t=extra`}
              transitionTypes={[SWAP]}
              className="segment"
              aria-current={showExtras ? "page" : undefined}
            >
              Außerdem{extras.length > 0 ? ` (${extras.length})` : ""}
            </Link>
          </nav>
          {!showExtras && (
            /* One row at 375px too: the signs are round and as wide as a finger, the words
                hug theirs closer, and nothing stands between them (23 November 2026). */
            <div className="plan-actions flex flex-wrap items-center gap-1.5 sm:ml-auto sm:justify-end sm:gap-2">
              {picks.length > 0 && (
                <form action={acceptSuggestions}>
                  <input type="hidden" name="week" value={week} />
                  {picks.map((pick) => (
                    <input
                      key={`${pick.date}${pick.meal}`}
                      type="hidden"
                      name="pick"
                      value={`${pick.date}|${pick.meal}|${pick.suggestion.recipe.id}`}
                    />
                  ))}
                  <SubmitButton
                    className="btn btn-small max-sm:px-2 lg:px-2"
                    label="Plan vervollständigen"
                  >
                    <span className="sm:max-lg:hidden">Vervollständigen</span>
                    <span className="max-sm:hidden lg:hidden">Plan vervollständigen</span>
                  </SubmitButton>
                </form>
              )}
              {/* The plan to print and pin up: a PDF the size of a postcard. On a phone beside
                  "Vervollständigen" it is its sign alone, the word broke the row at 375px. */}
              {slots.length + extras.length > 0 && (
                <PdfLink
                  href={`/woche/pdf?w=${week}`}
                  name={`Wochenplan ${weekRange(week)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`btn btn-small lg:hidden ${picks.length > 0 ? "max-sm:w-[2.6rem] max-sm:px-0 max-sm:[&>span]:hidden" : ""}`}
                  aria-label="Drucken"
                  title="Drucken"
                >
                  <PrinterIcon />
                  <span>Drucken</span>
                </PdfLink>
              )}
              {/* On the board the week's other ways out are in one "Mehr", so that the row has
                  as few controls as it can (30 November 2026): seven pills stood in it.
                  Statistik stays in the row, as its sign: there is room for it. */}
              <div className="hidden lg:block">
                <SheetButton label="Mehr" title="Mehr zur Woche">
                  <Link
                    href={`/woche/verlauf?w=${week}`}
                    transitionTypes={[FORWARD]}
                    className="pen-row"
                  >
                    <CalendarIcon />
                    Alle Wochen
                  </Link>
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
                </SheetButton>
              </div>
              {/* Done planning: the plan is saved and shown to read. Or the whole week is
                  rubbed out. A saved plan says so by its pens and "Plan bearbeiten": the line
                  "Gespeichert." stood between the buttons and broke their row. */}
              {slots.length + extras.length > 0 &&
                (saved ? (
                  <>
                    <form action={saveWeekPlan}>
                      <input type="hidden" name="week" value={week} />
                      <input type="hidden" name="saved" value="0" />
                      <SubmitButton className="btn btn-small">
                        <PenIcon />
                        Plan bearbeiten
                      </SubmitButton>
                    </form>
                  </>
                ) : (
                  <>
                    <ResetWeek action={resetWeekPlan} week={week} sheet="wochenblatt" />
                    <form action={saveWeekPlan}>
                      <input type="hidden" name="week" value={week} />
                      <input type="hidden" name="saved" value="1" />
                      <SubmitButton
                        className="btn btn-primary btn-small max-sm:px-2 lg:px-2"
                        label="Plan speichern"
                      >
                        <span className="sm:max-lg:hidden">Speichern</span>
                        <span className="max-sm:hidden lg:hidden">Plan speichern</span>
                      </SubmitButton>
                    </form>
                  </>
                ))}
            </div>
          )}
        </div>
      )}

      {showExtras && <Extras week={week} extras={extras} recipeOf={recipeOf} />}

      {!showExtras && (
        <div className="week-sheet sheet mt-6 lg:mt-0">
          <SheetHoles />
          {/* From 64rem on the days stand side by side as a board, and while planning a meal
              is dragged there to another place (`WeekBoard`). */}
          <WeekBoard
            id="wochenblatt"
            className="week-board relative divide-y divide-rule"
            week={week}
            meals={moves}
            planning={!saved && !placing}
          >
            {ahead.map((date) => dayRow(date, false))}
            {/* The days that are over lie at the foot, under a word that says so: the
                household looks at what is coming, not at Monday on a Tuesday. On the board
                they stand in their columns, their names grey. */}
            {past.length > 0 && (
              <li className="px-4 pt-5 pb-1 sm:px-5 lg:hidden" aria-hidden>
                <span className="eyebrow">Vorbei</span>
              </li>
            )}
            {past.map((date) => dayRow(date, true))}
          </WeekBoard>
        </div>
      )}

      {!placing && !showExtras && !saved && wishes.length > 0 && (
        <Wishes
          week={week}
          wishes={wishes}
          all={one(params.wuensche) === "alle"}
          by={readWishGrouping(one(params["wuensche-nach"]))}
          tagGroups={library.tagGroups}
        />
      )}
    </div>
  );
}

/** How many wishes a kind shows before the rest is folded into "weitere". */
const WISHES_SHOWN = 8;

/** The ways the wishes can be sorted, as the row above them names them. */
const WISH_GROUPING_NAME: Record<WishGrouping, string> = {
  art: "Art",
  aufwand: "Aufwand",
  gericht: "Gericht",
  kueche: "Küche",
  saison: "Saison",
};

/**
 * What someone wants to cook soon, below the plan, sorted by kind so that dozens of them stay
 * a few rows, or by a group of tags: how much work, what kind of dish, cuisine, season. A
 * tap puts one on a meal.
 */
function Wishes({
  week,
  wishes,
  all,
  by,
  tagGroups,
}: {
  week: IsoDate;
  wishes: RecipeSummary[];
  /** Every wish is shown, not only the first of each kind. */
  all: boolean;
  by: WishGrouping;
  tagGroups: readonly TagGroup[];
}) {
  const tagName = new Map(tagGroups.flatMap((group) => group.tags.map((t) => [t.ref, t.name])));
  const groups: { key: string | null; name: string; tone: string; recipes: RecipeSummary[] }[] =
    by === "art"
      ? groupRecipes(wishes, BY_KIND).map((group) => ({
          ...group,
          name: kindGroupName(group.key),
          tone: group.key ? `kind-${group.key}` : "",
        }))
      : groupRecipes(wishes, wishGrouping(by, tagGroups)).map((group) => ({
          ...group,
          name:
            group.key === null
              ? "Ohne Angabe"
              : by === "aufwand"
                ? EFFORT_NAME[group.key as Effort]
                : (tagName.get(group.key) ?? group.key),
          tone: "",
        }));
  const address = (extra: Record<string, string>, way = by) =>
    `/woche?${new URLSearchParams({
      w: week,
      ...(all ? { wuensche: "alle" } : {}),
      ...(way !== "art" ? { "wuensche-nach": way } : {}),
      ...extra,
    })}#wuensche`;
  return (
    <section id="wuensche" aria-label="Möchte ich kochen" className="mt-8 scroll-mt-4">
      <h2 className="eyebrow flex items-center gap-1.5">
        <WishIcon filled />
        Möchte ich kochen
        <span className="font-normal">· {wishes.length}</span>
      </h2>
      <nav aria-label="Wünsche sortieren" className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-sm text-muted">Nach</span>
        {WISH_GROUPINGS.map((way) => (
          <Link
            key={way}
            href={address({}, way)}
            scroll={false}
            className={`chip min-h-11 px-3 text-sm ${by === way ? "chip-on" : ""}`}
            aria-current={by === way ? "true" : undefined}
          >
            {WISH_GROUPING_NAME[way]}
          </Link>
        ))}
      </nav>
      <ul className="mt-3 space-y-2.5">
        {groups.map((group) => {
          const shown = all ? group.recipes : group.recipes.slice(0, WISHES_SHOWN);
          const more = group.recipes.length - shown.length;
          const name = group.name;
          return (
            <li
              key={group.key ?? "rest"}
              aria-label={name}
              className={`${group.tone} flex flex-wrap items-center gap-1.5 sm:grid sm:grid-cols-[8.5rem_1fr] sm:items-start sm:gap-3`}
            >
              <span className="flex min-h-11 items-center gap-1.5 pr-1 text-sm font-semibold text-muted">
                <span className="dot" />
                {name}
              </span>
              <span className="contents sm:flex sm:min-w-0 sm:flex-wrap sm:gap-1.5">
                {shown.map((recipe) => (
                  <Link
                    key={recipe.id}
                    href={`/woche?w=${week}&rezept=${recipe.id}`}
                    className="chip min-h-11 max-w-full border-transparent bg-[var(--kind,var(--color-surface))] px-3 text-sm"
                    aria-label={`${recipe.title} einplanen`}
                  >
                    <span className="truncate">{recipe.title}</span>
                  </Link>
                ))}
                {more > 0 && (
                  <Link
                    href={address({ wuensche: "alle" })}
                    scroll={false}
                    className="chip min-h-11 px-3 text-sm text-muted"
                  >
                    {more} weitere
                  </Link>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The recipes of a week that belong to none of its meals. */
function Extras({
  week,
  extras,
  recipeOf,
}: {
  week: IsoDate;
  extras: PlanExtra[];
  recipeOf: ReadonlyMap<string, RecipeSummary>;
}) {
  return (
    <section aria-label="Außerdem" className="mt-4">
      <p className="text-muted">
        Was zu keiner Mahlzeit gehört, etwa ein Kuchen für eine Einladung. Mit Tag wird es für
        diesen Tag eingekauft, ohne Tag beim ersten Einkauf der Woche.
      </p>
      {extras.length > 0 && (
        <ul className="card mt-3 divide-y divide-line">
          {extras.map((extra) => {
            const recipe = recipeOf.get(extra.recipeId);
            const title = recipe?.title ?? "Rezept";
            return (
              <li key={extra.recipeId} className="space-y-2 px-4 py-3">
                <p>
                  <Link
                    href={`/rezepte/${extra.recipeId}${fromPlan(week)}`}
                    prefetch
                    transitionTypes={[FORWARD]}
                    className="font-semibold decoration-line underline-offset-4 hover:underline"
                  >
                    {title}
                  </Link>
                  {extra.date && (
                    <span className="text-muted">
                      {" · für "}
                      {weekdayLong(extra.date)}
                    </span>
                  )}
                </p>
                <ServingsStepper
                  action={changeExtraServings}
                  fields={{ week, recipe: extra.recipeId }}
                  servings={extra.servings}
                  unit={recipe?.servings?.unit ?? null}
                  title={title}
                />
                <form
                  action={describeExtra}
                  className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[13rem_1fr_auto]"
                >
                  <input type="hidden" name="week" value={week} />
                  <input type="hidden" name="recipe" value={extra.recipeId} />
                  <label className="col-span-2 sm:col-span-1">
                    <span className="sr-only">An welchem Tag wird {title} gebraucht?</span>
                    <select name="date" defaultValue={extra.date ?? ""} className="field">
                      <option value="">Ohne Tag</option>
                      {weekDates(week).map((day) => (
                        <option key={day} value={day}>
                          {weekdayLong(day)}, {dayAndMonth(day)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Wofür ist {title}?</span>
                    <input
                      name="note"
                      defaultValue={extra.note ?? ""}
                      maxLength={80}
                      className="field"
                      placeholder="Wofür? z. B. Einladung"
                    />
                  </label>
                  <SubmitButton className="btn btn-small min-h-11">Merken</SubmitButton>
                </form>
              </li>
            );
          })}
        </ul>
      )}
      <Link href={`/woche/auswahl?w=${week}&ziel=extra`} className="btn btn-primary mt-4">
        Rezept hinzufügen
      </Link>
    </section>
  );
}

/**
 * How much a meal is cooked for: "4 Pers." beside the dish, a recipe's own unit below it.
 * The stepper is in the meal's pane (decided on 25 November 2026, on the iPad upright too
 * since 30 November 2026).
 */
function ServingsQuiet({
  servings,
  unit,
  usual,
}: {
  servings: number;
  unit: string | null;
  /** As many as the household is: the board does not say it (`.usual-servings`). */
  usual: boolean;
}) {
  const amount = plannedText(servings, unit);
  if (unit !== null) return <p className="text-sm text-muted">{amount}</p>;
  return (
    <span
      className={`pt-0.5 text-sm whitespace-nowrap text-muted tabular-nums ${usual ? "usual-servings" : ""}`}
    >
      <span aria-hidden>{servings} Pers.</span>
      <span className="sr-only">{amount}</span>
    </span>
  );
}

interface CellProps {
  week: IsoDate;
  date: IsoDate;
  meal: Meal;
  slot: PlanSlot | undefined;
  /** The answer to "Was könnten wir kochen?", when this meal was asked about. */
  proposal: Suggestion | undefined;
  /** An idea offered in an open meal nobody asked about. */
  hint: Suggestion | undefined;
  /** How often another suggestion was asked for. */
  draw: number;
  /** The chooser of a recipe, when the address names this meal for it (`waehlen`). */
  chooser: ReactNode | undefined;
  recipeOf: ReadonlyMap<string, RecipeSummary>;
  /** The recipe that is being put somewhere, if the page was opened for that. */
  placing: RecipeSummary | null;
  /** The open meals after this one where leftovers can go. */
  later: { date: IsoDate; meal: Meal }[];
  /** How many persons the household cooks for. */
  servings: number;
  /** For leftovers: the meal they are from, "von Mo Mittag", where it is known. */
  leftoversOf: string | undefined;
  /** For a meal cooked for leftovers: the meals they are eaten at, where planned. */
  leftoversOn: { date: IsoDate; meal: Meal }[];
  /** Every meal of the week, for "Auf einen anderen Tag". */
  moves: GridMeal[];
}

function MealCell({
  week,
  date,
  meal,
  slot,
  proposal,
  hint,
  draw,
  chooser,
  recipeOf,
  placing,
  later,
  servings,
  leftoversOf,
  leftoversOn,
  moves,
}: CellProps) {
  // The suggestion the meal shows: the one asked for, or else an idea offered unasked.
  const shown = placing ? undefined : (proposal ?? hint);
  const ask = (again: number) => `/woche?w=${week}&frage=${date}.${meal}&v=${again}#tag-${date}`;
  const where = (
    <>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="meal" value={meal} />
    </>
  );
  // Choosing for the meal is done in its pane: the address names the meal, and the page
  // comes back with the chooser in it.
  const choose = (mode: "replace" | "add") =>
    `/woche?w=${week}&waehlen=${date}.${meal}${mode === "add" ? "&modus=add" : ""}`;
  const what = `${weekdayLong(date)} ${MEAL_NAME[meal]}`;
  // From tablet width on lunch and dinner stand side by side under the day, coffee below
  // lunch. On the board each is a row across the week, Sunday's coffee a row of its own
  // under dinner, so that lunch and dinner stay level on every day.
  const column =
    meal === "coffee"
      ? "sm:col-start-1 sm:row-start-3 lg:col-start-1 lg:row-start-4"
      : meal === "dinner"
        ? "sm:col-start-2 sm:row-start-2 lg:col-start-1 lg:row-start-3"
        : "sm:col-start-1 sm:row-start-2 lg:col-start-1 lg:row-start-2";

  // The kind of its first dish colours the meal's edge: the week reads at a glance.
  const first = slot?.kind === "recipes" ? recipeOf.get(slot.items[0]?.recipeId ?? "") : undefined;
  // Every planned meal has an edge: grey where its dish has no kind or it has no recipe.
  const edge = first ? (recipeTone(first)?.className ?? "kind-none") : slot ? "kind-none" : "";
  // A planned meal is filled: green once complete, amber while it still needs a recipe.
  const cell = `meal-cell min-w-0 ${column} ${edge} ${mealFill(slot)}`;
  // A typed meal the cookbook has no recipe for.
  const noRecipe = needsRecipe(slot);

  // A meal reads as what there is: its dishes, how many they are for where it is not the
  // household, what goes with them. Everything that changes it is in its pane (`MealPen`),
  // which a tap anywhere on it opens; while a recipe is placed, its button instead.
  const body = (
    <>
      {slot?.kind === "recipes" && (
        <ul className="space-y-1.5">
          {slot.items.map((item) => {
            const recipe = recipeOf.get(item.recipeId);
            const unit = recipe?.servings?.unit ?? null;
            return (
              <li
                key={item.recipeId}
                className={
                  unit
                    ? "space-y-1.5"
                    : "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 lg:grid-cols-1 lg:justify-items-start"
                }
              >
                <KindTitle
                  recipe={recipe}
                  id={item.recipeId}
                  week={week}
                  day={date}
                  servings={{ planned: item.servings, extra: slot.extra }}
                  plain={!placing}
                />
                <ServingsQuiet
                  servings={item.servings}
                  unit={unit}
                  usual={item.servings === servings}
                />
              </li>
            );
          })}
        </ul>
      )}
      {slot?.kind === "recipes" && (slot.foods?.length ?? 0) > 0 && (
        <p className="mt-1 text-sm">
          <span className="text-muted">Dazu: </span>
          {slot.foods?.map(foodText).join(", ")}
        </p>
      )}
      {slot?.kind === "recipes" && (slot.extra ?? 0) > 0 && (
        <p className="mt-1 text-sm font-semibold text-accent">
          + {slot.extra === 1 ? "1 Extra-Portion" : `${slot.extra} Extra-Portionen`} für Reste
          {leftoversOn[0] && (
            <span className="font-normal text-muted"> am {mealPlaceText(leftoversOn[0])}</span>
          )}
        </p>
      )}
      {slot && slot.kind !== "recipes" && (
        <SlotName className={`font-semibold ${slot.kind === "skipped" ? "text-muted" : ""}`}>
          {slotText(slot)}
          {leftoversOf && <span className="font-normal text-muted"> {leftoversOf}</span>}
        </SlotName>
      )}
      {slot?.kind === "free_text" && (slot.foods?.length ?? 0) > 0 && (
        <p className="text-sm text-muted">{slot.foods?.map(foodText).join(", ")}</p>
      )}
      {noRecipe && !placing && <RecipeMissing date={date} meal={meal} what={what} />}
    </>
  );

  // What the pane holds: for a planned meal everything the pen's sheet holds on a phone;
  // for a suggestion taking it, another one or choosing; for an open meal choosing or asking.
  const rows = chooser ? (
    chooser
  ) : slot ? (
    <>
      {/* A typed meal without a recipe: the page can be photographed right now, while the
          week is planned, or the recipe pasted or typed, and it takes the place of the text. */}
      {noRecipe && (
        <>
          <Link
            href={addRecipeFor(date, meal)}
            className="pen-row"
            aria-label={`${what}: Rezept hinzufügen`}
          >
            <CameraIcon />
            Rezept hinzufügen
          </Link>
          <form action={needsNoRecipe}>
            {where}
            <SubmitButton className="pen-row" label={`${what}: braucht kein Rezept`}>
              <TickIcon />
              Braucht kein Rezept
            </SubmitButton>
          </form>
        </>
      )}
      <MealRows
        week={week}
        date={date}
        meal={meal}
        slot={slot}
        recipeOf={recipeOf}
        servings={servings}
        later={later}
        leftoversOn={leftoversOn}
        moves={moves}
        what={what}
        choose={choose}
      />
    </>
  ) : shown ? (
    <>
      <div className="pen-row-block items-start">
        <WishIcon />
        <div className="min-w-0 flex-1 py-1">
          <p className="eyebrow">Vorschlag</p>
          <p className="font-semibold">{shown.recipe.title}</p>
          {shown.reasons.length > 0 && (
            <p className="mt-0.5 text-sm text-muted">{whyText(shown.reasons)}</p>
          )}
        </div>
      </div>
      <form action={planRecipe} data-does="plan">
        {where}
        <input type="hidden" name="recipe" value={shown.recipe.id} />
        <input type="hidden" name="mode" value="replace" />
        <SubmitButton
          className="pen-row font-semibold text-accent"
          label={`${what}: ${shown.recipe.title} einplanen`}
        >
          <TickIcon />
          Übernehmen
        </SubmitButton>
      </form>
      {/* An idea offered unasked is the first answer; the next one is the second. The pane
          stays open for it, and for the recipe, back from which it is there again. */}
      <Link href={ask(proposal ? draw + 1 : 1)} scroll={false} className="pen-row" data-keep-open>
        <DiceIcon />
        Was anderes
      </Link>
      <Link
        href={`/rezepte/${shown.recipe.id}${fromPlan(week, date)}`}
        transitionTypes={[FORWARD]}
        className="pen-row"
        data-keep-open
      >
        <BookIcon />
        Rezept ansehen
      </Link>
      <Link href={choose("replace")} scroll={false} className="pen-row" data-keep-open>
        <PenIcon />
        Selbst wählen
      </Link>
    </>
  ) : (
    <ChooseHere href={choose("replace")} />
  );

  return (
    <MealSection
      label={what}
      className={`${cell} ${slot && !placing ? "max-sm:grid max-sm:grid-cols-[3.5rem_minmax(0,1fr)]" : ""}`}
      week={week}
      date={date}
      meal={meal}
      said={`${weekdayShort(date)} ${MEAL_NAME[meal]}`}
      was={slot ? contentOf(slot) : null}
      leftovers={leftoversOn.map((on) => `${on.date}.${on.meal}`)}
      place={meal !== "coffee" ? `${date}.${meal}` : undefined}
      slot={slot && !placing ? slot.id : undefined}
    >
      <p className={`eyebrow ${slot && !placing ? "max-sm:pt-[0.3rem]" : ""}`}>
        <span className={meal !== "coffee" ? "meal-label" : undefined}>{MEAL_NAME[meal]}</span>
      </p>

      <div className="min-w-0">{body}</div>

      {/*
       * A suggestion, asked for or offered unasked: a line with a dashed rule under it, so
       * that it does not read as planned; a box with a dashed edge inside the sheet was a box
       * in a box (22 November 2026). The rule says what it is, a screen reader hears it as
       * "Vorschlag". Taking it, another one or choosing is in the pane.
       */}
      {shown && !slot && (
        <div
          role="group"
          aria-label="Vorschlag"
          className={`suggestion ${recipeTone(shown.recipe)?.className ?? ""}`}
        >
          <div className="suggestion-title">
            <KindTitle recipe={shown.recipe} id={shown.recipe.id} week={week} day={date} plain />
          </div>
          {shown.reasons.length > 0 && (
            // On the board its reasons are in the pane: the week has to fit the screen.
            <p className="mt-1 text-sm text-muted lg:sr-only">{whyText(shown.reasons)}</p>
          )}
        </div>
      )}

      {/* While a recipe is placed, a meal is where it goes: the row names it, and shows where
          the recipe lands as soon as its button is tapped (`data-landing`, `data-does`). */}
      {placing ? (
        <div
          className={`meal-actions mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 ${recipeTone(placing)?.className ?? "kind-none"}`}
          data-landing={placing.title}
        >
          <form action={planRecipe} data-does={slot?.kind === "recipes" ? "add" : "place"}>
            {where}
            <input type="hidden" name="recipe" value={placing.id} />
            <input type="hidden" name="mode" value={slot?.kind === "recipes" ? "add" : "replace"} />
            <SubmitButton className="btn btn-primary btn-small" label={`${what}: hier einplanen`}>
              {slot?.kind === "recipes" ? "Dazu einplanen" : slot ? "Ersetzen" : "Hier einplanen"}
            </SubmitButton>
          </form>
        </div>
      ) : (
        // The whole meal is its pen. An open one shows a quiet "+", nothing else: the signs
        // of every cell made the board too full to read (30 November 2026).
        <MealPen
          id={slot?.id ?? `${date}.${meal}`}
          what={what}
          label={slot ? undefined : `${what} planen`}
          whole
          sign={slot || shown ? null : <PlusIcon />}
          opened={Boolean(chooser)}
          leave={chooser ? `/woche?w=${week}` : undefined}
        >
          {rows}
        </MealPen>
      )}
    </MealSection>
  );
}
