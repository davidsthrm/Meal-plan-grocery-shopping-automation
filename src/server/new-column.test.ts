import { describe, expect, it } from "vitest";
import { withNewColumn } from "./new-column";

describe("withNewColumn", () => {
  type Row = { key: string; covers: { quantity: number } | null };
  const fill = (row: { key: string }): Row => ({ ...row, covers: null });
  const without = async () => ({ data: [{ key: "milch@main" }], error: null });

  it("reads with the column where the database has it", async () => {
    const read = async () => ({
      data: [{ key: "milch@main", covers: { quantity: 1 } }] as Row[],
      error: null,
    });
    expect(await withNewColumn(read, without, fill)).toEqual({
      data: [{ key: "milch@main", covers: { quantity: 1 } }],
      error: null,
    });
  });

  it.each(["42703", "PGRST204"])(
    "reads without it while the migration is not applied (%s)",
    async (code) => {
      const read = async () => ({
        data: null,
        error: { code, message: "column shopping_line_state.covers does not exist" },
      });
      expect(await withNewColumn(read, without, fill)).toEqual({
        data: [{ key: "milch@main", covers: null }],
        error: null,
      });
    },
  );

  it("passes on any other failure", async () => {
    const error = { code: "57014", message: "canceling statement due to statement timeout" };
    const read = async () => ({ data: null as Row[] | null, error });
    expect(await withNewColumn(read, without, fill)).toEqual({ data: null, error });
  });
});
