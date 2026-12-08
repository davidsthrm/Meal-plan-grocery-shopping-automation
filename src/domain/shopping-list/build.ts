import type { CatalogIndex, Ingredient, Place } from "../catalog";
import { convertFor, nameForOne, normalizeName, wholesOf } from "../catalog";
import { addDays, mondayOf, type IsoDate } from "../dates";
import { cookedServings, type PlanExtra, type PlanSlot, type SlotItem } from "../plan";
import { scaleFactor, shoppingAmount, type Recipe } from "../recipe";
import {
  baseUnitOf,
  convert,
  dimensionOf,
  tidy,
  type Amount,
  type Dimension,
  type Unit,
} from "../units";
import { productName } from "../import/tidy-proposals";
import { parseFreeEntry } from "./free-entry";
import { labelFor } from "./format";
import { naturalStep, packsFor, purchaseFor, roundUpTo } from "./rounding";
import { assignTrip, noteId, type Assignment, type ErrandRules, type ShoppingTrip } from "./trips";
import {
  daysOf,
  type Contribution,
  type ContributionSource,
  type ManualEntry,
  type ShoppingLine,
  type Trip,
} from "./types";

export interface BuildInput extends ErrandRules {
  index: CatalogIndex;
  recipes: Recipe[];
  slots: PlanSlot[];
  /** Recipes the week needs outside its meals. */
  extras?: PlanExtra[];
  /** The household's errands around the planned meals, in order. At least one. */
  trips: readonly ShoppingTrip[];
  /** The supermarket day the extras without a day are bought on. Without one, the first. */
  extrasDate?: IsoDate;
  manualEntries?: ManualEntry[];
  /**
   * Lines the household decided to buy on another errand: the note a line would be on by
   * itself and its key (see `moveKey`), to the note it was moved to.
   */
  moves?: ReadonlyMap<string, ShoppingTrip>;
}

/**
 * A line's key without the dimension of an amount that could not be merged: the lines
 * "ingwer@main" and "ingwer@main#Stück" are one thing to move. Only that dimension follows
 * a "#", and it may be a word with umlauts.
 */
