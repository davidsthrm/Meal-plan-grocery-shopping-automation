import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "./database";

/**
 * Seelen come into every household's catalog, and the recipe lines that waited for a Seele
 * buy them. Run here twice on two households made before it, as on the hosted project.
 */

const MIGRATION = "20261130000300_seelen.sql";
const HOME = "44444444-4444-4444-8444-444444444444";
const NEIGHBOURS = "55555555-5555-4555-8555-555555555555";

let db: PGlite;

const one = async <T>(sql: string, params: unknown[]) => (await db.query<T>(sql, params)).rows[0];

/** A household with Aldi as its default shop, its Brötchen from the E-Center. */
async function household(id: string, own: string[] = []) {
  await db.query("insert into public.household (id, name) values ($1, $2)", [id, "Haus"]);
  const shop = (name: string, isDefault: boolean) =>
    one<{ id: string }>(
      "insert into public.shop (household_id, name, short_label, is_default) values ($1, $2, $2, $3) returning id",
      [id, name, isDefault],
    );
  const aldi = await shop("Aldi", true);
  const ec = await shop("E-Center", false);
  const bread = await one<{ id: string }>(
    "insert into public.aisle_group (household_id, name) values ($1, 'Brot & Backwaren') returning id",
    [id],
  );
  for (const [name, at] of [["Brötchen", ec.id], ...own.map((name) => [name, aldi.id])]) {
    await db.query(
      `insert into public.ingredient (household_id, name, aisle_group_id, preferred_shop_id, default_unit, buying_mode)
       values ($1, $2, $3, $4, 'Stück', 'count')`,
      [id, name, bread.id, at],
    );
  }
  const proposal = await one<{ id: string }>(
    `insert into public.ingredient_proposal (household_id, name, aisle_group_id, preferred_shop_id, default_unit)
     values ($1, 'Seele', $2, $3, 'Stück') returning id`,
    [id, bread.id, aldi.id],
  );
  const recipe = await one<{ id: string }>(
    "insert into public.recipe (household_id, title, servings_min, servings_max) values ($1, 'Vesper', 1, 1) returning id",
    [id],
  );
  const lines: [string, string | null][] = [
    ["0,75 Seele", proposal.id],
    ["2 Seelen", null],
    ["Seelenbrot", null],
  ];
  for (const [position, [text, waits]] of lines.entries()) {
    await db.query(
      `insert into public.recipe_ingredient (household_id, recipe_id, position, original_text, proposal_id)
       values ($1, $2, $3, $4, $5)`,
      [id, recipe.id, position, text, waits],
    );
  }
}

async function migrate() {
  await db.exec(
    readFileSync(fileURLToPath(new URL(`../migrations/${MIGRATION}`, import.meta.url)), "utf8"),
  );
}

beforeAll(async () => {
  db = await createDatabase({ before: MIGRATION });
  await household(HOME);
  // Written into the catalog by hand before: it stays the household's own.
  await household(NEIGHBOURS, ["Seele"]);
  await migrate();
  await migrate();
});

const seelen = (household: string) =>
  db.query<{ name: string; synonyms: string[]; buying_mode: string; shelf: number; shop: string }>(
    `select i.name, i.synonyms, i.buying_mode, i.shelf_life_days as shelf, s.name as shop
     from public.ingredient i join public.shop s on s.id = i.preferred_shop_id
     where i.household_id = $1 and i.name like 'Seele%'`,
    [household],
  );

const lines = (household: string) =>
  db.query<{ text: string; name: string | null; proposal: string | null }>(
    `select r.original_text as text, i.name, r.proposal_id as proposal
     from public.recipe_ingredient r left join public.ingredient i on i.id = r.ingredient_id
     where r.household_id = $1 order by r.position`,
    [household],
  );

describe("Seelen", () => {
  it("are bread of every household, counted by the piece, where its Brötchen are bought", async () => {
    expect((await seelen(HOME)).rows).toEqual([
      { name: "Seelen", synonyms: ["Seele"], buying_mode: "count", shelf: 1, shop: "E-Center" },
    ]);
    expect((await seelen(NEIGHBOURS)).rows.map((row) => row.name)).toEqual(["Seele"]);
  });

  it("are what the recipe lines that waited for a Seele buy", async () => {
    const waited = [
      { text: "0,75 Seele", proposal: null },
      { text: "2 Seelen", proposal: null },
    ];
    expect((await lines(HOME)).rows).toEqual([
      ...waited.map((line) => ({ ...line, name: "Seelen" })),
      { text: "Seelenbrot", name: null, proposal: null },
    ]);
    expect((await lines(NEIGHBOURS)).rows.slice(0, 2)).toEqual(
      waited.map((line) => ({ ...line, name: "Seele" })),
    );
    const proposals = await db.query<{ status: string; resolved: string }>(
      `select p.status, i.name as resolved from public.ingredient_proposal p
       join public.ingredient i on i.id = p.resolved_ingredient_id order by p.household_id`,
    );
    expect(proposals.rows).toEqual([
      { status: "accepted", resolved: "Seelen" },
      { status: "accepted", resolved: "Seele" },
    ]);
  });
});
