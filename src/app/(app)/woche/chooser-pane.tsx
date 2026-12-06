import Link from "next/link";
import type { ReactNode } from "react";
import { TickIcon } from "@/components/icons";
import { TypedEntry, type TypedMeal } from "@/components/live-search";
import { RecipeRow } from "@/components/recipe-card";
import {
  activeChips,
  FilterBar,
  filterHref,
  panelGroups,
  WaysOut,
} from "@/components/recipe-filters";
import { SubmitButton } from "@/components/submit-button";
import type { IsoDate } from "@/domain/dates";
import { filterParams, isNoFilter, NO_FILTER, type RecipeFilter } from "@/domain/library/filter";
import type { RecipeSummary } from "@/domain/library/summary";
import { MEALS_WITHOUT_RECIPE, type Meal } from "@/domain/plan";
import { SIDE_FOODS } from "@/domain/vesper";
import { fromPlan } from "@/lib/origin";
import { mealText, whyText } from "@/lib/plan-text";
import type { Household } from "@/server/auth";
import { loadChoice } from "@/server/planning/choice";
import { createSessionClient } from "@/server/supabase/server";
import { addSlotFood, markSlot, planRecipe, removeSlotFood } from "./actions";

/** How many results the pane lists. */
const RESULTS = 30;

/**
 * Choosing for a meal in its pane, beside the week, on an iPad and a laptop: the week stays in
 * sight, and what is picked fills the meal at once (6 December 2026: the chooser was a page of
 * its own, with the week drawn a second time as a column beside it). What has no recipe comes
 * first, then the search, the suggestions and the favourites. An open meal goes on to the next
 * open one once something is picked; a planned one is changed and the pane closes.
 */
