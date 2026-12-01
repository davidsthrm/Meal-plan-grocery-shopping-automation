"use client";

import { reviewOrderText, type ReviewOrder } from "@/domain/import/review-order";
import { chooseReviewOrder } from "../actions";

/**
 * "Reihenfolge": which recipes come first while checking, the oldest, the newest or one
 * cookbook's with how many wait from it. Chosen, it is kept on the device and the first
 * recipe in it opens (`chooseReviewOrder`).
 */
export function ReviewOrderChoice({
  order,
  books,
}: {
  order: ReviewOrder;
  books: { book: string; count: number }[];
}) {
  return (
    <form action={chooseReviewOrder}>
      <label className="flex items-center gap-2 text-sm text-muted">
        Reihenfolge
        <select
          name="reihenfolge"
          defaultValue={reviewOrderText(order)}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
          className="field field-select w-auto max-w-64 text-ink"
        >
          <option value="alt">Älteste zuerst</option>
          <option value="neu">Neueste zuerst</option>
          {books.length > 0 && (
            <optgroup label="Ein Kochbuch zuerst">
              {books.map(({ book, count }) => (
                <option key={book} value={reviewOrderText({ kind: "book", book })}>
                  {book} ({count})
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
    </form>
  );
}
