import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { INVITE_DAYS } from "@/domain/family";
import { asUser, createDatabase } from "./database";

/**
 * Invitations name whoever made them and work for a week at most, and they go with a member
 * who leaves or is removed (found by the review of 29 November 2026).
 */

const HOUSEHOLD = "c0000000-0000-4000-8000-000000000000";
const ADMIN = "c1111111-1111-4111-8111-111111111111";
const MEMBER = "c2222222-2222-4222-8222-222222222222";
const JOINED = "c3333333-3333-4333-8333-333333333333";

let db: PGlite;

/** As `createInvite` in src/server/family.ts writes one. */
function invite(by: string, days = INVITE_DAYS, token = `hash-${Math.random()}`) {
  return db.query(
    "insert into public.household_invite (household_id, token_hash, created_by, expires_at) values ($1, $2, $3, $4)",
    [HOUSEHOLD, token, by, new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()],
  );
}

async function invitations(): Promise<string[]> {
  const result = await db.query<{ token_hash: string }>(
    "select token_hash from public.household_invite order by token_hash",
  );
  return result.rows.map((row) => row.token_hash);
}

beforeEach(async () => {
  db = await createDatabase();
  await db.query("insert into auth.users (id) values ($1), ($2), ($3)", [ADMIN, MEMBER, JOINED]);
  await db.query("insert into public.household (id, name) values ($1, 'Stührmann')", [HOUSEHOLD]);
  await db.query(
    `insert into public.household_member (household_id, user_id, role) values
       ($1, $2, 'admin'), ($1, $3, 'member'), ($1, $4, 'member')`,
    [HOUSEHOLD, ADMIN, MEMBER, JOINED],
  );
});

describe("making an invitation", () => {
  it("works the way the app makes one", async () => {
    await asUser(db, MEMBER, () => invite(MEMBER, INVITE_DAYS, "mine"));
    expect(await invitations()).toEqual(["mine"]);
  });

  it("is refused in another member's name, or in nobody's", async () => {
    await asUser(db, MEMBER, async () => {
      await expect(invite(ADMIN)).rejects.toThrow(/row-level security/);
      await expect(
        db.query(
          "insert into public.household_invite (household_id, token_hash, expires_at) values ($1, 'x', now() + interval '1 day')",
          [HOUSEHOLD],
        ),
      ).rejects.toThrow(/row-level security/);
    });
    expect(await invitations()).toEqual([]);
  });

  it("is refused when it would work for longer than a week", async () => {
    await asUser(db, MEMBER, async () => {
      await expect(invite(MEMBER, INVITE_DAYS + 1)).rejects.toThrow(/row-level security/);
      await expect(invite(MEMBER, 3650)).rejects.toThrow(/row-level security/);
    });
    expect(await invitations()).toEqual([]);
  });
});

describe("the invitations of a member who goes", () => {
  beforeEach(async () => {
    await invite(ADMIN, INVITE_DAYS, "admin-open");
    await invite(MEMBER, INVITE_DAYS, "member-open");
    await invite(MEMBER, -1, "member-expired");
    await invite(MEMBER, INVITE_DAYS, "member-used");
    await db.query(
      "update public.household_invite set used_at = now(), used_by = $1 where token_hash = 'member-used'",
      [JOINED],
    );
  });

  it("go when the admin removes the member, and only theirs", async () => {
    await asUser(db, ADMIN, () => db.query("select public.remove_household_member($1)", [MEMBER]));
    expect(await invitations()).toEqual(["admin-open", "member-used"]);
  });

  it("go when the member leaves, and only theirs", async () => {
    await asUser(db, MEMBER, () => db.query("select public.leave_household()"));
    expect(await invitations()).toEqual(["admin-open", "member-used"]);
  });

  it("stay when someone else goes", async () => {
    await asUser(db, JOINED, () => db.query("select public.leave_household()"));
    expect(await invitations()).toEqual([
      "admin-open",
      "member-expired",
      "member-open",
      "member-used",
    ]);
  });
});

it("keeps both functions to an empty search path", async () => {
  const result = await db.query<{ proname: string; proconfig: string[] }>(
    `select proname, proconfig from pg_proc
     where proname in ('leave_household', 'remove_household_member') order by proname`,
  );
  expect(result.rows).toEqual([
    { proname: "leave_household", proconfig: ['search_path=""'] },
    { proname: "remove_household_member", proconfig: ['search_path=""'] },
  ]);
});
