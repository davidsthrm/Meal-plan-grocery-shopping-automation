import "server-only";
import { cookies } from "next/headers";
import {
  orderReview,
  parseReviewOrder,
  type ReviewOrder,
  type WaitingJob,
} from "@/domain/import/review-order";
import { allRows, type Db } from "@/server/catalog";

/** Where a device keeps the order it checks recipes in ("Reihenfolge" on "Prüfen"). */
export const REVIEW_ORDER_COOKIE = "pruefen-reihenfolge";

/** The order this device checks recipes in: the oldest first until it chose another. */
export async function reviewOrder(): Promise<ReviewOrder> {
  return parseReviewOrder((await cookies()).get(REVIEW_ORDER_COOKIE)?.value);
}

/**
 * Every recipe that waits to be checked, with the cookbook it is from, in the order chosen.
 * Read page by page: an import of a whole cookbook leaves hundreds waiting.
 */
export async function loadWaiting(db: Db, order: ReviewOrder): Promise<WaitingJob[]> {
  const rows = await allRows(
    (from, to) =>
      db
        .from("import_job")
        .select(
          "id, batch_id, created_at, position, recipe:recipe!import_job_household_id_recipe_id_fkey(source_book)",
        )
        .eq("status", "needs_review")
        .not("recipe_id", "is", null)
        .order("id")
        .range(from, to),
    "load review queue",
  );
  return orderReview(
    rows.map((row) => ({
      id: row.id,
      batchId: row.batch_id,
      createdAt: row.created_at,
      position: row.position,
      book: row.recipe?.source_book?.trim() || null,
    })),
    order,
  );
}
