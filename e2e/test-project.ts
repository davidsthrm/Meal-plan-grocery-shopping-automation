import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

/**
 * The browser tests run against a Supabase project of their own, in an organization of its
 * own. Until 30 November 2026 they ran against the family's project as a separate test
 * household: every request of a test is a line in that project's logs, a day of tests made
 * 235,000 of them, and the organization went over its log quota, with the family's app
 * about to be restricted. Quotas are counted per organization, so the tests moved out.
 */
export const TEST_ENV = ".env.e2e.local";

const NEEDED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
] as const;

/**
 * What is wrong with the tests' settings, or null: the file is missing, lacks a value, or
 * names the project the app itself uses (`.env.local`), which the tests must never touch.
 */
export function testProjectProblem(test: string | null, app: string | null): string | null {
  if (test === null) {
    return `${TEST_ENV} is missing: the browser tests need a Supabase project of their own (docs/DEVELOPMENT.md, "Testing").`;
  }
  const settings = parseEnv(test);
  const missing = NEEDED.filter((name) => !settings[name]);
  if (missing.length > 0) return `${TEST_ENV} lacks ${missing.join(", ")}.`;
  const family = app === null ? undefined : parseEnv(app).NEXT_PUBLIC_SUPABASE_URL;
  if (family && family === settings.NEXT_PUBLIC_SUPABASE_URL) {
    return `${TEST_ENV} names the project of .env.local: the browser tests must not run against the family's project.`;
  }
  return null;
}

const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);

/**
 * Puts the tests' project into the environment, over anything set before, so that the
 * fixtures and the server Playwright starts both use it. The other settings of `.env.local`
 * (the models' key) are left to the server to read itself.
 */
export function loadTestProject(root: string): void {
  const test = read(path.join(root, TEST_ENV));
  const problem = testProjectProblem(test, read(path.join(root, ".env.local")));
  if (problem) throw new Error(problem);
  Object.assign(process.env, parseEnv(test!));
}
