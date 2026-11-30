"use client";

import { useEffect, useRef } from "react";
import { backCloses, type BackCloses } from "@/lib/back-closes";

/** The field of a history entry that says how many layers' entries it is. */
const MARK = "layers";
/** Where the one for the whole app is kept: a module loaded twice must not answer a step twice. */
const KEPT = "__backCloses";

function markOf(state: unknown): number | null {
  const mark: unknown = (state as Record<string, unknown> | null)?.[MARK];
  return typeof mark === "number" ? mark : null;
}

/** One for the whole app: the layers lie over one another whatever opened them. */
function shared(): BackCloses {
  const kept = window as unknown as Record<string, BackCloses | undefined>;
  if (kept[KEPT]) return kept[KEPT];
  const history = window.history;
  let own = false;
  const layers = backCloses({
    path: () => window.location.pathname,
    mark: () => markOf(history.state),
    // No address: the router copies its own state into the entry and does nothing else.
    push: (mark) => {
      own = true;
      try {
        history.pushState({ [MARK]: mark }, "");
      } finally {
        own = false;
      }
    },
    back: () => history.back(),
    // A step to a page of an earlier load, after the phone had put the app away.
    loadedByStep: () =>
      (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
        ?.type === "back_forward",
  });
  // The router adds an entry for every page it opens and writes the entry shown again after
  // every change, both without saying so and the second without the mark: a tick in the
  // shop has the note read again, and the view's entry was a page's own from then on. As
  // the router does for its own state, the two are wrapped: an entry added is known here,
  // and an entry written again for the same page keeps its mark.
  const { pushState, replaceState } = history;
  history.pushState = function (data, unused, url) {
    pushState.call(history, data, unused, url);
    if (!own) layers.added();
  };
  history.replaceState = function (data: unknown, unused, url) {
    const mark = markOf(history.state);
    const samePage =
      new URL(url ?? window.location.href, window.location.href).pathname ===
      window.location.pathname;
    const plain = data === null || data === undefined || typeof data === "object";
    const keep = mark !== null && samePage && plain && markOf(data) === null;
    replaceState.call(
      history,
      keep ? { ...(data as object | null), [MARK]: mark } : data,
      unused,
      url,
    );
  };
  window.addEventListener("popstate", layers.stepped);
  kept[KEPT] = layers;
  return layers;
}

/**
 * While `open`, a step back (the button, or the swipe from the screen's edge) closes the
 * layer with `close` instead of leaving the page under it. See `lib/back-closes.ts`.
 */
export function useBackCloses(open: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  // Listening from the start, in the header's Merkzettel: a step is known before a layer is.
  useEffect(() => {
    shared();
  }, []);
  useEffect(() => {
    if (!open) return;
    return shared().opened(() => latest.current());
  }, [open]);
}

/**
 * Whether the page shown was reached by a step in the history, not opened by a link. Not to
 * be asked while a page stepped to is being drawn: the router hears of the step first and
 * draws at once, before the step is known here. A frame later it is.
 */
export const arrivedByStep = (): boolean => shared().arrivedByStep();

/** The history's length without the entries the layers of the page shown added to it. */
export const pagesInHistory = (): number => window.history.length - shared().ownEntries();
