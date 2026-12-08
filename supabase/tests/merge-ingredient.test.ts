import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asServer, asUser, createDatabase } from "./database";

/**
 * Merging one catalog ingredient into another (`merge_ingredient`): what pointed at the
 * merged one points at the kept one, its recipe lines keep its name, and it is gone.
 */

const HOME = "44444444-4444-4444-8444-444444444444";
const USER = "66666666-6666-4666-8666-666666666666";

let db: PGlite;
let keep: string;
let merged: string;
let lemon: string;
let recipe: string;
let list: string;

const one = async <T>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0];

beforeEach(async () => {
  db = await createDatabase();
  await db.query("insert into public.household (id, name) values ($1, 'Haus')", [HOME]);
  await db.query("insert into auth.users (id) values ($1)", [USER]);
  await db.query(
    "insert into public.household_member (household_id, user_id, role) values ($1, $2, 'admin')",
    [HOME, USER],
  );
  const shop = await one<{ id: string }>(
    "insert into public.shop (household_id, name, short_label, is_default) values ($1, 'Aldi', 'A', true) returning id",
    [HOME],
  );
  const aisle = await one<{ id: string }>(
    "insert into public.aisle_group (household_id, name) values ($1, 'Obst') returning id",
    [HOME],
  );
  const ingredient = async (name: string, synonyms: string[] = []) =>
    (
      await one<{ id: string }>(
        `insert into public.ingredient (household_id, name, synonyms, aisle_group_id, preferred_shop_id, default_unit, buying_mode)
         values ($1, $2, $3, $4, $5, 'g', 'weight') returning id`,
        [HOME, name, synonyms, aisle.id, shop.id],
      )
    ).id;
  keep = await ingredient("Physalis");
  merged = await ingredient("Kapstachelbeeren", ["Kapstachelbeere"]);
  lemon = await ingredient("Kapstachelbeerschale");
  await db.query("update public.ingredient set whole_ingredient_id = $1 where id = $2", [
    merged,
    lemon,
  ]);
  recipe = (
    await one<{ id: string }>(
      "insert into public.recipe (household_id, title, servings_min, servings_max) values ($1, 'Becher', 2, 2) returning id",
      [HOME],
    )
  ).id;
  const lines: [string, string, string | null][] = [
    ["4 Kapstachelbeeren", merged, null],
    ["1 Kapstachelbeere", merged, "Kapstachelbeere"],
    ["100 g Physalis", keep, null],
  ];
  for (const [position, [text, id, name]] of lines.entries()) {
    await db.query(
      `insert into public.recipe_ingredient (household_id, recipe_id, position, original_text, ingredient_id, name)
       values ($1, $2, $3, $4, $5, $6)`,
      [HOME, recipe, position, text, id, name],
    );
  }
  list = (
    await one<{ id: string }>(
      "insert into public.shopping_list (household_id, shopping_date) values ($1, '2026-12-10') returning id",
      [HOME],
    )
  ).id;
  const other = await one<{ id: string }>(
    "insert into public.shopping_list (household_id, shopping_date) values ($1, '2026-12-17') returning id",
    [HOME],
  );
  // On the first note both had a line, on the second only the merged one.
  for (const [at, key, note] of [
    [list, `${keep}@main`, "behalten"],
    [list, `${merged}@main`, "weg"],
    [other.id, `${merged}@later#Stück`, "mit"],
  ]) {
    await db.query(
      "insert into public.shopping_line_state (household_id, shopping_list_id, line_key, note) values ($1, $2, $3, $4)",
      [HOME, at, key, note],
    );
  }
  for (const [key, choice, times] of [
    [keep, "markt", 2],
    [merged, "markt", 3],
    [merged, "baecker", 1],
  ]) {
    await db.query(
      "insert into public.shop_item_history (household_id, item_key, choice, times) values ($1, $2, $3, $4)",
      [HOME, key, choice, times],
    );
  }
});

const merge = () =>
  db.query("select public.merge_ingredient($1, $2, $3, $4, $5)", [
    keep,
    merged,
    ["Kapstachelbeeren", "Kapstachelbeere"],
    true,
    { Stück: 5 },
  ]);

describe("merge_ingredient", () => {
  it("moves the recipe lines and keeps the name each showed", async () => {
    await asServer(db, merge);
    const lines = await db.query<{ ingredient_id: string; name: string | null }>(
      "select ingredient_id, name from public.recipe_ingredient order by position",
    );
    expect(lines.rows).toEqual([
      { ingredient_id: keep, name: "Kapstachelbeeren" },
      { ingredient_id: keep, name: "Kapstachelbeere" },
      { ingredient_id: keep, name: null },
    ]);
  });

  it("gives the kept one the names, Vorrat mark and weights, and deletes the other", async () => {
    await asServer(db, merge);
    const rows = await db.query<{
      name: string;
      synonyms: string[];
      pantry: boolean;
      grams: object;
    }>(
      "select name, synonyms, is_pantry_staple as pantry, grams_per as grams from public.ingredient where id in ($1, $2)",
      [keep, merged],
    );
    expect(rows.rows).toEqual([
      {
        name: "Physalis",
        synonyms: ["Kapstachelbeeren", "Kapstachelbeere"],
        pantry: true,
        grams: { Stück: 5 },
      },
    ]);
    const whole = await one<{ whole: string }>(
      "select whole_ingredient_id as whole from public.ingredient where id = $1",
      [lemon],
    );
    expect(whole.whole).toBe(keep);
  });

  it("carries ticks and notes to the kept line, the kept one's first", async () => {
    await asServer(db, merge);
    const states = await db.query<{ key: string; note: string }>(
      "select line_key as key, note from public.shopping_line_state order by note",
    );
    expect(states.rows).toEqual([
      { key: `${keep}@main`, note: "behalten" },
      { key: `${keep}@later#Stück`, note: "mit" },
    ]);
  });

  it("adds up how often a shop was chosen", async () => {
    await asServer(db, merge);
    const history = await db.query<{ key: string; choice: string; times: number }>(
      "select item_key as key, choice, times from public.shop_item_history order by choice",
    );
    expect(history.rows).toEqual([
      { key: keep, choice: "baecker", times: 1 },
      { key: keep, choice: "markt", times: 5 },
    ]);
  });

  it("is not for the app's users", async () => {
    await expect(asUser(db, USER, merge)).rejects.toThrow(/permission denied/);
  });

  it("keeps a line's own name when its recipe is saved again", async () => {
    await asServer(db, merge);
    const rows = await db.query<Record<string, unknown>>(
      "select * from public.recipe_ingredient where recipe_id = $1 order by position",
      [recipe],
    );
    await asUser(db, USER, () =>
      db.query("select public.replace_recipe_lines($1, $2)", [recipe, JSON.stringify(rows.rows)]),
    );
    const names = await db.query<{ name: string | null }>(
      "select name from public.recipe_ingredient order by position",
    );
    expect(names.rows.map((row) => row.name)).toEqual([
      "Kapstachelbeeren",
      "Kapstachelbeere",
      null,
    ]);
  });
});
