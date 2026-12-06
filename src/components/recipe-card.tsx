import Link from "next/link";
import { FORWARD } from "@/lib/transitions";
import { sourceLabel } from "@/domain/library/source";
import type { ReactNode } from "react";
import { setFavorite } from "@/app/(app)/rezepte/actions";
import { pictogramFor } from "@/domain/library/pictogram";
import type { RecipeSummary } from "@/domain/library/summary";
import { recipeTone } from "@/lib/plan-text";
import { servingsText, timeText } from "@/lib/recipe-text";
import { FavoriteHeart } from "./favorite-heart";
import { ClockIcon, HeartIcon, WishIcon } from "./icons";
import { PictogramIcon } from "./pictogram";

/** What a card or a row says under the title: time and amount. */
export function RecipeFacts({ recipe }: { recipe: RecipeSummary }) {
  // Half the cookbooks print no time. Their recipes say how much work they are instead.
  const time = timeText(recipe);
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      {time && (
        <span className="inline-flex items-center gap-1">
          <ClockIcon />
          {time}
        </span>
      )}
      {recipe.servings && (
        <span>{servingsText(recipe.servings.min, recipe.servings.max, recipe.servings.unit)}</span>
      )}
    </span>
  );
}

/** A recipe's pictogram on the pastel of its kind: what tells two rows apart at a glance. */
export function RecipeBadge({
  recipe,
  className = "h-10 w-10",
}: {
  recipe: Pick<RecipeSummary, "title" | "category" | "proteinType" | "tags">;
  className?: string;
}) {
  return (
    <span className={`badge ${recipeTone(recipe)?.className ?? ""} ${className}`}>
      <PictogramIcon name={pictogramFor(recipe)} className="h-[68%] w-[68%]" />
    </span>
  );
}

/**
 * The marks a recipe carries: favourite, and wanted for one of the next weeks. A card shows
 * the favourite as its heart to tap instead.
 */
function Marks({ recipe, heart = true }: { recipe: RecipeSummary; heart?: boolean }) {
  const favorite = heart && recipe.isFavorite;
  if (!favorite && !recipe.wanted) return null;
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-accent">
      {recipe.wanted && (
        <span title="Möchte ich kochen">
          <WishIcon filled />
        </span>
      )}
      {favorite && (
        <span title="Favorit">
          <HeartIcon filled />
        </span>
      )}
    </span>
  );
}

/**
 * A recipe as a card on a shelf or in a grid, with a heart in its corner to make it a
 * favourite. The heart sits next to the link, not in it, so a tap on it opens nothing; both
 * lie in the card that lifts, so they move as one.
 */
export function RecipeCard({
  recipe,
  category,
  className = "",
  from = "",
  note,
}: {
  recipe: RecipeSummary;
  /**
   * The category as the household named it, above the title; none inside a group named after
   * it already. "Hauptgericht" too: left out, its empty line read as a category missing (30
   * November 2026).
   */
  category: string | null;
  className?: string;
  /** What puts it where it stands: "Mit Kürbis, Lauch" on the season's shelf. */
  note?: string;
  /** What says where the card stands, for the way back: see `lib/origin.ts`. */
  from?: string;
}) {
  const tone = recipeTone(recipe);
  return (
    <div
      className={`card lift relative flex min-h-44 flex-col overflow-hidden ${tone?.className ?? ""} ${className}`}
    >
      <Link
        href={`/rezepte/${recipe.id}${from}`}
        prefetch
        transitionTypes={[FORWARD]}
        className="flex flex-1 flex-col"
      >
        {/* A band in the colour of the kind: a shelf can be read at a glance. */}
        <span aria-hidden className="h-1.5 bg-(--kind,var(--color-line))" />
        <PictogramIcon name={pictogramFor(recipe)} className="watermark" />
        <span className="relative flex flex-1 flex-col gap-2 p-4">
          {/* Room on the right for the heart; a line of its own also without a category, so
              that the titles of a shelf stand at one height. */}
          <span className="flex items-start justify-between gap-2 pr-9">
            <span className="eyebrow">{category ?? "\u00a0"}</span>
            <Marks recipe={recipe} heart={false} />
          </span>
          <span className="line-clamp-3 text-lg leading-snug font-semibold">{recipe.title}</span>
          {note && <span className="line-clamp-1 text-sm font-semibold text-accent">{note}</span>}
          <span className="mt-auto space-y-1.5 pt-2">
            {/* Clear of the pictogram in the corner. */}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pr-16">
              {tone?.label && <span className="tag">{tone.label}</span>}
              <RecipeFacts recipe={recipe} />
            </span>
            {recipe.sourceBook && (
              <span className="block truncate pr-16 text-sm text-muted">
                {sourceLabel(recipe.sourceBook, recipe.sourceEdition)}
              </span>
            )}
          </span>
        </span>
      </Link>
      <form action={setFavorite} className="absolute top-2.5 right-1.5">
        <input type="hidden" name="recipe" value={recipe.id} />
        <input type="hidden" name="favorite" value={recipe.isFavorite ? "0" : "1"} />
        <FavoriteHeart favorite={recipe.isFavorite} title={recipe.title} />
      </form>
    </div>
  );
}

/** A recipe as a row of a list, with room for something to do with it. */
export function RecipeRow({
  recipe,
  category,
  note,
  from = "",
  children,
}: {
  recipe: RecipeSummary;
  category: string | null;
  /** Where the recipe is opened from, for its way back (`src/lib/origin.ts`). */
  from?: string;
  /** A line under the facts, such as why the recipe is suggested. */
  note?: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Link
        href={`/rezepte/${recipe.id}${from}`}
        prefetch
        transitionTypes={[FORWARD]}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <RecipeBadge recipe={recipe} />
        {/* The name, which a recipe is chosen by, has two lines and breaks where a compound
            joins; the facts keep to one line, where a fact that does not fit is left out
            whole, the kind of dish first (the line is one line high, the rest wraps out of
            sight); the reasons are quiet, as on the plan. Cut to one line, "Spinat-Cannell…"
            said less than three lines of facts and four of green reasons under it, and a line
            cut at its edge read "4 Portion" (audit, 24 November 2026). */}
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            <span className="dish-name line-clamp-2 min-w-0 font-semibold">{recipe.title}</span>
            <Marks recipe={recipe} />
          </span>
          <span className="mt-0.5 flex max-h-[1lh] flex-wrap items-center gap-x-3 overflow-hidden text-sm whitespace-nowrap text-muted [&_span]:truncate [&>:first-child]:contents">
            <RecipeFacts recipe={recipe} />
            {category && <span>{category}</span>}
          </span>
          {note && <span className="mt-0.5 block text-sm text-muted">{note}</span>}
        </span>
      </Link>
      {children}
    </li>
  );
}
