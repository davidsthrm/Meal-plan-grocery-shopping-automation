/**
 * Whether the screen is wide enough for Einkauf's two panes, said by the device itself in a
 * cookie (`WideScreen`): the server cannot see the screen, and a phone must not carry a note
 * it does not show.
 */
export const PANES_COOKIE = "panes";

/** 64rem, an iPad held across and a laptop: where the panes begin (Tailwind's `lg`). */
export const PANES_MEDIA = "(min-width: 64rem)";
