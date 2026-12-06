import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ViewTransition, type ReactNode } from "react";
import { ArrowIcon } from "@/components/icons";
import { ListMemory } from "@/components/list-return";
import { RecipeRow } from "@/components/recipe-card";
import {
  activeChips,
  FilterBar,
  filterHref,
  panelGroups,
  WaysOut,
} from "@/components/recipe-filters";
import { SubmitButton } from "@/components/submit-button";
import {
  addDays,
  dayAndMonth,
  isIsoDate,
  mondayOf,
  weekdayLong,
  weekdayShort,
  weekRange,
} from "@/domain/dates";
import {
  filterParams,
  isNoFilter,
  NO_FILTER,
  readFilter,
  type RecipeFilter,
} from "@/domain/library/filter";
import type { RecipeSummary } from "@/domain/library/summary";
import { MEALS_WITHOUT_RECIPE, nextOpenMeal, slotKey, type Meal } from "@/domain/plan";
import { foodText, SIDE_FOODS } from "@/domain/vesper";
import { fromChooser } from "@/lib/origin";
import { MEAL_ADD, MEAL_NAME, MEAL_PLAN, slotText, whyText } from "@/lib/plan-text";
import { onTablet } from "@/server/tablet";
import { requireHousehold } from "@/server/auth";
import { loadChoice } from "@/server/planning/choice";
import { createSessionClient } from "@/server/supabase/server";
import { addSlotFood, markSlot, planExtra, planRecipe, removeSlotFood } from "../actions";

