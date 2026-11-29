import { describe, expect, it } from "vitest";
import { RECOVERY_WINDOW_SECONDS, isRecoverySession } from "./recovery";

const NOW = 1_796_000_000;

describe("isRecoverySession", () => {
  it("knows a session the link with a code signed in", () => {
    expect(isRecoverySession({ amr: [{ method: "recovery", timestamp: NOW - 60 }] }, NOW)).toBe(
      true,
    );
  });

  it("knows a session the link with the hashed token signed in", () => {
    expect(isRecoverySession({ amr: [{ method: "otp", timestamp: NOW - 60 }] }, NOW)).toBe(true);
  });

  it("is not a session signed in with the password", () => {
    expect(isRecoverySession({ amr: [{ method: "password", timestamp: NOW - 60 }] }, NOW)).toBe(
      false,
    );
  });

  it("is no longer one an hour after the link signed in", () => {
    const at = (timestamp: number) => ({ amr: [{ method: "recovery", timestamp }] });
    expect(isRecoverySession(at(NOW - RECOVERY_WINDOW_SECONDS), NOW)).toBe(true);
    expect(isRecoverySession(at(NOW - RECOVERY_WINDOW_SECONDS - 1), NOW)).toBe(false);
  });

  it("finds the link among other methods of the session", () => {
    const amr = [
      { method: "otp", timestamp: NOW - 30 },
      { method: "password", timestamp: NOW - 86_400 },
    ];
    expect(isRecoverySession({ amr }, NOW)).toBe(true);
  });

  it("does not trust claims without a time or without any methods", () => {
    expect(isRecoverySession({ amr: ["recovery"] }, NOW)).toBe(false);
    expect(isRecoverySession({ amr: [{ method: "recovery" }] }, NOW)).toBe(false);
    expect(isRecoverySession({ amr: [null] }, NOW)).toBe(false);
    expect(isRecoverySession({}, NOW)).toBe(false);
    expect(isRecoverySession(null, NOW)).toBe(false);
  });
});