export function partKey(lineKey: string): string {
  return lineKey.replace(/#[^#]*$/, "");
}

/** When something was put on the plan: the day, and the moment where that is known. */
type Planned = Pick<SlotItem, "plannedOn" | "plannedAt">;

/** How a moved line is looked up: by the note it would be on by itself, and its key. */
export function moveKey(origin: ShoppingTrip, lineKey: string): string {
  return `${noteId(origin)}|${partKey(lineKey)}`;
}

/**
 * The notes the parts of a line would be on by themselves, once each. A part moved here
 * from another note says so; one that says nothing is at home on `note`.
 */
export function originsOf(line: Pick<ShoppingLine, "contributions">, note: ShoppingTrip) {
  const origins = new Map<string, ShoppingTrip>();
  for (const { origin } of line.contributions) {
    const trip = origin ?? note;
    origins.set(noteId(trip), { date: trip.date, place: trip.place });
  }
  return [...origins.values()];
}

/**
 * Converts an amount to the ingredient's default unit, or returns null if there is no path.
 * Parts add up through their whole: 4 Frühlingszwiebeln are 4/7 Bund. For an ingredient
 * bought in packs, "2 Packungen" means two packs. A bare "2" means two packs only where it
 * was typed onto a note (`typed`): "2x Garnelen". In a recipe it counts pieces, and "4
 * Riesengarnelen" are four prawns, not four packs of 225 g.
 */
export function toDefaultUnit(
  ingredient: Ingredient,
  amount: Amount,
  typed = false,
): number | null {
  const direct = convertFor(ingredient, amount, ingredient.defaultUnit);
  if (direct !== null) return direct;
  const meansPacks =
    ingredient.buyingMode === "pack" &&
    (amount.unit === "Packung" || (typed && amount.unit === "Stück"));
  return meansPacks && ingredient.packSize ? amount.quantity * ingredient.packSize : null;
}

/**
 * Amounts too small to shop for: a spoonful, a pinch or a handful. One that cannot be added
 * to the rest counts as "some". A line kept in one of these units shows no amount, nor does
 * one asked for by them only of what is bought as it is or at home anyway (`nameAlone`).
 */
const SPOONFULS: ReadonlySet<Unit> = new Set(["EL", "TL", "Prise", "Msp", "Handvoll"]);

/**
 * Whether a recipe's amount that cannot be added to the rest says only "some". So do pieces
 * of something measured by volume or by the spoon, and bought as it is: the juice of a lemon
 * is read as one piece of lemon juice and was "1x Zitronensaft", eight juniper berries "8x
 * Wacholderbeeren" (November 2026). A bottle, a jar or a packet is bought whole and keeps
 * its line: "1x Rotwein". And so do leaves, pieces or grams of what is bought by the bunch,
 * where the line has bunches (`bunched`): "10x Basilikum" stood beside "1 Bund Basilikum"
 * (David, 24 November 2026). Alone, "200 g Frühlingszwiebeln" keep their amount. Only a
 * recipe reads amounts so: "2 Orangensaft" typed onto a note, or two for a Vesper, buy two.
 */
function countsAsSome(
  ingredient: Ingredient,
  contribution: Contribution,
  bunched: boolean,
): boolean {
  const { amount, source } = contribution;
  if (!amount || (source.type !== "recipe" && source.type !== "extra")) return false;
  const measured =
    dimensionOf(ingredient.defaultUnit) === "volume" || SPOONFULS.has(ingredient.defaultUnit);
  if (amount.unit === "Stück" && measured && ingredient.buyingMode === "none") return true;
  return (
    bunched &&
    ingredient.defaultUnit === "Bund" &&
    (amount.unit === "Blatt" || amount.unit === "Stück" || dimensionOf(amount.unit) === "mass")
  );
}

/**
 * Whether a food was named as one piece of something bought by the piece: "Gurke", where the
 * catalog says "Gurken". Named in the plural ("Tomaten"), it stays a name without an amount.
 */
function namesOnePiece(ingredient: Ingredient, label: string): boolean {
  if (ingredient.buyingMode !== "count") return false;
  const one = nameForOne(ingredient);
  return (
    one !== ingredient.name &&
    normalizeName(label) === normalizeName(one) &&
    toDefaultUnit(ingredient, { quantity: 1, unit: "Stück" }) !== null
  );
}

interface Bucket {
  ingredient: Ingredient;
  /** The note the line is on: a place on a day. */
  shoppingDate: IsoDate;
  place: Place;
  trip: Trip;
  /** Where it is bought when that is not where the catalog says. */
  shopId: string | null;
  contributions: Contribution[];
  notes: string[];
  /** Words typed in front of the name that describe it: "Grüne" Weintrauben. */
  described: string[];
}

function neededBy(contributions: Contribution[]): IsoDate | null {
  return daysOf(contributions)[0] ?? null;
}

/** A part whose own name the line already goes by. */
function withoutOwnName(contribution: Contribution): Contribution {
  const part = { ...contribution };
  delete part.ownName;
  return part;
}

/** The recipes' own name of a line's product, where every part of the line has the same. */
function ownWord(contributions: readonly Contribution[]): string | null {
  const word = contributions[0]?.ownName;
  return word && contributions.every((c) => c.ownName === word) ? word : null;
}

function isOptional(contributions: Contribution[]): boolean {
  return contributions.length > 0 && contributions.every((c) => c.optional);
}

/** One line per ingredient and trip, and one more per shop it is bought at on purpose. */
function bucketKey(ingredient: Ingredient, trip: Trip, shopId: string | null): string {
  return shopId ? `${ingredient.id}@${trip}@${shopId}` : `${ingredient.id}@${trip}`;
}

/** What the parts of one line add up to. */
interface Sums {
  /** The parts that add up in the ingredient's default unit, and those without a quantity. */
  primary: Contribution[];
  /** Their sum in the default unit. Null when none of them has a quantity that converts. */
  sum: number | null;
  /** True when a part asks for no quantity, or for "some" that cannot be added. */
  hasUnquantified: boolean;
  /**
   * Whether everything with an amount asks for a spoonful or a pinch: then a pantry staple
   * or what is bought as it is shows no amount, three tablespoons of oil are "Öl", not
   * "45 ml Öl".
   */
  bySpoonOnly: boolean;
  /** The parts that add up, one sum per part and unit as asked: "1 Bund", "4 Stück". */
  asked: ShoppingLine["amounts"];
  /** Amounts with no conversion path: one exact sum per dimension, in its base unit. */
  apart: { dimension: Dimension; exact: Amount; contributions: Contribution[] }[];
}

function sumUp(ingredient: Ingredient, contributions: readonly Contribution[]): Sums {
  const primary: Contribution[] = [];
  let sum: number | null = null;
  let hasUnquantified = false;
  let bySpoonOnly = true;
  const asked = new Map<string, ShoppingLine["amounts"][number]>();
  const apart = new Map<Dimension, { sum: number; contributions: Contribution[] }>();
  // Whether something on the line adds up in the default unit: a bunch's line has bunches.
  const bunched = contributions.some(
    ({ amount, source }) =>
      amount !== null && toDefaultUnit(ingredient, amount, source.type === "manual") !== null,
  );

  for (const contribution of contributions) {
    const { amount } = contribution;
    if (amount === null) {
      hasUnquantified = true;
      primary.push(contribution);
      continue;
    }
    const spoonful = SPOONFULS.has(amount.unit);
    const inDefault = toDefaultUnit(ingredient, amount, contribution.source.type === "manual");
    if (inDefault !== null) {
      sum = (sum ?? 0) + inDefault;
      if (!spoonful) bySpoonOnly = false;
      primary.push(contribution);
      const { of, amount: part } = contribution.part ?? { amount };
      if (part) {
        const key = `${of ?? ""}|${part.unit}`;
        const before = asked.get(key)?.quantity ?? 0;
        asked.set(key, {
          quantity: tidy(before + part.quantity),
          unit: part.unit,
          ...(of && { of }),
        });
      }
      continue;
    }
    // A spoonful or a pinch of something bought by weight or by the piece changes nothing
    // about what to buy, nor does the juice of a lemon where the juice is bought as it is.
    // It counts as "some", and does not become a line of its own that would read "55 ml
    // Butter" or "1x Zitronensaft".
    if (spoonful || countsAsSome(ingredient, contribution, bunched)) {
      hasUnquantified = true;
      primary.push(contribution);
      continue;
    }
    const dimension = dimensionOf(amount.unit);
    const group = apart.get(dimension) ?? { sum: 0, contributions: [] };
    group.sum += convert(amount.quantity, amount.unit, baseUnitOf(dimension)) as number;
    group.contributions.push(contribution);
    apart.set(dimension, group);
  }

  return {
    primary,
    sum,
    hasUnquantified,
    bySpoonOnly,
    asked: [...asked.values()],
    apart: [...apart].map(([dimension, group]) => ({
      dimension,
      exact: { quantity: tidy(group.sum), unit: baseUnitOf(dimension) },
      contributions: group.contributions,
    })),
  };
}

function linesForBucket(bucket: Bucket): ShoppingLine[] {
  const { ingredient, trip } = bucket;
  const { primary, sum, hasUnquantified, bySpoonOnly, asked, apart } = sumUp(
    ingredient,
    bucket.contributions,
  );
  // What describes a typed thing stands in front of its name, as written: "Grüne Weintrauben"
  // read "Weintrauben Grüne" (November 2026).
  const before = bucket.described.join(", ");
  const named = (name: string) => (before ? `${before} ${name}` : name);
  const catalogForms = { one: named(nameForOne(ingredient)), many: named(ingredient.name) };
  // A line goes by its recipes' own name where all of them call the product so: merged into
  // Physalis, "Kapstachelbeeren" still reads as the recipe says (7 December 2026). Where the
  // names differ, it goes by the catalog's, and each part says what its recipe calls it.
  const naming = (parts: Contribution[]) => {
    const word = ownWord(parts);
    return word
      ? {
          forms: { one: named(word), many: named(word) },
          contributions: parts.map(withoutOwnName),
        }
      : { forms: catalogForms, contributions: parts };
  };
  const common = {
    ingredientId: ingredient.id,
    shoppingDate: bucket.shoppingDate,
    place: bucket.place,
    trip,
    shopId: bucket.shopId ?? ingredient.preferredShopId,
    shopByChoice: bucket.shopId !== null,
    aisleGroupId: ingredient.aisleGroupId,
  };
  // What someone put on the list on purpose is not assumed to be at home.
  const askedFor = bucket.contributions.some(
    (c) => c.source.type === "manual" || c.source.type === "food",
  );
  const defaultAtHome = ingredient.isPantryStaple && !askedFor;
  // A note that a describing word in front already says is said once: typed "Bio Zitronen"
  // and a recipe's zest read "1x Bio Zitrone Bio" (November 2026).
  const said = bucket.described.join(" ").toLowerCase().split(" ");
  const notes = bucket.notes.filter((each) => !said.includes(each.toLowerCase()));
  const note = notes.length > 0 ? notes.join(", ") : null;
  const key = bucketKey(ingredient, trip, bucket.shopId);
  // The day it is needed is said only for what goes bad: tomatoes and yoghurt are bought
  // close to their meal, flour is simply on the list.
  const dated = trip === "later" && ingredient.shelfLifeDays !== null;

  const lines: ShoppingLine[] = [];
  if (primary.length > 0) {
    // The amount needed stands in front of the name whenever it is known, whatever the
    // ingredient is bought as: "200 g Crème fraîche", "1x Schalotte", "400 g Champignons".
    // Without its amount the household did not know how much (October 2026). But nobody
    // buys a part of what is kept in spoons, nor two spoonfuls of what is bought as it is or
    // at home anyway: "Limettensaft", "Zitronensaft", "Öl". It read "10 EL Limettensaft"
    // ("you can't buy parts of Limettensaft", David, November 2026). Six tablespoons of
    // Schmand, which comes in packs, are bought: "90 g Schmand".
    const nameAlone =
      SPOONFULS.has(ingredient.defaultUnit) ||
      (bySpoonOnly && (ingredient.isPantryStaple || ingredient.buyingMode === "none"));
    const purchase = sum !== null && !nameAlone ? purchaseFor(ingredient, sum) : null;
    // What is bought whole says what it was asked for in: "Genau: 8 Zehen".
    const bySum = !ingredient.whole?.unit && !primary.some((c) => c.part);
    const { forms, contributions } = naming(primary);
    lines.push({
      ...common,
      forms,
      label: labelFor(forms, ingredient.name, purchase),
      key,
      neededBy: dated ? neededBy(primary) : null,
      purchase,
      packs: sum !== null ? packsFor(ingredient, sum) : null,
      amounts:
        sum === null ? [] : bySum ? [{ quantity: tidy(sum), unit: ingredient.defaultUnit }] : asked,
      hasUnquantified,
      contributions,
      note,
      defaultAtHome,
      optional: isOptional(primary),
    });
  }
  for (const { dimension, exact, contributions: parts } of apart) {
    const { forms, contributions } = naming(parts);
    const purchase = {
      quantity: roundUpTo(exact.quantity, naturalStep(exact.quantity, exact.unit)),
      unit: exact.unit,
    };
    lines.push({
      ...common,
      forms,
      label: labelFor(forms, ingredient.name, purchase),
      key: `${key}#${dimension}`,
      neededBy: dated ? neededBy(contributions) : null,
      purchase,
      packs: null,
      amounts: [exact],
      hasUnquantified: false,
      contributions,
      // The note belongs to the main line. Without one, it must not get lost.
      note: primary.length > 0 ? null : note,
      defaultAtHome,
      optional: isOptional(contributions),
    });
  }
  return lines;
}

/**
 * Builds the shopping lists for a set of planned meals: scale each recipe, map every line to
 * its catalog ingredient, decide which errand buys it, sum per ingredient and errand, and
 * round for purchase.
 *
 * The result holds the lines of every note, each naming its day and place, including pantry
 * staples. What the household has at home and has checked off is applied afterwards, see
 * `present.ts`.
 */
export function buildShoppingList(input: BuildInput): ShoppingLine[] {
  const { index, trips } = input;
  const { catalog } = index;
  if (trips.length === 0) throw new Error("a shopping list needs a shopping day");
  const first = trips.find((trip) => trip.place === "supermarket") ?? trips[0];
  const extrasOn: Assignment = {
    date: input.extrasDate ?? first.date,
    place: input.extrasDate ? "supermarket" : first.place,
    trip: "main",
  };
  const recipeById = new Map(input.recipes.map((r) => [r.id, r]));
  const buckets = new Map<string, Bucket>();
  // Lines without a catalog ingredient: unmapped recipe lines and free text.
  const loose = new Map<string, ShoppingLine>();

  /** The errand that buys an ingredient for a meal on `date`. */
  const errandFor = (
    ingredient: Ingredient | undefined,
    date: IsoDate,
    planned: Planned,
    lunch: boolean,
    shopId?: string | null,
  ): Assignment =>
    assignTrip(
      {
        date,
        plannedOn: planned.plannedOn,
        plannedAt: planned.plannedAt,
        lunch,
        fresh: ingredient
          ? (index.aisleGroupById.get(ingredient.aisleGroupId)?.freshPlace ?? null)
          : null,
        // A shop named on purpose says where: bread for a cold supper from the bakery.
        at: shopId ? (index.shopById.get(shopId)?.kind ?? null) : null,
        shelfLifeDays: ingredient?.shelfLifeDays ?? null,
      },
      trips,
      {
        onDemand: input.onDemand,
        butcherDays: input.butcherDays,
        doneAt: input.doneAt,
        firstErrandFrom: input.firstErrandFrom,
      },
    ) as Assignment;

  /**
   * The errand that buys an extra without a day: the week's first supermarket day, unless
   * that errand was done before the extra was added. Then the week's next supermarket day
   * that was not, or shortly before, as for a meal.
   */
  const extrasErrand = (planned: Planned): Assignment => {
    const doneBefore = (trip: ShoppingTrip) => {
      const done = input.doneAt?.get(noteId(trip));
      return done !== undefined && planned.plannedAt != null && planned.plannedAt > done;
    };
    if (!doneBefore(extrasOn)) return extrasOn;
    const weekEnd = addDays(mondayOf(extrasOn.date), 6);
    const next = trips.find(
      (trip) =>
        trip.place === "supermarket" &&
        trip.date > extrasOn.date &&
        trip.date <= weekEnd &&
        !doneBefore(trip),
    );
    return next ? { ...next, trip: "main" } : { ...extrasOn, trip: "later" };
  };

  /** Where a line ends up: on its own note, or on the one the household moved it to. */
  const settle = (on: Assignment, lineKey: string): Assignment => {
    const target = input.moves?.get(moveKey(on, lineKey));
    return target ? { ...target, trip: on.trip } : on;
  };

  const add = (
    ingredient: Ingredient,
    origin: Assignment,
    contribution: Contribution,
    note?: string,
    shop?: string | null,
    described?: string,
  ) => {
    // A shop that is the catalog's own is no exception.
    const shopId = shop && shop !== ingredient.preferredShopId ? shop : null;
    const lineKey = bucketKey(ingredient, origin.trip, shopId);
    const on = settle(origin, lineKey);
    const key = `${noteId(on)}|${lineKey}`;
    const bucket = buckets.get(key) ?? {
      ingredient,
      shoppingDate: on.date,
      place: on.place,
      trip: on.trip,
      shopId,
      contributions: [],
      notes: [],
      described: [],
    };
    bucket.contributions.push({
      ...contribution,
      origin: { date: origin.date, place: origin.place },
    });
    if (note && !bucket.notes.includes(note)) bucket.notes.push(note);
    if (described && !bucket.described.includes(described)) bucket.described.push(described);
    buckets.set(key, bucket);
  };

  const addLoose = (
    lineKey: string,
    label: string,
    origin: Assignment,
    contribution: Contribution,
    entry?: { shopId?: string | null; aisleGroupId?: string | null },
  ) => {
    const on = settle(origin, lineKey);
    const key = `${noteId(on)}|${lineKey}`;
    const line = loose.get(key) ?? {
      key: lineKey,
      ingredientId: null,
      forms: null,
      label,
      shoppingDate: on.date,
      place: on.place,
      trip: on.trip,
      neededBy: null,
      shopId: entry?.shopId ?? catalog.defaultShopId,
      shopByChoice: Boolean(entry?.shopId),
      aisleGroupId: entry?.aisleGroupId ?? catalog.fallbackAisleGroupId,
      purchase: null,
      packs: null,
      amounts: [],
      hasUnquantified: true,
      contributions: [],
      note: null,
      defaultAtHome: false,
      optional: false,
    };
    line.contributions.push({
      ...contribution,
      origin: { date: origin.date, place: origin.place },
    });
    // A typed line with a number in front buys that many: "4 Ingwer-Shots" is "4x
    // Ingwer-Shots". Written twice in one unit, the amounts add up; otherwise none is shown.
    // Rounded as any other line: what is counted is bought whole, three quarters of a Seele
    // for one person is one, and ⅛ l Hühnerbrühe is not "0,13 l". Of spoonfuls the name
    // alone: "0,5 TL Pimentpulver" was the line.
    const amounts = line.contributions.map((part) => part.amount);
    const unit = amounts[0]?.unit;
    if (unit && amounts.every((amount) => amount?.unit === unit)) {
      const exact = tidy(amounts.reduce((total, a) => total + (a?.quantity ?? 0), 0));
      line.amounts = [{ quantity: exact, unit }];
      line.purchase = SPOONFULS.has(unit)
        ? null
        : { quantity: roundUpTo(exact, naturalStep(exact, unit)), unit };
      line.hasUnquantified = false;
    } else {
      line.amounts = [];
      line.purchase = null;
      line.hasUnquantified = true;
    }
    loose.set(key, line);
  };

  /**
   * Adds every line of a recipe, scaled, as needed on `date`. Without a date it is bought
   * with the extras that have none.
   */
  const addRecipe = (
    recipe: Recipe,
    servings: number,
    source: ContributionSource,
    date: IsoDate | null,
    planned: Planned,
  ) => {
    const factor = scaleFactor(recipe.servings, servings);
    const plannedAt = planned.plannedAt ?? null;
    for (const line of recipe.ingredients) {
      if (line.alternativeTo !== null) continue;
      const ingredient = line.ingredientId
        ? index.ingredientById.get(line.ingredientId)
        : undefined;
      const lunch = source.type === "recipe" && source.meal === "lunch";
      const errand = (bought?: Ingredient) =>
        date ? errandFor(bought, date, planned, lunch) : extrasErrand(planned);
      if (!ingredient) {
        // Not in the catalog yet ("Neue Zutaten"): bought by the name it is proposed with, or
        // read from the printed line, and as much as the meal needs. Shown as printed,
        // "0,75 Seele" stood on the list for one person whatever the meal was planned for.
        const name = line.proposedName ?? productName(line.originalText);
        const quantity = line.quantityMax ?? line.quantity;
        const contribution = {
          source,
          amount:
            quantity !== null && line.unit !== null
              ? { quantity: tidy(quantity * factor), unit: line.unit }
              : null,
          originalText: line.originalText,
          optional: line.optional,
          plannedAt,
        };
        addLoose(`unmapped:${normalizeName(name)}`, name, errand(), contribution);
        continue;
      }
      const base = shoppingAmount(line, ingredient.defaultUnit, ingredient.gramsPer);
      const amount = base && { quantity: tidy(base.quantity * factor), unit: base.unit };
      const contribution = {
        source,
        amount,
        originalText: line.originalText,
        plannedAt,
        optional: line.optional,
      };
      const ownName = line.ownName ?? undefined;
      // Zest is bought as its fruit, an organic one, and adds up with what else needs the
      // fruit (David, 22 November 2026). Without an amount it takes one, and says so among
      // what was asked for: "Schale von 1 Zitrone" says so in its name.
      const id = ingredient.whole?.ingredientId;
      const fruit = id ? index.ingredientById.get(id) : undefined;
      const wholes = amount ? wholesOf(ingredient, amount) : 1;
      if (fruit && wholes !== null) {
        const part = {
          of: ownName ?? ingredient.name,
          amount: amount ?? { quantity: 1, unit: "Stück" },
        };
        const inWholes = { quantity: tidy(wholes), unit: fruit.defaultUnit };
        add(fruit, errand(fruit), { ...contribution, amount: inWholes, part }, "Bio");
        continue;
      }
      add(ingredient, errand(ingredient), ownName ? { ...contribution, ownName } : contribution);
    }
  };

  for (const slot of input.slots) {
    if (slot.kind === "recipes") {
      for (const item of slot.items) {
        const recipe = recipeById.get(item.recipeId);
        if (!recipe) throw new Error(`slot ${slot.id} refers to unknown recipe ${item.recipeId}`);
        const source = {
          type: "recipe" as const,
          slotId: slot.id,
          date: slot.date,
          meal: slot.meal,
          recipeId: recipe.id,
          recipeTitle: recipe.title,
        };
        // Extra portions for leftovers are bought with the meal ("Mehr kochen").
        const servings = cookedServings(item.servings, slot.extra, recipe.servings.unit === null);
        addRecipe(recipe, servings, source, slot.date, item);
      }
    }
    // A meal without a recipe can still need things: bread and cold cuts for a "Vesper". A
    // meal with recipes can too: the baguette with the soup.
    if (slot.kind === "free_text" || slot.kind === "recipes") {
      const mealLabel =
        slot.kind === "free_text"
          ? slot.label
          : slot.items
              .map((item) => recipeById.get(item.recipeId)?.title ?? "Rezept")
              .join(" und ");
      for (const food of slot.foods ?? []) {
        const ingredient = food.ingredientId
          ? index.ingredientById.get(food.ingredientId)
          : undefined;
        const contribution: Contribution = {
          source: {
            type: "food",
            slotId: slot.id,
            date: slot.date,
            meal: slot.meal,
            mealLabel,
          },
          // "1 Dinkelbaguette" buys one; "Gurke" for the catalog's "Gurken" one piece too.
          amount: food.quantity
            ? { quantity: food.quantity, unit: "Stück" }
            : ingredient && namesOnePiece(ingredient, food.label)
              ? { quantity: 1, unit: "Stück" }
              : null,
          originalText: food.label,
          optional: false,
          plannedAt: food.plannedAt ?? null,
        };
        const on = errandFor(ingredient, slot.date, food, slot.meal === "lunch", food.shopId);
        if (ingredient) {
          add(ingredient, on, contribution, undefined, food.shopId);
        } else {
          addLoose(
            `food:${normalizeName(food.label)}@${food.shopId ?? ""}`,
            food.label,
            on,
            contribution,
            { shopId: food.shopId },
          );
        }
      }
    }
  }

  for (const extra of input.extras ?? []) {
    const recipe = recipeById.get(extra.recipeId);
    if (!recipe) throw new Error(`an extra refers to unknown recipe ${extra.recipeId}`);
    const source = {
      type: "extra" as const,
      recipeId: recipe.id,
      recipeTitle: recipe.title,
      note: extra.note,
      date: extra.date ?? null,
    };
    // An extra for a day is bought for that day, exactly like a meal on it.
    addRecipe(recipe, extra.servings, source, extra.date ?? null, extra);
  }

  for (const entry of input.manualEntries ?? []) {
    // The rest of a line bought in part on another note: its ingredient and amount are
    // known, and it adds up with whatever this note buys of the same.
    const carried = entry.carried && index.ingredientById.get(entry.carried.ingredientId);
    if (entry.carried && carried) {
      add(
        carried,
        {
          date: entry.shoppingDate ?? first.date,
          place: entry.place ?? "supermarket",
          trip: "main",
        },
        {
          source: { type: "manual", entryId: entry.id, from: entry.carried.from },
          amount: entry.carried.amount,
          originalText: entry.text,
          optional: false,
        },
      );
      continue;
    }
    const parsed = parseFreeEntry(entry.text, index);
    const contribution: Contribution = {
      source: { type: "manual", entryId: entry.id },
      amount: parsed.amount,
      originalText: entry.text,
      optional: false,
    };
    // A typed line stays on the note it was written on.
    const on: Assignment = {
      date: entry.shoppingDate ?? first.date,
      place: entry.place ?? (entry.shoppingDate ? "supermarket" : first.place),
      trip: "main",
    };
    if (parsed.ingredient) {
      const { note, described } = parsed;
      add(parsed.ingredient, on, contribution, note ?? undefined, null, described ?? undefined);
    } else {
      addLoose(`manual:${entry.id}`, parsed.label, on, contribution, entry);
    }
  }

  return [...[...buckets.values()].flatMap(linesForBucket), ...loose.values()];
}
