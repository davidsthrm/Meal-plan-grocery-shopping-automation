import "server-only";
import { productName } from "@/domain/import/tidy-proposals";
import { sourceLabel } from "@/domain/library/source";
import { similarTag } from "@/domain/library/tag-admin";
import { chosenTags, OWN_GROUP, TAG_GROUPS } from "@/domain/library/tags";
import type { TypedRecipe } from "@/domain/library/typed-recipe";
import type { Household } from "./auth";
import { loadCatalogIndex, loadIngredientNames, must, type Db } from "./catalog";
import type { ReviewLine } from "./import/review";
import { importModels } from "./import/models";
import { saveImportedRecipe, saveReviewedRecipe } from "./import/save-recipe";
import { removePhotos } from "./import/storage";
import { loadRecipePlaces, type PlanPlace } from "./planning/week";
import { resolveSource } from "./sources";

/**
 * Recipes the household types in or corrects by hand. They go the same way into the library
 * as imported ones: lines are mapped to the catalog, and an ingredient the catalog does not
 * know becomes a proposal instead of a silent new entry.
 */

/** A source as typed, stored as the stack and its edition. */
async function sourceColumns(db: Db, typed: string | null) {
  const source = await resolveSource(db, typed);
  return { source_book: source.book || null, source_edition: source.edition };
}

/** Stores a typed recipe, approved at once: the household wrote it. Returns its id. */
export async function createTypedRecipe(
  db: Db,
  household: Pick<Household, "id" | "libraryVersion">,
  recipe: TypedRecipe,
): Promise<string> {
  return saveImportedRecipe(db, {
    householdId: household.id,
    recipe: { ...recipe, sourceTitle: null, lines: recipe.lines ?? [] },
    status: "approved",
    photoPaths: [],
    index: await loadCatalogIndex(db, household),
    suggest: importModels().suggest,
    kind: recipe.sourceBook ? "cookbook" : "quick_meal",
  });
}

/**
 * Changes a recipe: always what stands above its ingredients, and the ingredients themselves
 * when they were typed (`recipe.lines` is not null).
 */
export async function updateTypedRecipe(
  db: Db,
  household: Pick<Household, "id" | "libraryVersion">,
  recipeId: string,
  recipe: TypedRecipe,
): Promise<void> {
  const existing = must(
    await db.from("recipe").select("source_title").eq("id", recipeId).single(),
    "load recipe",
  );
  if (recipe.lines !== null) {
    await saveReviewedRecipe(db, {
      householdId: household.id,
      recipeId,
      recipe: { ...recipe, sourceTitle: existing.source_title, lines: recipe.lines },
      index: await loadCatalogIndex(db, household),
      suggest: importModels().suggest,
    });
  } else {
    const updated = await db
      .from("recipe")
      .update({
        title: recipe.title,
        ...(await sourceColumns(db, recipe.sourceBook)),
        source_page: recipe.sourcePage,
        servings_min: recipe.servings.min,
        servings_max: recipe.servings.max,
        servings_unit: recipe.servings.unit,
        prep_minutes: recipe.prepMinutes,
        prep_steps: recipe.steps,
        prep_steps_doubts: [],
        updated_at: new Date().toISOString(),
      })
      .eq("id", recipeId);
    if (updated.error) throw new Error(`update recipe: ${updated.error.message}`);
  }
  const kind = await db
    .from("recipe")
    .update({ protein_type: recipe.proteinType === "unknown" ? null : recipe.proteinType })
    .eq("id", recipeId);
  if (kind.error) throw new Error(`update recipe kind: ${kind.error.message}`);

  await setCategory(db, household.id, [recipeId], recipe.dishType);
}

/**
 * Gives recipes a category, by its key. A recipe has at most one: the old one goes, the
 * chosen one comes. A key that is no category leaves them without one.
 */
