import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { asAnonymous, asUser, createDatabase } from "./database";

/**
 * A meal that is already planned is written again in one transaction (`write_plan_slot`): its
 * row, its recipes and its foods. Cleared first and written again in separate requests, a
 * failed write of its recipes removed the whole meal (review of 29 November 2026).
 */

const HOME = "e0000000-0000-4000-8000-000000000000";
const NEIGHBOURS = "f0000000-0000-4000-8000-000000000000";
const MEMBER = "e1111111-1111-4111-8111-111111111111";
const NEIGHBOUR = "f1111111-1111-4111-8111-111111111111";
const WEEK = "e0000000-0000-4000-8000-000000000001";
const SOUP = "e0000000-0000-4000-8000-000000000002";
const LEFTOVERS = "e0000000-0000-4000-8000-000000000004";
const PUMPKIN = "e0000000-0000-4000-8000-000000000005";
const BREAD = "e0000000-0000-4000-8000-000000000006";
const FOREIGN = "f0000000-0000-4000-8000-000000000005";

let db: PGlite;

const recipes = (extra = 0) => ({
  kind: "recipes",
  label: null,
  leftovers_of_slot_id: null,
  extra_servings: extra,
});
const item = (recipe: string, servings: number, position: number) => ({
  recipe_id: recipe,
  servings,
  position,
  planned_on: "2026-10-10",
  planned_at: "2026-10-10T08:00:00Z",
});
const food = (label: string, position: number) => ({
  label,
  quantity: null,
  ingredient_id: null,
  shop_id: null,
  position,
  planned_on: "2026-10-10",
  planned_at: null,
});

const write = (slot: unknown, items: unknown[], foods: unknown[] | null, user = MEMBER) =>
  asUser(db, user, () =>
    db.query("select public.write_plan_slot($1, $2::jsonb, $3::jsonb, $4::jsonb)", [
      SOUP,
      JSON.stringify(slot),
      JSON.stringify(items),
      foods === null ? null : JSON.stringify(foods),
    ]),
  );

/** The soup's meal as it is stored: its row, its recipes, its foods and its leftovers' link. */
async function soup() {
  const [row, items, foods, leftovers] = await Promise.all([
    db.query("select kind, label, extra_servings from public.plan_slot where id = $1", [SOUP]),
    db.query(
      "select recipe_id, servings, position from public.plan_slot_item where plan_slot_id = $1 order by position",
      [SOUP],
    ),
    db.query("select label from public.plan_slot_food where plan_slot_id = $1 order by position", [
      SOUP,
    ]),
    db.query("select leftovers_of_slot_id as of from public.plan_slot where id = $1", [LEFTOVERS]),
  ]);
  return { row: row.rows, items: items.rows, foods: foods.rows, leftovers: leftovers.rows };
}

const AS_PLANNED = {
  row: [{ kind: "recipes", label: null, extra_servings: 2 }],
  items: [{ recipe_id: PUMPKIN, servings: 6, position: 0 }],
  foods: [{ label: "Dinkelbaguette" }],
  leftovers: [{ of: SOUP }],
};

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
    `insert into public.recipe (id, household_id, title, servings_min, servings_max) values
       ($1, $3, 'Kürbissuppe', 4, 4), ($2, $3, 'Fladenbrot', 4, 4), ($4, $5, 'Nachbars Suppe', 4, 4)`,
    [PUMPKIN, BREAD, HOME, FOREIGN, NEIGHBOURS],
  );
  await db.query(
    "insert into public.week_plan (id, household_id, week_start) values ($1, $2, '2026-10-12')",
    [WEEK, HOME],
  );
  await db.query(
    `insert into public.plan_slot (id, household_id, week_plan_id, date, meal, kind, extra_servings, leftovers_of_slot_id) values
       ($1, $3, $4, '2026-10-12', 'dinner', 'recipes', 2, null),
       ($2, $3, $4, '2026-10-13', 'lunch', 'leftovers', 0, $1)`,
    [SOUP, LEFTOVERS, HOME, WEEK],
  );
  await db.query(
    "insert into public.plan_slot_item (household_id, plan_slot_id, recipe_id, servings) values ($1, $2, $3, 6)",
    [HOME, SOUP, PUMPKIN],
  );
  await db.query(
    "insert into public.plan_slot_food (household_id, plan_slot_id, label) values ($1, $2, 'Dinkelbaguette')",
    [HOME, SOUP],
  );
});

