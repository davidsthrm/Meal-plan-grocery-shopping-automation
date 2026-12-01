/**
 * The order in which recipes wait to be checked ("Prüfen"). The household imports a cookbook
 * at a time and wanted to choose what comes first: a cookbook's recipes, or the newest
 * (30 November 2026). Without a choice the oldest come first, as before.
 */

/** A recipe that waits to be checked, as far as its place in the queue goes. */
export interface WaitingJob {
  id: string;
  batchId: string;
  /** When the job was made: a batch's jobs are made together, as its pages came in. */
  createdAt: string;
  /** Its page's place in its batch. */
  position: number;
  /** The cookbook it is from, as read; null where the page said none. */
  book: string | null;
}

export type ReviewOrder =
  | { kind: "oldest" }
  | { kind: "newest" }
  /** One cookbook's recipes first, then the others oldest first. */
  | { kind: "book"; book: string };

const BOOK = "buch:";

/** The order as it is kept on the device: "alt", "neu" or "buch:<cookbook>". */
export function reviewOrderText(order: ReviewOrder): string {
  if (order.kind === "book") return `${BOOK}${order.book}`;
  return order.kind === "newest" ? "neu" : "alt";
}

/** The kept order read back; anything else is the oldest first. */
export function parseReviewOrder(text: string | null | undefined): ReviewOrder {
  if (text === "neu") return { kind: "newest" };
  if (text?.startsWith(BOOK) && text.length > BOOK.length) {
    return { kind: "book", book: text.slice(BOOK.length) };
  }
  return { kind: "oldest" };
}

const oldestFirst = (a: WaitingJob, b: WaitingJob) =>
  a.createdAt.localeCompare(b.createdAt) || a.position - b.position;

/**
 * The waiting recipes in the order chosen. Newest first goes by batch, the newest batch
 * first and its pages still in their order: a batch's jobs are made a moment apart, and
 * by job alone its pages came backwards.
 */
export function orderReview(jobs: readonly WaitingJob[], order: ReviewOrder): WaitingJob[] {
  const oldest = [...jobs].sort(oldestFirst);
  if (order.kind === "oldest") return oldest;
  if (order.kind === "book") {
    return [
      ...oldest.filter((job) => job.book === order.book),
      ...oldest.filter((job) => job.book !== order.book),
    ];
  }
  const newestOf = new Map<string, string>();
  for (const job of jobs) {
    const known = newestOf.get(job.batchId);
    if (!known || job.createdAt > known) newestOf.set(job.batchId, job.createdAt);
  }
  return [...jobs].sort(
    (a, b) =>
      (newestOf.get(b.batchId) ?? "").localeCompare(newestOf.get(a.batchId) ?? "") ||
      a.batchId.localeCompare(b.batchId) ||
      a.position - b.position,
  );
}

/** The cookbooks with recipes waiting, by name, with how many wait from each. */
export function waitingBooks(jobs: readonly WaitingJob[]): { book: string; count: number }[] {
  const count = new Map<string, number>();
  for (const job of jobs) if (job.book) count.set(job.book, (count.get(job.book) ?? 0) + 1);
  return [...count]
    .map(([book, n]) => ({ book, count: n }))
    .sort((a, b) => a.book.localeCompare(b.book, "de"));
}