export async function ChooserPane({
  household,
  week,
  date,
  meal,
  mode,
  filter,
  done,
}: {
  household: Household;
  week: IsoDate;
  date: IsoDate;
  meal: Meal;
  /** Instead of what the meal has, or beside it ("Etwas dazu"). */
  mode: "replace" | "add";
  filter: RecipeFilter;
  /**
   * The meal picked for just before, in words ("Montag Mittag: Spinat-Cannelloni"), and the
   * page of its foods where it is a meal without a recipe that may need some: a Vesper.
   */
  done: { text: string; foods: { what: string; href: string } | null } | null;
}) {
  const db = await createSessionClient();
  const { nameOf, recipeOf, current, browsing, suggestions, favorites, listed, results, related } =
    await loadChoice(db, household, week, { date, meal, mode }, filter);

  // An open meal goes on to the next open one once chosen (`weiter`).
  const goOn: Record<string, string> = current ? {} : { weiter: "1" };
  const keep: Record<string, string> = {
    w: week,
    waehlen: `${date}.${meal}`,
    ...(mode === "add" ? { modus: "add" } : {}),
  };
  const href = (next: RecipeFilter) => filterHref("/woche", next, keep);
  const reset = isNoFilter({ ...filter, text: "" })
    ? null
    : href({ ...NO_FILTER, text: filter.text });
  const where = (
    <>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="meal" value={meal} />
      {Object.entries(goOn).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </>
  );
  // Looked at from here, a recipe leads back to the week, where the pane is open again.
  const from = fromPlan(week, date);
  const typed: TypedMeal | undefined =
    mode === "replace"
      ? { action: markSlot, fields: { week, date, meal, kind: "free_text", ...goOn } }
      : undefined;
  const row = (recipe: RecipeSummary, note?: string) => (
    <RecipeRow key={recipe.id} recipe={recipe} category={nameOf(recipe)} note={note} from={from}>
      <form action={planRecipe} data-does="plan">
        {where}
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="recipe" value={recipe.id} />
        <SubmitButton className="btn btn-small" label={`${recipe.title} einplanen`}>
          Einplanen
        </SubmitButton>
      </form>
    </RecipeRow>
  );
  const list = (title: string, entries: ReactNode[]) =>
    entries.length > 0 && (
      <section className="mt-5" aria-label={title}>
        <h2 className="eyebrow">{title}</h2>
        <ul className="card mt-2 divide-y divide-line">{entries}</ul>
      </section>
    );
  const planned = current && mealText(current, (id) => recipeOf.get(id)?.title);

  return (
    <div className="chooser-pane">
      {done && (
        <div className="chooser-done">
          <TickIcon />
          <p className="min-w-0 flex-1" role="status">
            {done.text}
          </p>
          {/* What to buy for it, as its own page offered (6 December 2026). */}
          {done.foods && (
            <Link
              href={done.foods.href}
              className="link text-sm"
              aria-label={`${done.foods.what}: Lebensmittel`}
            >
              Lebensmittel
            </Link>
          )}
        </div>
      )}
      {planned && (
        <p className="mb-3 text-sm">
          <span className="text-muted">{mode === "add" ? "Dazu zu: " : "Statt: "}</span>
          <span className="font-semibold">{planned}</span>
        </p>
      )}

      {/* Beside the recipes, what goes with them and has none: bread for the soup. A tap adds
          it, and the pane stays. */}
      {mode === "add" && current?.kind === "recipes" && (
        <section className="mb-5" aria-label="Dazu, ohne Rezept">
          <h2 className="eyebrow">Dazu, ohne Rezept</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {SIDE_FOODS.map((option) => {
              const food = current.foods?.find(
                (entry) => entry.label.toLowerCase() === option.label.toLowerCase(),
              );
              return (
                <form key={option.label} action={food ? removeSlotFood : addSlotFood} data-stays>
                  {where}
                  <input type="hidden" name="zurueck" value="woche" />
                  <input type="hidden" name="label" value={food?.label ?? option.label} />
                  {!food && option.shop && <input type="hidden" name="shop" value={option.shop} />}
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
          </div>
        </section>
      )}

      {mode === "replace" && meal !== "coffee" && (
        <section aria-label="Ohne Rezept">
          <h2 className="eyebrow">Ohne Rezept</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {MEALS_WITHOUT_RECIPE.map((option) => (
              <form key={option.label} action={markSlot} data-does="plan">
                {where}
                <input type="hidden" name="kind" value={option.kind} />
                <input type="hidden" name="label" value={option.label} />
                <SubmitButton className="chip">{option.label}</SubmitButton>
              </form>
            ))}
          </div>
        </section>
      )}

      <section className="mt-5" aria-label="Rezept suchen">
        <h2 className="eyebrow mb-2">Aus dem Kochbuch</h2>
        <FilterBar
          path="/woche"
          filter={filter}
          hidden={{ ...keep, ...filterParams({ ...filter, text: "" }) }}
          groups={panelGroups(listed.groups, href)}
          total={listed.results.length}
          chips={activeChips(listed.groups, href)}
          reset={reset}
          plan={{
            action: planRecipe,
            fields: { week, date, meal, mode, ...goOn },
            from,
            typed,
          }}
        />
      </section>

      {!browsing && (
        <section className="mt-5" aria-label="Ergebnisse">
          <p className="text-muted" role="status">
            {results.length === 0
              ? "Kein Rezept passt dazu."
              : results.length === 1
                ? "1 Rezept passt dazu"
                : `${results.length} Rezepte passen dazu`}
            {results.length > RESULTS && `. Die ersten ${RESULTS} davon:`}
          </p>
          {results.length === 0 && <WaysOut relax={listed.relax} href={href} />}
          {(results.length > 0 || (typed && filter.text.trim())) && (
            <div className="card mt-2 overflow-hidden">
              {results.length > 0 && (
                <ul className="divide-y divide-line">
                  {results.slice(0, RESULTS).map((recipe) => row(recipe))}
                </ul>
              )}
              {typed && filter.text.trim() && <TypedEntry entry={typed} text={filter.text} />}
            </div>
          )}
        </section>
      )}
      {list(
        "Vorschläge",
        suggestions.map((entry) => row(entry.recipe, whyText(entry.reasons) || undefined)),
      )}
      {list(
        "Favoriten",
        favorites.slice(0, 12).map((recipe) => row(recipe)),
      )}
      {list(
        "Ähnliche Rezepte",
        related.map((recipe) => row(recipe)),
      )}
    </div>
  );
}