export async function setCategory(
  db: Db,
  householdId: string,
  recipeIds: readonly string[],
  key: string | null,
): Promise<void> {
  if (recipeIds.length === 0) return;
  const categories = must(
    await db.from("tag").select("id, key").eq("group_name", "Kategorie"),
    "load categories",
  );
  const removed = await db
    .from("recipe_tag")
    .delete()
    .in("recipe_id", recipeIds)
    .in(
      "tag_id",
      categories.map((tag) => tag.id),
    );
  if (removed.error) throw new Error(`clear category: ${removed.error.message}`);
  const chosen = categories.find((tag) => tag.key === key);
  if (chosen) {
    const linked = await db
      .from("recipe_tag")
      .insert(
        recipeIds.map((recipe_id) => ({ household_id: householdId, recipe_id, tag_id: chosen.id })),
      );
    if (linked.error) throw new Error(`set category: ${linked.error.message}`);
  }
}

/**
 * Sets the tags that describe a recipe beyond its category, replacing the ones it had. Names
 * the household typed become tags of its own group, unless a tag of that name, or nearly
 * that name, exists.
 */
export async function saveRecipeTags(
  db: Db,
  householdId: string,
  recipeId: string,
  chosen: readonly string[],
  ownNames: readonly string[],
): Promise<void> {
  const rows = must(await db.from("tag").select("id, key, name, group_name"), "load tags");
  const described = rows.filter((row) =>
    (TAG_GROUPS as readonly string[]).includes(row.group_name),
  );
  const all = described.map((row) => ({
    ref: row.key ?? row.id,
    name: row.name,
    group: row.group_name,
  }));
  const idOf = new Map(described.map((row) => [row.key ?? row.id, row.id]));
  const ids = chosenTags(chosen, all).map((ref) => idOf.get(ref) as string);

  for (const name of ownNames) {
    // However it is written, or a letter wrong: "Oma Rezept" is the "Omas Rezept" there is.
    const existing = similarTag(name, rows);
    if (existing) {
      // A name that is a category or a diet is not a tag to put on a recipe here.
      if (described.includes(existing) && !ids.includes(existing.id)) ids.push(existing.id);
      continue;
    }
    const created = must(
      await db
        .from("tag")
        .insert({ household_id: householdId, name, group_name: OWN_GROUP })
        .select("id")
        .single(),
      "create tag",
    );
    ids.push(created.id);
  }

  const removed = await db
    .from("recipe_tag")
    .delete()
    .eq("recipe_id", recipeId)
    .in(
      "tag_id",
      described.map((row) => row.id),
    );
  if (removed.error) throw new Error(`clear tags: ${removed.error.message}`);
  if (ids.length === 0) return;
  const linked = await db
    .from("recipe_tag")
    .insert(ids.map((tag_id) => ({ household_id: householdId, recipe_id: recipeId, tag_id })));
  if (linked.error) throw new Error(`set tags: ${linked.error.message}`);
}

export interface RecipeFormData {
  title: string;
  /** Key of the category, or empty. */
  category: string;
  /** Protein type, or empty for "not said". */
  protein: string;
  sourceBook: string;
  sourcePage: number | null;
  servingsMin: number | null;
  servingsMax: number | null;
  servingsUnit: string;
  prepMinutes: number | null;
  /** The tags that describe it beyond its category, as the app refers to them. */
  tags: string[];
  lines: ReviewLine[];
  /** The preparation steps. Null while nobody has read or typed them. */
  steps: string[] | null;
  /** What was not read with certainty when the steps were filled in later. */
  stepDoubts: string[];
}

