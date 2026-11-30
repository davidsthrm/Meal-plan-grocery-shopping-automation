import { appendFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { seedId } from "../supabase/seed/build-seed-sql";
import { seedCatalog } from "../supabase/seed/catalog";
import { tags } from "../supabase/seed/recipes";
import { adminDb } from "./lib/db";

/**
 * Creates or removes a separate test household with its own login, for automated tests.
 * Row level security keeps it apart from the real household: the test login sees only the
 * test household, and nobody else sees that.
 *
 *   npm run e2e:setup       create it (safe to repeat) and store the login in .env.e2e.local
 *   npm run e2e:teardown    remove the household, its data, its photos and the login
 *
 * Both act on the Supabase project of the browser tests (`.env.e2e.local`). The family's
 * project has such a household too, made the same way in October 2026: previews and the
 * smoke test of production sign in as it, and its login stays in `.env.local`.
 */

/** Where the tests' project and the test login are kept. */
const ENV_FILE = ".env.e2e.local";

const HOUSEHOLD_NAME = "E2E-Test (automatisch)";
const EMAIL = "e2e-test@essensplan.example";

const db = adminDb();
const id = (kind: string, slug: string) => seedId(`e2e:${kind}`, slug);

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

async function findUser() {
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
  fail("list users", error);
  return data.users.find((user) => user.email === EMAIL) ?? null;
}

async function setup() {
  const householdId = id("household", "default");
  fail(
    "create household",
    (await db.from("household").upsert({ id: householdId, name: HOUSEHOLD_NAME })).error,
  );
  fail(
    "create shops",
    (
      await db.from("shop").upsert(
        seedCatalog.shops.map((shop) => ({
          id: id("shop", shop.id),
          household_id: householdId,
          name: shop.name,
          short_label: shop.shortLabel,
          sort_order: shop.sortOrder,
          is_default: shop.id === seedCatalog.defaultShopId,
          kind: shop.kind ?? "supermarket",
        })),
      )
    ).error,
  );
  fail(
    "create aisle groups",
    (
      await db.from("aisle_group").upsert(
        seedCatalog.aisleGroups.map((aisle) => ({
          id: id("aisle_group", aisle.id),
          household_id: householdId,
          name: aisle.name,
          sort_order: aisle.sortOrder,
          is_fallback: aisle.id === seedCatalog.fallbackAisleGroupId,
          fresh_place: aisle.freshPlace ?? null,
        })),
      )
    ).error,
  );
  fail(
    "create aisle order",
    (
      await db.from("shop_aisle_order").upsert(
        seedCatalog.shops.flatMap((shop) =>
          Object.entries(shop.aisleSortOverrides).map(([aisle, sort_order]) => ({
            household_id: householdId,
            shop_id: id("shop", shop.id),
            aisle_group_id: id("aisle_group", aisle),
            sort_order,
          })),
        ),
      )
    ).error,
  );
  fail(
    "create ingredients",
    (
      await db.from("ingredient").upsert(
        seedCatalog.ingredients.map((i) => ({
          id: id("ingredient", i.id),
          household_id: householdId,
          name: i.name,
          synonyms: i.synonyms,
          aisle_group_id: id("aisle_group", i.aisleGroupId),
          preferred_shop_id: id("shop", i.preferredShopId),
          default_unit: i.defaultUnit,
          buying_mode: i.buyingMode,
          pack_size: i.packSize,
          rounding_step: i.roundingStep,
          grams_per: i.gramsPer,
          is_pantry_staple: i.isPantryStaple,
          shelf_life_days: i.shelfLifeDays,
          whole_unit: i.whole?.unit ?? null,
          whole_ingredient_id: i.whole?.ingredientId
            ? id("ingredient", i.whole.ingredientId)
            : null,
          per_whole: i.whole?.parts ?? {},
        })),
      )
    ).error,
  );
  // Migrations may already have added tags to this household. Only the missing ones are created.
  const existing = await db.from("tag").select("key").eq("household_id", householdId);
  fail("load tags", existing.error);
  const known = new Set((existing.data ?? []).map((tag) => tag.key));
  fail(
    "create tags",
    (
      await db.from("tag").insert(
        tags
          .filter((tag) => !known.has(tag.id))
          .map((tag, sort_order) => ({
            household_id: householdId,
            name: tag.name,
            group_name: tag.group,
            key: tag.id,
            sort_order: (sort_order + 1) * 10,
          })),
      )
    ).error,
  );

  // The photos of imported recipes: a private bucket, read and written by the server alone.
  const buckets = await db.storage.listBuckets();
  fail("list buckets", buckets.error);
  if (!buckets.data?.some((bucket) => bucket.name === "recipe-photos")) {
    fail(
      "create bucket",
      (await db.storage.createBucket("recipe-photos", { public: false })).error,
    );
  }

  // The password lives only in that file. A new one is made if none is stored yet.
  let password = process.env.E2E_PASSWORD;
  if (!password) {
    password = randomBytes(18).toString("base64url");
    const env = readFileSync(ENV_FILE, "utf8");
    appendFileSync(
      ENV_FILE,
      `${env.endsWith("\n") ? "" : "\n"}\n# Login of the separate test household (npm run e2e:setup)\nE2E_EMAIL=${EMAIL}\nE2E_PASSWORD=${password}\n`,
    );
  }
  let user = await findUser();
  if (user) {
    fail("update test user", (await db.auth.admin.updateUserById(user.id, { password })).error);
  } else {
    const created = await db.auth.admin.createUser({ email: EMAIL, password, email_confirm: true });
    fail("create test user", created.error);
    user = created.data.user;
  }
  fail(
    "add test user to test household",
    (
      await db
        .from("household_member")
        .upsert({ household_id: householdId, user_id: user!.id, role: "admin" })
    ).error,
  );
  console.log(
    `Test household ready: "${HOUSEHOLD_NAME}", login ${EMAIL} (password in ${ENV_FILE}).`,
  );
}

async function removeFolder(prefix: string): Promise<void> {
  const bucket = db.storage.from("recipe-photos");
  const { data } = await bucket.list(prefix, { limit: 1000 });
  for (const entry of data ?? []) {
    const path = `${prefix}/${entry.name}`;
    // An entry without an id is a folder.
    if (entry.id === null) await removeFolder(path);
    else await bucket.remove([path]);
  }
}

async function teardown() {
  const householdId = id("household", "default");
  await removeFolder(householdId);
  fail("remove test household", (await db.from("household").delete().eq("id", householdId)).error);
  const user = await findUser();
  if (user) fail("remove test user", (await db.auth.admin.deleteUser(user.id)).error);
  console.log("Test household, its data, its photos and its login are removed.");
  console.log(`The E2E_EMAIL and E2E_PASSWORD lines in ${ENV_FILE} can be deleted.`);
}

(process.argv.includes("--teardown") ? teardown() : setup()).catch((error) => {
  console.error(error);
  process.exit(1);
});
