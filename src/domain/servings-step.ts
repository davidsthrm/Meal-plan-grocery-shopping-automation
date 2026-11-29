/** The most persons a meal is cooked for. */
export const MOST_PERSONS = 99;

/**
 * The most of a recipe that is made in a unit of its own: 120 Plätzchen, 2250 ml of syrup.
 * One cap of 99 for both turned such a recipe into 99 with a single tap on its stepper, and
 * taking back an emptied meal of that kind failed (review of 29 November 2026).
 */
export const MOST_SERVINGS = 9999;

/**
 * What one tap on the stepper asks for: one more or one less. Zero takes the recipe off.
 * Persons stop at 99, a recipe's own unit at 9999; an amount that is planned above its most
 * is never cut down by a tap, only stepped.
 */
export function servingsAfterStep(shown: number, step: 1 | -1, unit: string | null = null): number {
  const most = Math.max(shown, unit === null ? MOST_PERSONS : MOST_SERVINGS);
  return Math.min(most, Math.max(0, shown + step));
}

/**
 * The number the stepper shows: what the last tap on its way asked for (`sent`, from the
 * pending form), or else what is planned. Taps that queue behind each other each start from
 * the number shown, so three quick taps on "+" end three higher.
 */
export function shownServings(planned: number, sent: unknown): number {
  return typeof sent === "string" && /^\d+$/.test(sent) ? Number(sent) : planned;
}