/** A recipe as the form for changing it shows it. Null when this household has no such recipe. */
export async function loadRecipeForm(
  db: Db,
  household: Pick<Household, "id" | "libraryVersion">,
  recipeId: string,
): Promise<RecipeFormData | null> {
  const { data: recipe } = await db
    .from("recipe")
    .select(
      "id, title, source_book, source_edition, source_page, servings_min, servings_max, servings_unit, prep_minutes, protein_type, prep_steps, prep_steps_doubts",
    )
    .eq("id", recipeId)
    .maybeSingle();
  if (!recipe) return null;
  const [lines, links, categories, ingredients] = await Promise.all([
    db
      .from("recipe_ingredient")
      .select(
        "id, position, ingredient_id, proposal_id, quantity, quantity_max, unit, is_optional, is_approximate, alternative_to, original_text, note, name, secondary_quantity, secondary_unit, secondary_scope",
      )
      .eq("recipe_id", recipeId)
      .order("position"),
    db.from("recipe_tag").select("tag_id").eq("recipe_id", recipeId),
    db.from("tag").select("id, key, group_name"),
    loadIngredientNames(db, household),
  ]);
  const own = new Set(must(links, "load recipe tags").map((link) => link.tag_id));
  const ownTags = must(categories, "load tags").filter((tag) => own.has(tag.id));
  const category = ownTags.find((tag) => tag.group_name === "Kategorie");
  const names = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient.name]));
  const rows = must(lines, "load lines");
  const positionOf = new Map(rows.map((row, at) => [row.id, at]));
  // A line the catalog does not know yet waits under the name it was proposed with. The
  // printed line instead ("200 g Belugalinsen") would be proposed again as a second product.
  const proposalIds = rows.flatMap((row) => (row.proposal_id ? [row.proposal_id] : []));
  const proposed =
    proposalIds.length === 0
      ? []
      : must(
          await db.from("ingredient_proposal").select("id, name").in("id", proposalIds),
          "load proposed names",
        );
  const proposedName = new Map(proposed.map((proposal) => [proposal.id, proposal.name]));
  return {
    title: recipe.title,
    category: category?.key ?? "",
    protein: recipe.protein_type ?? "",
    sourceBook: sourceLabel(recipe.source_book, recipe.source_edition),
    sourcePage: recipe.source_page,
    servingsMin: recipe.servings_min,
    servingsMax: recipe.servings_max,
    servingsUnit: recipe.servings_unit ?? "",
    prepMinutes: recipe.prep_minutes,
    steps: recipe.prep_steps,
    stepDoubts: recipe.prep_steps_doubts,
    tags: ownTags
      .filter((tag) => (TAG_GROUPS as readonly string[]).includes(tag.group_name))
      .map((tag) => tag.key ?? tag.id),
    lines: rows.map((row) => ({
      // A line the catalog does not know shows as it was printed, to be corrected or kept.
      ingredient: row.ingredient_id
        ? (row.name ?? names.get(row.ingredient_id) ?? "")
        : ((row.proposal_id && proposedName.get(row.proposal_id)) ??
          productName(row.original_text)),
      known: row.ingredient_id !== null,
      quantity: row.quantity,
      quantityMax: row.quantity_max,
      unit: row.unit,
      note: row.note ?? "",
      optional: row.is_optional,
      approximate: row.is_approximate,
      alternativeTo: row.alternative_to ? (positionOf.get(row.alternative_to) ?? null) : null,
      originalText: row.original_text,
      ownName: row.name,
      secondary:
        row.secondary_quantity !== null && row.secondary_unit !== null
          ? {
              quantity: row.secondary_quantity,
              unit: row.secondary_unit,
              scope: row.secondary_scope,
            }
          : null,
    })),
  };
}

/**
 * Deletes a recipe that stands on no plan. One that does is left as it is, and the places it
 * stands are returned, to say why. Its ingredient lines, tags and photo rows go with it; its
 * own view of a page goes from storage, the page itself stays with its batch, where other
 * recipes may share it.
 */
export async function deleteRecipe(db: Db, recipeId: string): Promise<PlanPlace[]> {
  const places = await loadRecipePlaces(db, recipeId);
  if (places.length > 0) return places;
  // Row level security lets this read the household's own recipe only, and so decides
  // which files may go below.
  const photos = must(
    await db.from("recipe_photo").select("crop_path").eq("recipe_id", recipeId),
    "load photos of recipe",
  );
  const discarded = await db
    .from("import_job")
    .update({ status: "discarded", issues: [] })
    .eq("recipe_id", recipeId);
  if (discarded.error) throw new Error(`discard import of recipe: ${discarded.error.message}`);
  const removed = await db.from("recipe").delete().eq("id", recipeId);
  if (removed.error) throw new Error(`delete recipe: ${removed.error.message}`);
  await removePhotos(photos.flatMap((photo) => (photo.crop_path ? [photo.crop_path] : [])));
  return [];
}
