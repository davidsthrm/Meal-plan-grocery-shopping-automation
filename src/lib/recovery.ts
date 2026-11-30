/**
 * Whether a session came from the link of a "Passwort vergessen" e-mail, read from its
 * token's `amr` claim, which Supabase signs. Only such a session may set a new password
 * without the current one: anyone else holding an open session (an unlocked phone) could
 * take the account over for good (found by the review of 29 November 2026).
 *
 * Supabase Auth names the method by the kind of link: `recovery` when the link carries a
 * code (`exchangeCodeForSession`), `otp` when it carries the hashed token (`verifyOtp`, which
 * always issues `otp`). An `otp` proves the same as a recovery link: whoever signed in reads
 * the member's e-mail. Each entry has the time it was used; the session keeps its entries
 * for as long as it lasts, weeks, so only a recent one counts.
 */

/** As long as the link itself works: a new password is set right after it signed in. */
export const RECOVERY_WINDOW_SECONDS = 60 * 60;

const BY_EMAIL_LINK = new Set(["recovery", "otp"]);

export function isRecoverySession(
  claims: { amr?: unknown } | null | undefined,
  nowSeconds: number,
): boolean {
  if (!Array.isArray(claims?.amr)) return false;
  return claims.amr.some(
    (entry: unknown) =>
      typeof entry === "object" &&
      entry !== null &&
      "method" in entry &&
      "timestamp" in entry &&
      typeof entry.method === "string" &&
      BY_EMAIL_LINK.has(entry.method) &&
      typeof entry.timestamp === "number" &&
      nowSeconds - entry.timestamp <= RECOVERY_WINDOW_SECONDS,
  );
}