export const metadata: Metadata = { title: "Mahlzeit planen" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Going on to the next meal turns to a new note: the page of this meal is torn off like a
 * sheet of a pad and the next one settles in (`.note-off`, `.note-on`). Only that link
 * carries the type; every other way here simply shows the page.
 */
const NEXT_MEAL = "naechste-mahlzeit";

/** How many results the page lists. */
const RESULTS = 60;

/**
 * Choosing a recipe for the week: for one of its meals, next to what a meal already has, or
 * for none of its meals. A meal can also be something without a recipe.
 */
export default async function ChoosePage(props: PageProps<"/woche/auswahl">) {
  const params = await props.searchParams;
  const week = one(params.w) ?? "";
  if (!isIsoDate(week) || mondayOf(week) !== week) notFound();

  // Where the choice goes: outside the meals, or to the meal at a day and time.
  const extra = one(params.ziel) === "extra";
  const date = one(params.d) ?? "";
  const meal = one(params.m) as Meal;
  const mode = one(params.modus) === "add" ? "add" : "replace";
  if (!extra) {
    if (!isIsoDate(date) || mondayOf(date) !== week) notFound();
    if (meal !== "lunch" && meal !== "dinner" && meal !== "coffee") notFound();
  }

  const filter = readFilter(params);
  // On an iPad and a laptop a meal is chosen for in its pane beside the week (6 December
  // 2026): this page is the phone's, and the iPad's for what the week needs outside its meals.
  if (!extra && (await onTablet())) {
    redirect(
      `/woche?${new URLSearchParams({ w: week, waehlen: `${date}.${meal}`, ...(mode === "add" ? { modus: "add" } : {}), ...filterParams(filter) })}`,
    );
  }
  const household = await requireHousehold();
  const db = await createSessionClient();
  const {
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
    results,
    related,
  } = await loadChoice(db, household, week, extra ? "extra" : { date, meal, mode }, filter);
  // The next meal that holds nothing yet: one meal after the other is planned without going
  // back to the week.
  const next = extra
    ? null
    : nextOpenMeal(
        { date, meal },
        new Set([...slots, ...nextWeek].map((slot) => slotKey(slot.date, slot.meal))),
        addDays(week, 13),
      );
  // What the page is choosing for rides along with every filter.
  const keep: Record<string, string> = extra
    ? { w: week, ziel: "extra" }
    : { w: week, d: date, m: meal, modus: mode };
  const href = (next: RecipeFilter) => filterHref("/woche/auswahl", next, keep);
  // A recipe looked at from here leads back here.
  const from = fromChooser(week, extra ? "extra" : { date, meal, mode });
  const reset = isNoFilter({ ...filter, text: "" })
    ? null
    : href({ ...NO_FILTER, text: filter.text });

  const where = extra ? (
    <input type="hidden" name="week" value={week} />
  ) : (
    <>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="meal" value={meal} />
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="bleiben" value="1" />
    </>
  );
  const row = (recipe: RecipeSummary, note?: string) => (
    <RecipeRow key={recipe.id} recipe={recipe} category={nameOf(recipe)} note={note} from={from}>
      <form action={extra ? planExtra : planRecipe}>
        {where}
        <input type="hidden" name="recipe" value={recipe.id} />
        <SubmitButton className="btn btn-small" label={`${recipe.title} einplanen`}>
          Einplanen
        </SubmitButton>
      </form>
    </RecipeRow>
  );
  const list = (title: string, entries: ReactNode[]) =>
    entries.length > 0 && (
      <section className="mt-6" aria-label={title}>
        <h2 className="text-xl font-bold tracking-tight">{title}</h2>
        <ul className="card mt-2 divide-y divide-line">{entries}</ul>
      </section>
    );
  const back = extra ? `/woche?w=${week}&t=extra` : `/woche?w=${week}#tag-${date}`;

  return (
    <div className="mx-auto max-w-3xl">
      <ViewTransition
        key={extra ? "extra" : `${date}.${meal}`}
        enter={{ [NEXT_MEAL]: "note-on", default: "none" }}
        exit={{ [NEXT_MEAL]: "note-off", default: "none" }}
        default="none"
      >
        <div className="min-w-0">
          {/* Back from a recipe, the list is where it was left, with its filter. */}
          <ListMemory />
          <BackLink href={back}>Wochenplan</BackLink>
          <p className="eyebrow mt-3">
            {extra ? weekRange(week) : `${weekdayLong(date)}, ${dayAndMonth(date)}`}
          </p>
          <h1 className="title mt-1">
            {extra ? "Außerdem einplanen" : mode === "add" ? MEAL_ADD[meal] : MEAL_PLAN[meal]}
          </h1>

          {!extra && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <p className={current ? "" : "text-muted"} role="status">
                {current ? (
                  <>
                    <span className="text-muted">Geplant: </span>
                    <span className="font-semibold">
                      {current.kind === "recipes"
                        ? [
                            ...current.items.map(
                              (item) => recipeOf.get(item.recipeId)?.title ?? "Rezept",
                            ),
                            ...(current.foods ?? []).map(foodText),
                          ].join(" + ")
                        : slotText(current)}
                    </span>
                  </>
                ) : (
                  "Noch nichts geplant"
                )}
              </p>
              <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {current?.kind === "free_text" && (
                  <Link
                    href={`/woche/lebensmittel?w=${week}&d=${date}&m=${meal}`}
                    className="link text-sm"
                    aria-label={`${weekdayLong(date)} ${MEAL_NAME[meal]}: Lebensmittel`}
                  >
                    Lebensmittel
                  </Link>
                )}
                {next && (
                  <Link
                    href={`/woche/auswahl?${new URLSearchParams({ w: mondayOf(next.date), d: next.date, m: next.meal, modus: "replace" })}`}
                    transitionTypes={[NEXT_MEAL]}
                    className="btn btn-primary btn-small"
                    aria-label={`Nächste Mahlzeit: ${weekdayLong(next.date)} ${MEAL_NAME[next.meal]}`}
                  >
                    Nächste Mahlzeit
                    <span className="font-normal opacity-80">
                      {weekdayShort(next.date)} {MEAL_NAME[next.meal]}
                    </span>
                    <ArrowIcon />
                  </Link>
                )}
              </span>
            </div>
          )}

          {/* Next to the recipes of a meal, what goes with them and has none: bread for the
              soup. A tap adds it and the page stays. */}
          {current?.kind === "recipes" && (
            <section className="mt-5" aria-label="Dazu, ohne Rezept">
              <h2 className="eyebrow">Dazu, ohne Rezept</h2>
              {/* Each chip stays in its place, on or off: a chosen one went from the row
                  and the rest moved under the thumb (audit, 24 November 2026). */}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {SIDE_FOODS.map((option) => {
                  const food = current.foods?.find(
                    (entry) => entry.label.toLowerCase() === option.label.toLowerCase(),
                  );
                  return (
                    <form key={option.label} action={food ? removeSlotFood : addSlotFood}>
                      {where}
                      <input type="hidden" name="zurueck" value="auswahl" />
                      <input type="hidden" name="label" value={food?.label ?? option.label} />
                      {!food && option.shop && (
                        <input type="hidden" name="shop" value={option.shop} />
                      )}
                      {!food && option.quantity && (
                        <input type="hidden" name="quantity" value={option.quantity} />
                      )}
                      <SubmitButton
                        className={`chip ${food ? "chip-on" : ""}`}
                        label={`${option.label} ${food ? "entfernen" : "dazu"}`}
                      >
                        {food ? option.label : `+ ${option.label}`}
                      </SubmitButton>
                    </form>
                  );
                })}
                <Link
                  href={`/woche/lebensmittel?w=${week}&d=${date}&m=${meal}`}
                  className="link inline-flex min-h-11 items-center text-sm"
                >
                  {(current.foods?.length ?? 0) > 0 ? "Ändern oder anderes" : "Etwas anderes"}
                </Link>
              </div>
            </section>
          )}

          {!extra && mode === "replace" && (
            <section className="mt-5" aria-label="Ohne Rezept">
              <h2 className="eyebrow">Ohne Rezept</h2>
              {meal !== "coffee" && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {MEALS_WITHOUT_RECIPE.map((option) => (
                    <form key={option.label} action={markSlot}>
                      {where}
                      <input type="hidden" name="kind" value={option.kind} />
                      <input type="hidden" name="label" value={option.label} />
                      <SubmitButton className="chip">{option.label}</SubmitButton>
                    </form>
                  ))}
                </div>
              )}
              <form action={markSlot} className="mt-2 flex gap-2">
                {where}
                <input type="hidden" name="kind" value="free_text" />
                <label className="flex-1">
                  <span className="sr-only">Eigener Eintrag</span>
                  <input
                    name="label"
                    maxLength={60}
                    list="rezepttitel"
                    autoComplete="off"
                    className="field"
                    placeholder={
                      meal === "coffee"
                        ? "Eigener Eintrag, z. B. Kuchen vom Bäcker"
                        : "Eigener Eintrag, z. B. Pestonudeln oder bei Oma"
                    }
                  />
                </label>
                <SubmitButton>Eintragen</SubmitButton>
              </form>
              {/* What is typed here and is the title of a recipe is planned as that recipe. */}
              <datalist id="rezepttitel">
                {recipes.map((recipe) => (
                  <option key={recipe.id} value={recipe.title} />
                ))}
              </datalist>
            </section>
          )}

          <section className="mt-6" aria-label="Rezept suchen">
            <h2 className="eyebrow mb-2">Aus dem Kochbuch</h2>
            <FilterBar
              path="/woche/auswahl"
              filter={filter}
              hidden={{ ...keep, ...filterParams({ ...filter, text: "" }) }}
              groups={panelGroups(listed.groups, href)}
              total={listed.results.length}
              chips={activeChips(listed.groups, href)}
              reset={reset}
              plan={{
                action: extra ? planExtra : planRecipe,
                fields: extra ? { week } : { week, date, meal, mode, bleiben: "1" },
                from,
              }}
            />
          </section>

          {list(
            "Vorschläge",
            suggestions.map((entry) => row(entry.recipe, whyText(entry.reasons) || undefined)),
          )}
          {list(
            "Favoriten",
            favorites.slice(0, 12).map((recipe) => row(recipe)),
          )}
          {!browsing && (
            <section className="mt-6" aria-label="Ergebnisse">
              <p className="text-muted" role="status">
                {results.length === 0
                  ? "Kein Rezept passt dazu."
                  : results.length === 1
                    ? "1 Rezept passt dazu"
                    : `${results.length} Rezepte passen dazu`}
                {results.length > RESULTS && `. Die ersten ${RESULTS} davon:`}
              </p>
              {results.length === 0 && <WaysOut relax={listed.relax} href={href} />}
              {results.length > 0 && (
                <ul className="card mt-2 divide-y divide-line">
                  {results.slice(0, RESULTS).map((recipe) => row(recipe))}
                </ul>
              )}
            </section>
          )}
          {list(
            "Ähnliche Rezepte",
            related.map((recipe) => row(recipe)),
          )}
        </div>
      </ViewTransition>
    </div>
  );
}
