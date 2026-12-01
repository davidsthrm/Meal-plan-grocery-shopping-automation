import { describe, expect, it } from "vitest";
import {
  orderReview,
  parseReviewOrder,
  reviewOrderText,
  waitingBooks,
  type WaitingJob,
} from "./review-order";

const job = (
  id: string,
  batchId: string,
  createdAt: string,
  position: number,
  book: string | null,
): WaitingJob => ({ id, batchId, createdAt, position, book });

// Two batches: an older one of "Schwäbisch kochen", a newer one of "Asia" made a moment
// apart per page, and one page that named no book.
const JOBS = [
  job("b2", "new", "2026-11-30T10:00:01Z", 2, "Asia"),
  job("a1", "old", "2026-11-20T09:00:00Z", 1, "Schwäbisch kochen"),
  job("b1", "new", "2026-11-30T10:00:00Z", 1, "Asia"),
  job("a2", "old", "2026-11-20T09:00:00Z", 2, "Schwäbisch kochen"),
  job("b3", "new", "2026-11-30T10:00:02Z", 3, null),
];
const ids = (jobs: WaitingJob[]) => jobs.map((one) => one.id);

describe("orderReview", () => {
  it("puts the oldest first, a batch in its pages' order, as the queue did before", () => {
    expect(ids(orderReview(JOBS, { kind: "oldest" }))).toEqual(["a1", "a2", "b1", "b2", "b3"]);
  });

  it("puts the newest batch first, its pages still in their order", () => {
    expect(ids(orderReview(JOBS, { kind: "newest" }))).toEqual(["b1", "b2", "b3", "a1", "a2"]);
  });

  it("puts a cookbook's recipes first, then the others oldest first", () => {
    expect(ids(orderReview(JOBS, { kind: "book", book: "Asia" }))).toEqual([
      "b1",
      "b2",
      "a1",
      "a2",
      "b3",
    ]);
  });

  it("falls back to the oldest first for a cookbook that has nothing waiting any more", () => {
    expect(ids(orderReview(JOBS, { kind: "book", book: "Backen" }))).toEqual(
      ids(orderReview(JOBS, { kind: "oldest" })),
    );
  });
});

describe("the kept order", () => {
  it("reads back what it wrote", () => {
    for (const order of [
      { kind: "oldest" } as const,
      { kind: "newest" } as const,
      { kind: "book", book: "Schwäbisch kochen: Band 2" } as const,
    ]) {
      expect(parseReviewOrder(reviewOrderText(order))).toEqual(order);
    }
  });

  it("is the oldest first when nothing or nothing known is kept", () => {
    for (const text of [undefined, null, "", "buch:", "irgendwas"]) {
      expect(parseReviewOrder(text)).toEqual({ kind: "oldest" });
    }
  });
});

describe("waitingBooks", () => {
  it("names each cookbook once, by name, with how many wait, and leaves out pages of none", () => {
    expect(waitingBooks(JOBS)).toEqual([
      { book: "Asia", count: 2 },
      { book: "Schwäbisch kochen", count: 2 },
    ]);
  });
});
