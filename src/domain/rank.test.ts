import { describe, expect, it } from "vitest";
import { rank } from "./rank";

const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
const order = (seed: string) => [...ids].sort((a, b) => rank(seed, a) - rank(seed, b)).join("");

describe("rank", () => {
  it("gives the same order for the same seed", () => {
    expect(order("Monday")).toBe(order("Monday"));
  });

  it("gives another order for another seed", () => {
    const orders = new Set(["Mo", "Di", "Mi", "Do", "Fr"].map(order));
    expect(orders.size).toBeGreaterThan(3);
    expect(orders.has("abcdefgh")).toBe(false);
  });

  it("ranks with whole numbers", () => {
    expect(Number.isInteger(rank("seed", "id"))).toBe(true);
    expect(rank("seed", "id")).toBeGreaterThanOrEqual(0);
  });
});
