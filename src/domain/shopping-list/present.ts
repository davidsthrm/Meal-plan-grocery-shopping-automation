import { aisleSortOrder, type AisleGroup, type CatalogIndex, type Shop } from "../catalog";
import { convert } from "../units";
import { formatLine, labelFor } from "./format";
import type { Amount, LineState, LineStatus, ShoppingLine } from "./types";

/** A line with the household's changes applied. */
export interface ViewLine {
  line: ShoppingLine;
  /** The line as it reads on the list. */
  text: string;
  /** The amount in front of the name: the one written by hand, or the plan's. */
  purchase: Amount | null;
  /** True when the household wrote an amount of its own over the plan's. */
  edited: boolean;
  shopId: string;
  /** The supermarket chosen for it this week, if one was. */
  chosenShopId: string | null;
  note: string | null;
  atHome: boolean;
  /** Bought, in full or in part. */
  checked: boolean;
  status: LineStatus;
  /** What was bought where it differs from the plan. Null where it was bought as planned. */
  bought: { name: string | null; amount: Amount | null } | null;
  /** For a line bought in part: what became of the rest. */
  remainder: LineState["remainder"] | null;
  removedReason: string | null;
}

/** Something on a note that was not bought on purpose: removed, or the rest discarded. */
export interface NotBought {
  view: ViewLine;
  /** How much of it was not bought, where that is known. */
  amount: Amount | null;
}

export interface ListView {
  /** To buy on the shopping day: by shop, then aisle group, in the configured order. */
  shops: { shop: Shop; groups: { aisleGroup: AisleGroup; lines: ViewLine[] }[] }[];
  /** To buy fresh later in the week, ordered by the day they are needed. */
  later: ViewLine[];
  /** Already at home. Not on the list, but listed in the "Haben wir schon?" step. */
  atHome: ViewLine[];
}

/** Applies what the household changed on a line. Their changes win over the defaults. */
export function resolveLine(line: ShoppingLine, state: LineState = {}): ViewLine {
  const note = state.note !== undefined ? state.note : line.note;
  const edited = Boolean(state.amount);
  const purchase = state.amount ?? line.purchase;
  const label = edited ? labelFor(line.forms, line.label, purchase) : line.label;
  const checked = state.checked ?? false;
  const status: LineStatus = checked
    ? state.remainder
      ? "partially_bought"
      : "bought"
    : state.removed
      ? "removed"
      : "open";
  return {
    line,
    text: formatLine(label, purchase, note),
    purchase,
    edited,
    shopId: state.shopId ?? line.shopId,
    chosenShopId: state.shopId ?? null,
    note,
    atHome: state.atHome ?? line.defaultAtHome,
    checked,
    status,
    bought: checked && state.bought ? state.bought : null,
    remainder: status === "partially_bought" ? (state.remainder ?? null) : null,
    removedReason: status === "removed" ? (state.removedReason ?? null) : null,
  };
}

/**
 * A line bought stays what was bought, and what the plan needs beyond it is a line of its
 * own, open on the same note: "250 g Champignons" ticked and "250 g Champignons" to buy,
 * where Thursday's dinner went from four persons to eight after Monday's errand. A meal
 * keeps when it was planned, so its amounts stay on the errand that bought for it, and the
 * ticked line grew with them: the note stayed done, and the other 250 g stood on no note
 * (review, 29 November 2026). What cannot be taken from what was bought (pieces bought,
 * grams needed; bought without an amount) is open whole. Where the plan needs less, the
 * line says what was bought. A line whose amount was written by hand keeps it, and one
 * bought before purchases kept what they covered is bought as it stands. The rest has a
 * key of its own (`restKey`): it is ticked, removed or at home by itself, and what the plan
 * adds after it is bought is its rest in turn.
 */
export function withRests(
  lines: readonly ShoppingLine[],
  states: Readonly<Record<string, LineState>>,
): ShoppingLine[] {
  return lines.flatMap((line) => splitBought(line, states));
}

function splitBought(
  line: ShoppingLine,
  states: Readonly<Record<string, LineState>>,
): ShoppingLine[] {
  const state = states[line.key];
  if (!state?.checked || state.covers === undefined || state.amount) return [line];
  const { covers } = state;
  const more = beyond(covers, line.purchase);
  if (!more && sameAmount(covers, line.purchase)) return [line];
  // The exact sums and packs are those of the whole plan: on these lines they would mislead.
  const as = (key: string, purchase: Amount | null): ShoppingLine => ({
    ...line,
    key,
    purchase,
    label: labelFor(line.forms, line.label, purchase),
    packs: null,
    amounts: [],
  });
  const asBought = as(line.key, covers);
  if (!more) return [asBought];
  // At home or not as the line it is the rest of: a staple bought is not at home.
  const rest = {
    ...as(restKey(line.key, covers), more),
    defaultAtHome: state.atHome ?? line.defaultAtHome,
  };
  return [asBought, ...splitBought(rest, states)];
}

/** What is needed beyond what was bought. The whole need where the two do not convert. */
function beyond(covers: Amount | null, need: Amount | null): Amount | null {
  if (!need) return null;
  const had = covers ? convert(covers.quantity, covers.unit, need.unit) : null;
  if (had === null) return need;
  const more = Math.round((need.quantity - had) * 1000) / 1000;
  return more > 0 ? { quantity: more, unit: need.unit } : null;
}

