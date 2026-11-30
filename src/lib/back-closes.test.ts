import { describe, expect, it } from "vitest";
import { backCloses } from "./back-closes";

/** A browser's history with the router in it, which adds an entry for every page opened. */
function browser(start = "/einkauf", loadedByStep = false) {
  const entries: { href: string; mark: number | null }[] = [{ href: start, mark: null }];
  let index = 0;
  const layers = backCloses({
    path: () => entries[index].href.split("?")[0],
    mark: () => entries[index].mark,
    push: (mark) => {
      entries.splice(index + 1, Infinity, { href: entries[index].href, mark });
      index += 1;
    },
    back: () => back(),
    loadedByStep: () => loadedByStep,
  });
  function back(steps = 1) {
    index -= steps;
    layers.stepped();
  }
  return {
    layers,
    back,
    forward() {
      index += 1;
      layers.stepped();
    },
    /** The router opens a page. */
    open(href: string) {
      entries.splice(index + 1, Infinity, { href, mark: null });
      index += 1;
      layers.added();
    },
    at: () => entries[index].href,
    entries: () => entries.length,
  };
}

/** A layer and whether a step back closed it. */
function layer(layers: ReturnType<typeof browser>["layers"]) {
  const state = { closed: false, forget: () => {} };
  state.forget = layers.opened(() => {
    state.closed = true;
    state.forget();
  });
  return state;
}

describe("a step back closes what lies over the page", () => {
  it("closes the view for the shop and stays on the note", () => {
    const b = browser("/einkauf");
    b.open("/einkauf/note");
    const view = layer(b.layers);
    b.back();
    expect(view.closed).toBe(true);
    expect(b.at()).toBe("/einkauf/note");
    b.back();
    expect(b.at()).toBe("/einkauf");
  });

  it("leaves the page in one step after the view was closed by its button", () => {
    const b = browser("/einkauf");
    b.open("/einkauf/note");
    layer(b.layers).forget();
    b.back();
    expect(b.at()).toBe("/einkauf");
  });

  it("adds one entry however often a layer is opened and closed", () => {
    const b = browser("/woche");
    for (let i = 0; i < 4; i++) layer(b.layers).forget();
    expect(b.entries()).toBe(2);
    const sheet = layer(b.layers);
    expect(b.entries()).toBe(2);
    b.back();
    expect(sheet.closed).toBe(true);
    expect(b.at()).toBe("/woche");
  });

  it("closes the sheet first and the view under it with the next step", () => {
    const b = browser("/einkauf/note");
    const view = layer(b.layers);
    const sheet = layer(b.layers);
    b.back();
    expect([sheet.closed, view.closed]).toEqual([true, false]);
    b.back();
    expect(view.closed).toBe(true);
    expect(b.at()).toBe("/einkauf/note");
  });

  it("closes the view when the sheet over it was closed by its button", () => {
    const b = browser("/einkauf/note");
    const view = layer(b.layers);
    layer(b.layers).forget();
    b.back();
    expect(view.closed).toBe(true);
    expect(b.at()).toBe("/einkauf/note");
  });

  it("knows the entry of a sheet a link was followed from, on the way back", () => {
    const b = browser("/rezepte");
    b.open("/woche");
    // "Mehr zur Woche", then "Statistik": the page changes under the sheet.
    const sheet = layer(b.layers);
    b.open("/woche/statistik");
    sheet.forget();
    b.back();
    expect(b.at()).toBe("/woche");
    // The week is left with one more step: the sheet's entry is passed by.
    b.back();
    expect(b.at()).toBe("/rezepte");
  });

  it("is not misled by what it knew of a page that was opened again", () => {
    const b = browser("/woche");
    layer(b.layers).forget();
    b.open("/rezepte");
    b.open("/woche");
    const sheet = layer(b.layers);
    b.back();
    expect(sheet.closed).toBe(true);
    expect(b.at()).toBe("/woche");
    b.back();
    expect(b.at()).toBe("/rezepte");
  });

  it("passes by the entry of a closed view on the way back from another page", () => {
    const b = browser("/woche");
    b.open("/einkauf?zettel=1");
    layer(b.layers).forget();
    // "← Alle Zettel" is a page of the same path.
    b.open("/einkauf");
    b.back();
    expect(b.at()).toBe("/einkauf?zettel=1");
    b.back();
    expect(b.at()).toBe("/woche");
  });

  it("uses the entry of a sheet again that comes back with its page", () => {
    const b = browser("/woche");
    const sheet = layer(b.layers);
    // The recipe's link in a meal's sheet; back on the week the sheet is open as it was.
    b.open("/rezepte/1");
    sheet.forget();
    b.back();
    const again = layer(b.layers);
    expect(b.entries()).toBe(3);
    b.back();
    expect([again.closed, b.at()]).toEqual([true, "/woche"]);
  });

  it("takes a jump over several pages for no step down", () => {
    const b = browser("/rezepte");
    b.open("/woche");
    b.open("/einkauf");
    layer(b.layers).forget();
    b.back(3);
    expect(b.at()).toBe("/rezepte");
  });

  it("says whether a page was stepped to, and counts the layers' entries of a page", () => {
    const b = browser("/rezepte");
    expect(b.layers.arrivedByStep()).toBe(false);
    b.open("/rezepte/1");
    expect([b.layers.arrivedByStep(), b.layers.ownEntries()]).toEqual([false, 0]);
    // The cooking view, closed by its button: one entry behind the one shown.
    const cooking = layer(b.layers);
    cooking.forget();
    expect(b.layers.ownEntries()).toBe(1);
    // Opened again and closed by a step back: one entry ahead.
    layer(b.layers);
    b.back();
    expect([b.at(), b.layers.ownEntries()]).toEqual(["/rezepte/1", 1]);
    b.back();
    expect([b.at(), b.layers.arrivedByStep(), b.layers.ownEntries()]).toEqual([
      "/rezepte",
      true,
      0,
    ]);
    // A page opened by a link was not stepped to.
    b.open("/rezepte/2");
    expect(b.layers.arrivedByStep()).toBe(false);
    // A page loaded by a step, after the phone had put the app away, was.
    expect(browser("/rezepte", true).layers.arrivedByStep()).toBe(true);
  });

  it("leaves a step forward and a step between pages alone", () => {
    const b = browser("/einkauf");
    b.open("/einkauf/note");
    const view = layer(b.layers);
    b.back();
    b.forward();
    expect(b.at()).toBe("/einkauf/note");
    expect(view.closed).toBe(true);
    b.open("/rezepte");
    b.back();
    expect(b.at()).toBe("/einkauf/note");
  });
});