describe("writing a planned meal again", () => {
  it("writes its row, recipes and foods anew, and its leftovers stay linked", async () => {
    await write(recipes(3), [item(PUMPKIN, 6, 0), item(BREAD, 4, 1)], [food("Feldsalat", 0)]);
    expect(await soup()).toEqual({
      row: [{ kind: "recipes", label: null, extra_servings: 3 }],
      items: [
        { recipe_id: PUMPKIN, servings: 6, position: 0 },
        { recipe_id: BREAD, servings: 4, position: 1 },
      ],
      foods: [{ label: "Feldsalat" }],
      leftovers: [{ of: SOUP }],
    });
    const kept = await db.query(
      "select to_char(planned_on, 'YYYY-MM-DD') as day from public.plan_slot_item where plan_slot_id = $1",
      [SOUP],
    );
    expect(kept.rows).toEqual([{ day: "2026-10-10" }, { day: "2026-10-10" }]);
  });

  it("keeps its foods when none are given", async () => {
    await write(recipes(2), [item(PUMPKIN, 6, 0), item(BREAD, 4, 1)], null);
    expect((await soup()).foods).toEqual([{ label: "Dinkelbaguette" }]);
  });

  it("can become another kind of meal, without recipes", async () => {
    await write(
      { kind: "free_text", label: "Vesper", leftovers_of_slot_id: null, extra_servings: 0 },
      [],
      [food("Brot", 0), food("Gurke", 1)],
    );
    expect(await soup()).toEqual({
      row: [{ kind: "free_text", label: "Vesper", extra_servings: 0 }],
      items: [],
      foods: [{ label: "Brot" }, { label: "Gurke" }],
      leftovers: [{ of: SOUP }],
    });
  });

  it("stays exactly as it was when a recipe cannot be stored", async () => {
    // Another household's recipe breaks the item's foreign key, after the row was updated and
    // the old recipes and foods deleted within the call.
    await expect(
      write(recipes(5), [item(PUMPKIN, 6, 0), item(FOREIGN, 4, 1)], [food("Feldsalat", 0)]),
    ).rejects.toThrow(/foreign key/);
    expect(await soup()).toEqual(AS_PLANNED);
  });

  it("stays exactly as it was when a food cannot be stored", async () => {
    await expect(
      write(recipes(5), [item(BREAD, 4, 0)], [food("Brot", 0), food("brot", 1)]),
    ).rejects.toThrow(/plan_slot_food_once_idx/);
    expect(await soup()).toEqual(AS_PLANNED);
  });

  it("takes two changes one after the other, each whole", async () => {
    await write(recipes(2), [item(PUMPKIN, 6, 0), item(BREAD, 4, 1)], null);
    await write(recipes(2), [item(PUMPKIN, 6, 0)], null);
    expect(await soup()).toEqual(AS_PLANNED);
  });

  it("is not for another household's meals", async () => {
    await expect(write(recipes(5), [], [], NEIGHBOUR)).rejects.toThrow(/meal not found/);
    expect(await soup()).toEqual(AS_PLANNED);
  });

  it("is closed to anonymous visitors", async () => {
    await expect(
      asAnonymous(db, () =>
        db.query("select public.write_plan_slot($1, $2::jsonb, '[]', null)", [
          SOUP,
          JSON.stringify(recipes(5)),
        ]),
      ),
    ).rejects.toThrow(/permission denied/);
    expect(await soup()).toEqual(AS_PLANNED);
  });
});