function sameAmount(a: Amount | null, b: Amount | null): boolean {
  return a === null || b === null ? a === b : a.quantity === b.quantity && a.unit === b.unit;
}

/** The key of what is needed beyond a purchase: "ingwer@main+250g". */
export function restKey(key: string, covers: Amount | null): string {
  return `${key}+${covers ? `${covers.quantity}${covers.unit}` : ""}`;
}

/** Whether a line is what the plan needs beyond a purchase (`withRests`). */
export function isRest(key: string): boolean {
  return key.includes("+");
}

/**
 * What of a line bought in part was not bought: the planned amount less the bought one,
 * where both are in units that convert. Null where that cannot be said.
 */
export function restOf(view: ViewLine): Amount | null {
  const bought = view.bought?.amount;
  const planned = view.purchase;
  if (!bought || !planned) return null;
  const inPlanned = convert(bought.quantity, bought.unit, planned.unit);
  if (inPlanned === null || inPlanned >= planned.quantity) return null;
  return { quantity: Math.round((planned.quantity - inPlanned) * 1000) / 1000, unit: planned.unit };
}

/**
 * What a note did not buy on purpose: every line removed, and the rest of every line
 * bought in part whose rest was discarded. What was moved to another note is not among
 * them: it is still to be bought.
 */
export function notBoughtOf(resolved: readonly ViewLine[]): NotBought[] {
  return resolved
    .flatMap((view): NotBought[] => {
      if (view.atHome) return [];
      if (view.status === "removed") return [{ view, amount: view.purchase }];
      if (view.status === "partially_bought" && view.remainder?.kind === "discarded") {
        return [{ view, amount: restOf(view) }];
      }
      return [];
    })
    .sort((a, b) => byLabel(a.view, b.view));
}

/** Lines in the order of their names, as a German reader expects them. */
export const byLabel = (a: ViewLine, b: ViewLine) => a.line.label.localeCompare(b.line.label, "de");

/**
 * Turns the generated lines and the household's changes into the list as it is shown and
 * printed. Lines keep no order of their own: grouping and order come from the catalog.
 */
export function presentList(
  lines: ShoppingLine[],
  states: Record<string, LineState>,
  index: CatalogIndex,
): ListView {
  const resolved = lines.map((line) => resolveLine(line, states[line.key]));
  const toBuy = resolved.filter((v) => !v.atHome && v.status !== "removed");
  const shopOrder = (shopId: string) =>
    index.shopById.get(shopId)?.sortOrder ?? Number.MAX_SAFE_INTEGER;

  const shops = [...index.catalog.shops]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((shop) => {
      const inShop = toBuy.filter((v) => v.line.trip === "main" && v.shopId === shop.id);
      const groups = [...index.catalog.aisleGroups]
        .sort((a, b) => aisleSortOrder(index, shop.id, a.id) - aisleSortOrder(index, shop.id, b.id))
        .map((aisleGroup) => ({
          aisleGroup,
          lines: inShop.filter((v) => v.line.aisleGroupId === aisleGroup.id).sort(byLabel),
        }))
        .filter((group) => group.lines.length > 0);
      return { shop, groups };
    })
    .filter((section) => section.groups.length > 0);

  const later = toBuy
    .filter((v) => v.line.trip === "later")
    .sort(
      (a, b) =>
        (a.line.neededBy ?? "").localeCompare(b.line.neededBy ?? "") ||
        shopOrder(a.shopId) - shopOrder(b.shopId) ||
        byLabel(a, b),
    );

  return { shops, later, atHome: resolved.filter((v) => v.atHome).sort(byLabel) };
}

export interface AisleView {
  /**
   * What is to buy, by kind of grocery, in the household's order. What is bought shortly
   * before it is needed stands among the rest, after the line bought on the day itself.
   */
  groups: { aisleGroup: AisleGroup; lines: ViewLine[] }[];
  /** Already at home. Not on the list, but listed under "Haben wir schon". */
  atHome: ViewLine[];
  /** "Nicht gekaufte Einträge": removed, or the rest discarded. */
  notBought: NotBought[];
}

/**
 * A note as one walk through a shop: grouped by kind of grocery only, whichever shop each
 * thing comes from. This is the list the household uses while it does not plan by shop.
 */
export function presentByAisle(
  lines: ShoppingLine[],
  states: Record<string, LineState>,
  index: CatalogIndex,
): AisleView {
  const resolved = lines.map((line) => resolveLine(line, states[line.key]));
  const toBuy = resolved.filter((view) => !view.atHome && view.status !== "removed");
  const inOrder = (a: ViewLine, b: ViewLine) =>
    byLabel(a, b) ||
    Number(a.line.trip === "later") - Number(b.line.trip === "later") ||
    (a.line.neededBy ?? "").localeCompare(b.line.neededBy ?? "");
  return {
    groups: [...index.catalog.aisleGroups]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((aisleGroup) => ({
        aisleGroup,
        lines: toBuy.filter((view) => view.line.aisleGroupId === aisleGroup.id).sort(inOrder),
      }))
      .filter((group) => group.lines.length > 0),
    atHome: resolved.filter((view) => view.atHome).sort(byLabel),
    notBought: notBoughtOf(resolved),
  };
}
