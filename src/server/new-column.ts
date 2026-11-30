/**
 * Reading a column a migration adds, while that migration may not be applied yet. On a merge
 * the app is deployed and the migrations are applied at about the same time, in no fixed
 * order: an app live a moment before its column exists failed on every read of it
 * (30 November 2026). It can go once the migration is in every environment.
 */

type Answer<T> = { data: T[] | null; error: { code?: string; message: string } | null };

/** What Postgres (undefined_column) and PostgREST (not in its schema cache) answer. */
const MISSING_COLUMN = new Set(["42703", "PGRST204"]);

/**
 * Reads with the new column, and where the database does not know it yet, once more without
 * it (`readWithout`), each row given what stands for the column missing (`fill`).
 */
export async function withNewColumn<A, B>(
  read: () => PromiseLike<Answer<A>>,
  readWithout: () => PromiseLike<Answer<B>>,
  fill: (row: B) => A,
): Promise<Answer<A>> {
  const answer = await read();
  if (!answer.error || !MISSING_COLUMN.has(answer.error.code ?? "")) return answer;
  const without = await readWithout();
  return { data: without.data?.map(fill) ?? null, error: without.error };
}
