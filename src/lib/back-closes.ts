/**
 * A step back closes what lies over the page: the view for the shop or for cooking, the
 * Merkzettel, a sheet. Back left the page under them instead, in the shop of all places
 * (review of 29 November 2026).
 *
 * A layer that opens adds an entry to the history, so that the step back has somewhere to
 * go that is still this page. Closed by its own button, a layer leaves that entry where it
 * is, and the next layer uses it again: taking it away would be a step back made by script,
 * and the router answers every step back by dropping the change it is still saving. A page
 * that had a layer open is therefore one entry further from the page before it, and the
 * step that finds nothing to close goes on by itself.
 */

/** What this needs of the browser's history. */
export interface BrowserHistory {
  /** The path of the address shown, without what follows a "?" or a "#". */
  path(): string;
  /** The mark of the entry shown: how many layers' entries it is, or null for a page's own. */
  mark(): number | null;
  /** Adds an entry for the same address with that mark. */
  push(mark: number): void;
  back(): void;
  /** Whether the page was loaded by a step in the history, not by a link or a reload. */
  loadedByStep(): boolean;
}

export interface BackCloses {
  /** A layer opened: `close` is what a step back does to it. Returns what forgets it again. */
  opened(close: () => void): () => void;
  /** The browser stepped to another entry (`popstate`). */
  stepped(): void;
  /** The router opened a page: an entry was added that is not a layer's. */
  added(): void;
  /** Whether the entry shown was reached by a step in the history, not opened by a link. */
  arrivedByStep(): boolean;
  /** How many entries of layers the page shown has in the history, behind it and ahead. */
  ownEntries(): number;
}

export function backCloses(browser: BrowserHistory): BackCloses {
  /** What lies over the page, the lowest first. */
  const open: (() => void)[] = [];
  const here = () => browser.mark() ?? 0;
  /** The entry shown before the step that is being answered. */
  let before = { path: browser.path(), depth: here() };
  /** Layers' entries of this page ahead of the one shown: a step back closed their layers. */
  let ahead = 0;
  let byStep = browser.loadedByStep();
  const look = () => {
    before = { path: browser.path(), depth: here() };
  };

  return {
    opened(close) {
      open.push(close);
      if (here() < open.length) {
        browser.push(here() + 1);
        ahead = 0;
      }
      look();
      return () => {
        const index = open.indexOf(close);
        if (index >= 0) open.splice(index, 1);
      };
    },
    stepped() {
      const depth = here();
      // One page's entries share its path; a jump over several pages is no step down.
      const same = before.path === browser.path();
      const down = same && depth < before.depth;
      ahead = same ? Math.max(0, ahead + before.depth - depth) : 0;
      byStep = true;
      look();
      const closed = open.splice(depth).reverse();
      for (const close of closed) close();
      // The entry left was that of a layer closed long ago: the step was meant for what
      // lies under it.
      if (down && closed.length === 0) browser.back();
    },
    added() {
      ahead = 0;
      byStep = false;
      look();
    },
    arrivedByStep: () => byStep,
    ownEntries: () => here() + ahead,
  };
}
