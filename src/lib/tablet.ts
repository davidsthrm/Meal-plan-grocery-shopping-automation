/**
 * The one line between a phone and a screen to plan on, the same as the `tablet` variant of
 * the stylesheet: an iPad, upright or across, and a laptop, but not a phone held across. What
 * is only arranged differently is decided by the stylesheet; what a phone must not load at
 * all (planning, looking after the recipes) is decided by the server, which cannot see the
 * screen, so the device says it in a cookie (`TabletWatch`).
 */
export const TABLET_MEDIA = "(width >= 46rem) and (height >= 30rem)";

export const TABLET_COOKIE = "tablet";
