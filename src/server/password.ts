import "server-only";
import { isRecoverySession } from "@/lib/recovery";
import { requestOrigin } from "./request-origin";
import { createSessionClient } from "./supabase/server";

/**
 * Passwords are Supabase Auth's: changed by a signed-in member, or set again after
 * "Passwort vergessen" from a link that Supabase sends by e-mail.
 */

/** Where the link of a reset e-mail leads: it signs in and asks for the new password. */
export const RESET_LANDING = "/auth/bestaetigen";
export const NEW_PASSWORD_PAGE = "/passwort-neu";

type SessionClient = Awaited<ReturnType<typeof createSessionClient>>;

/**
 * Whether the signed-in session came from the link of a reset e-mail, within the hour: only
 * then is a new password set without the current one (`lib/recovery.ts`).
 */
export async function cameByResetLink(): Promise<boolean> {
  const db = await createSessionClient();
  const { data } = await db.auth.getClaims();
  return isRecoverySession(data?.claims, Date.now() / 1000);
}

/**
 * Changes the signed-in member's password after checking the one they have now, so that a
 * phone left open is not enough to take over the account. Answers what went wrong, in the
 * words of the form, or null.
 */
export async function changePassword(current: string, next: string): Promise<string | null> {
  const db = await createSessionClient();
  const { data } = await db.auth.getUser();
  const email = data.user?.email;
  if (!email) return "Du bist nicht mehr angemeldet. Bitte melde dich neu an.";
  const checked = await db.auth.signInWithPassword({ email, password: current });
  if (checked.error) return "Das jetzige Passwort stimmt nicht.";
  // With the session just signed in: with "Secure password change" on, Supabase takes a new
  // password only from a session younger than a day.
  return updatePassword(db, next);
}

/** Sets the password of whoever came by a reset link (checked by `cameByResetLink`). */
export async function storeNewPassword(next: string): Promise<string | null> {
  return updatePassword(await createSessionClient(), next);
}

async function updatePassword(db: SessionClient, next: string): Promise<string | null> {
  const { error } = await db.auth.updateUser({ password: next });
  if (!error) return null;
  if (error.code === "same_password") return "Das neue Passwort ist dasselbe wie das alte.";
  if (error.code === "weak_password") return "Dieses Passwort ist zu leicht zu erraten.";
  console.error(`store new password: ${error.message}`);
  return "Das Passwort konnte nicht gespeichert werden. Bitte versuche es noch einmal.";
}

/**
 * Asks Supabase to send a link to set a new password. Whether an account has this address
 * is never said: the answer is the same either way. Only a refusal to send at all, when too
 * many e-mails went out, is told, or nobody would know why none arrives.
 */
export async function sendPasswordReset(email: string): Promise<"sent" | "too-many"> {
  const db = await createSessionClient();
  const { error } = await db.auth.resetPasswordForEmail(email, {
    redirectTo: `${await requestOrigin()}${RESET_LANDING}`,
  });
  if (!error) return "sent";
  if (error.status === 429 || error.code === "over_email_send_rate_limit") return "too-many";
  // Anything else (an unknown address included, should Supabase ever say so) looks sent.
  console.error(`send password reset: ${error.message}`);
  return "sent";
}
