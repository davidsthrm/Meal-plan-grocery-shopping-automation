import { spawnSync } from "node:child_process";

/**
 * Applies the migrations to the Supabase project of the browser tests
 * (`npm run db:push:test`). The family's project gets its migrations on a merge into
 * `main`; the tests' project is nobody's deployment, so it is pushed by hand, by its
 * connection string in `.env.e2e.local` and without changing which project the repo is
 * linked to.
 */
const url = process.env.E2E_DB_URL;
if (!url) {
  console.error("E2E_DB_URL is missing in .env.e2e.local: the session pooler's connection string.");
  process.exit(1);
}
// Without a question: it is the tests' project, and a question waits for an answer for ever
// where nobody types.
const pushed = spawnSync("npx", ["supabase", "db", "push", "--db-url", url, "--yes"], {
  stdio: "inherit",
});
process.exit(pushed.status ?? 1);
