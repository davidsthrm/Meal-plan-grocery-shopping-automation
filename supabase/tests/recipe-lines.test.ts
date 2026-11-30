import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asAnonymous, asUser, createDatabase } from "./database";

/**
 * A recipe's ingredient lines are replaced in one transaction (`replace_recipe_lines`). Deleted
 * first and written again in separate requests, a failure in between left an approved recipe
 * without lines (review of 29 November 2026).
 */

const HOME = "e0000000-0000-4000-8000-000000000000";
const NEIGHBOURS = "f0000000-0000-4000-8000-000000000000";
const MEMBER = "e1111111-1111-4111-8111-111111111111";
const NEIGHBOUR = "f1111111-1111-4111-8111-111111111111";
const SOUP = "e0000000-0000-4000-8000-000000000005";
const NEW_PUMPKIN = "e0000000-0000-4000-8000-000000000010";
const NEW_SQUASH = "e0000000-0000-4000-8000-000000000011";

let db: PGlite;

/** A line as `lineRows` in `src/server/import/save-recipe.ts` builds it. */
function line(id: string, position: number, text: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    household_id: HOME,
    recipe_id: SOUP,
    position,
    ingredient_id: null,
    proposal_id: null,
    quantity: null,
    quantity_max: null,
    unit: null,
    is_approximate: false,
    is_optional: false,
    secondary_quantity: null,
    secondary_unit: null,
    secondary_scope: null,
    alternative_to: null,
    original_text: text,
    note: null,
    ...extra,
  };
}

const replace = (lines: unknown[], user = MEMBER, recipe = SOUP) =>
  asUser(db, user, () =>
    db.query("select public.replace_recipe_lines($1, $2::jsonb)", [recipe, JSON.stringify(lines)]),
  );

async function texts(): Promise<string[]> {
  const result = await db.query<{ original_text: string }>(
    "select original_text from public.recipe_ingredient where recipe_id = $1 order by position",
    [SOUP],
  );
  return result.rows.map((row) => row.original_text);
}

beforeEach(async () => {
  db = await createDatabase();
  await db.query("insert into auth.users (id) values ($1), ($2)", [MEMBER, NEIGHBOUR]);
  await db.query(
    "insert into public.household (id, name) values ($1, 'Stührmann'), ($2, 'Nachbarn')",
    [HOME, NEIGHBOURS],
  );
  await db.query(
    "insert into public.household_member (household_id, user_id, role) values ($1, $2, 'admin'), ($3, $4, 'admin')",
    [HOME, MEMBER, NEIGHBOURS, NEIGHBOUR],
  );
  await db.query(
    "insert into public.recipe (id, household_id, title, status, servings_min, servings_max) values ($1, $2, 'Kürbissuppe', 'approved', 4, 4)",
    [SOUP, HOME],
  );
  await db.query(
    "insert into public.recipe_ingredient (household_id, recipe_id, position, quantity, unit, original_text) values ($1, $2, 0, 1, 'Stück', '1 Kürbis'), ($1, $2, 1, null, null, 'Salz')",
    [HOME, SOUP],
  );
});

describe("replacing a recipe's lines", () => {
  it("puts the new lines in place of the old ones, an alternative pointing to a new line", async () => {
    await replace([
      line(NEW_PUMPKIN, 0, "1 Hokkaido", { quantity: 1, unit: "Stück" }),
      line(NEW_SQUASH, 1, "oder 1 Butternut", {
        quantity: 1,
        unit: "Stück",
        alternative_to: NEW_PUMPKIN,
      }),
      line("e0000000-0000-4000-8000-000000000012", 2, "Salz"),
    ]);
    expect(await texts()).toEqual(["1 Hokkaido", "oder 1 Butternut", "Salz"]);
    const alternative = await db.query(
      "select alternative_to from public.recipe_ingredient where id = $1",
      [NEW_SQUASH],
    );
    expect(alternative.rows).toEqual([{ alternative_to: NEW_PUMPKIN }]);
  });

  it("keeps the old lines when the database refuses a new one", async () => {
    // A unit without an amount breaks `recipe_ingredient_quantity_with_unit`.
    await expect(
      replace([
        line(NEW_PUMPKIN, 0, "1 Hokkaido", { quantity: 1, unit: "Stück" }),
        line(NEW_SQUASH, 1, "Salz", { unit: "g" }),
      ]),
    ).rejects.toThrow(/recipe_ingredient_quantity_with_unit/);
    expect(await texts()).toEqual(["1 Kürbis", "Salz"]);
  });

  it("leaves a recipe without lines when it is given none", async () => {
    await replace([]);
    expect(await texts()).toEqual([]);
  });

  it("is not for another household's recipes", async () => {
    await expect(replace([line(NEW_PUMPKIN, 0, "Gift")], NEIGHBOUR)).rejects.toThrow(
      /recipe not found/,
    );
    expect(await texts()).toEqual(["1 Kürbis", "Salz"]);
  });

  it("is closed to anonymous visitors", async () => {
    await expect(
      asAnonymous(db, () =>
        db.query("select public.replace_recipe_lines($1, $2::jsonb)", [SOUP, "[]"]),
      ),
    ).rejects.toThrow(/permission denied/);
    expect(await texts()).toEqual(["1 Kürbis", "Salz"]);
  });
});
