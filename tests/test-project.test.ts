import { describe, expect, it } from "vitest";
import { testProjectProblem } from "../e2e/test-project";

const TEST = [
  "NEXT_PUBLIC_SUPABASE_URL=https://tests.supabase.co",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_x",
  "SUPABASE_SECRET_KEY=sb_secret_x",
].join("\n");
const APP = "NEXT_PUBLIC_SUPABASE_URL=https://family.supabase.co\nSUPABASE_SECRET_KEY=sb_secret_y";

describe("the browser tests' own project", () => {
  it("is fine when it is complete and not the app's", () => {
    expect(testProjectProblem(TEST, APP)).toBeNull();
    expect(testProjectProblem(TEST, null)).toBeNull();
  });

  it("is asked for when its file is missing", () => {
    expect(testProjectProblem(null, APP)).toMatch(/\.env\.e2e\.local is missing/);
  });

  it("names what its file lacks", () => {
    expect(testProjectProblem("NEXT_PUBLIC_SUPABASE_URL=https://tests.supabase.co", APP)).toBe(
      ".env.e2e.local lacks NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.",
    );
  });

  it("is refused when it is the family's project", () => {
    const same = TEST.replace("https://tests.supabase.co", "https://family.supabase.co");
    expect(testProjectProblem(same, APP)).toMatch(/must not run against the family's project/);
  });
});
