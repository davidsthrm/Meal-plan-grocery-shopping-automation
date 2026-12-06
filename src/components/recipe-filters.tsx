import Link from "next/link";
import type { ReactNode } from "react";
import { activeFilters, type FacetGroup } from "@/domain/library/facets";
import { filterParams, type RecipeFilter } from "@/domain/library/filter";
import { FilterChoices } from "./filter-choices";
import { CloseIcon } from "./icons";
import { LiveSearch, type TypedMeal } from "./live-search";

/**
 * The filters of every list of recipes, the same on Entdecken, Favoriten, "Alle Rezepte" and
 * the chooser of a meal: a few questions with one answer each (30 November 2026). From the
 * tablet width on they are words in the search row, each opening a short list at it; on a
 * phone "Filter" opens one sheet from the foot of the screen (`FilterChoices`). Each choice
 * says how many recipes it leaves.
 *
 * Every choice is a link that changes the address. A choice is on the moment it is tapped,
 * and the next one leads where both lead.
 */

/** A choice of the filter, with where it leads. */
interface PanelOption {
  key: string;
  label: string;
  count: number;
  on: boolean;
  href: string;
}

export interface PanelGroup {
  key: string;
  title: string;
  options: PanelOption[];
  /** At most one of its options is on; another replaces it. */
  single: boolean;
}

/** The address of a filter on a page, with what else the page keeps in it. */
export function filterHref(path: string, filter: RecipeFilter, keep: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...keep, ...filterParams(filter) }).toString();
  return query ? `${path}?${query}` : path;
}

/** The groups of `facets` as the filter shows them. */
export function panelGroups(
  groups: readonly FacetGroup[],
  href: (filter: RecipeFilter) => string,
): PanelGroup[] {
  return groups.map((group) => ({
    key: group.key,
    title: group.title,
    single: group.single,
    options: group.options.map((option) => ({
      key: option.key,
      label: option.label,
      count: option.count,
      on: option.on,
      href: href(option.filter),
    })),
  }));
}

/** The chips above the list for what is on. */
export function activeChips(
  groups: readonly FacetGroup[],
  href: (filter: RecipeFilter) => string,
): { key: string; label: string; href: string }[] {
  return activeFilters(groups).map((entry) => ({
    key: entry.key,
    label: entry.label,
    href: href(entry.without),
  }));
}

interface BarProps {
  path: string;
  filter: RecipeFilter;
  /** What rides along in the search form: the filter and what the page keeps. */
  hidden: Record<string, string>;
  groups: readonly PanelGroup[];
  /** How many recipes the list shows with the filter as it is. */
  total: number;
  /** "Rezept" and "Rezepte", or "Favorit" and "Favoriten". */
  noun?: [string, string];
  chips: readonly { key: string; label: string; href: string }[];
  /** The address without any filter, while one is on. */
  reset: string | null;
  plan?: {
    action: (form: FormData) => Promise<void>;
    fields: Record<string, string>;
    /** Where a recipe found is opened from (`src/lib/origin.ts`). */
    from?: string;
    /** Writing down what was typed as the meal, where the recipe wanted is not found. */
    typed?: TypedMeal;
  };
  placeholder?: string;
  /** The page's own button, at the row's end ("+ Rezept"). */
  action?: ReactNode;
}

/**
 * Above the list: the search field with the filter beside it, and on a phone what is on as
 * chips to take away; from the tablet width on the words say it themselves. Beside a button
 * of the page's own, "Filter" is its sign alone on a phone, where both words left the field
 * too narrow for "Titel oder Zutat".
 */
export function FilterBar({
  path,
  filter,
  hidden,
  groups,
  total,
  noun = ["Rezept", "Rezepte"],
  chips,
  reset,
  plan,
  placeholder,
  action,
}: BarProps) {
  const count = chips.length;
  return (
    <div className="space-y-2.5">
      {/* The field follows the address: emptied there, it starts empty here. */}
      <LiveSearch
        key={filter.text}
        path={path}
        hidden={hidden}
        filter={filter}
        plan={plan}
        placeholder={placeholder}
        extra={
          <>
            <FilterChoices
              groups={groups}
              total={total}
              noun={noun}
              reset={reset}
              compact={Boolean(action)}
            />
            {/* At the row's right end, also when the filter's words went on in a second line. */}
            {action && <div className="flex flex-none tablet:ml-auto">{action}</div>}
          </>
        }
      />
      {count > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 tablet:hidden"
          role="group"
          aria-label="Aktive Filter"
        >
          {chips.map((chip) => (
            <Link
              key={chip.key}
              href={chip.href}
              scroll={false}
              className="chip chip-on"
              aria-label={`${chip.label} entfernen`}
            >
              {chip.label}
              <CloseIcon />
            </Link>
          ))}
          {reset && count > 1 && (
            <Link
              href={reset}
              scroll={false}
              className="link link-quiet inline-flex min-h-11 items-center px-1 text-sm"
            >
              Alle entfernen
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * An empty list says what would bring recipes back: each filter that is on, left out, with
 * how many recipes there are then.
 */
export function WaysOut({
  relax,
  href,
  noun = ["Rezept", "Rezepte"],
}: {
  relax: readonly { key: string; label: string; count: number; without: RecipeFilter }[];
  href: (filter: RecipeFilter) => string;
  noun?: [string, string];
}) {
  if (relax.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Ohne einen Filter">
      {relax.map((entry) => (
        <li key={entry.key}>
          <Link href={href(entry.without)} scroll={false} className="chip">
            Ohne „{entry.label}“: {entry.count === 1 ? `1 ${noun[0]}` : `${entry.count} ${noun[1]}`}
          </Link>
        </li>
      ))}
    </ul>
  );
}
