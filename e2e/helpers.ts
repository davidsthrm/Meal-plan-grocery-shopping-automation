import { expect, type Locator, type Page } from "@playwright/test";
import { onPhone } from "./fixtures";

// Helpers on the page that several spec files share. What puts the database into a known
// state is in fixtures.ts.

/** A meal on the week plan, by its name ("Dienstag Abend"). */
export const meal = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** Plans a recipe for a meal by searching for it, and goes back to the week plan. */
export async function plan(page: Page, name: string, recipe: string) {
  await choose(page, name);
  await page.getByPlaceholder("Titel oder Zutat").fill(recipe);
  await page
    .getByRole("region", { name: "Treffer beim Tippen" })
    .getByRole("button", { name: `${recipe} einplanen` })
    .click();
  await backToWeek(page);
  await expect(meal(page, name)).toContainText(recipe);
}

/**
 * Opens the recipe chooser for a meal. On a phone its "+" leads to the chooser's page; on an
 * iPad and a laptop the meal is its pen as a whole ("… planen"), and its pane is the chooser,
 * or holds "Selbst wählen" beside a suggestion (6 December 2026).
 */
export async function choose(page: Page, name: string) {
  const cell = meal(page, name);
  await expect(cell).toBeVisible();
  if (onPhone(page)) return cell.getByRole("link", { name: `${name} planen` }).click();
  const pane = await openPane(page, name);
  const search = pane.getByPlaceholder("Titel oder Zutat");
  const self = pane.getByRole("link", { name: "Selbst wählen" });
  await expect(search.or(self)).toBeVisible();
  if (await self.isVisible()) await self.click();
  await expect(search).toBeVisible();
}

/**
 * Writes the meal being chosen for down as typed: in the field "Eigener Eintrag" of the
 * chooser's page on a phone, as the search's last row ("„…“ eintragen") in the pane on an
 * iPad and a laptop. Then back to the week.
 */
export async function writeDown(page: Page, text: string) {
  if (onPhone(page)) {
    await page.getByLabel("Eigener Eintrag").fill(text);
    await page.getByRole("button", { name: "Eintragen" }).click();
  } else {
    await page.getByPlaceholder("Titel oder Zutat").fill(text);
    await page
      .getByRole("region", { name: "Treffer beim Tippen" })
      .getByRole("button", { name: `„${text}“ eintragen` })
      .click();
  }
  await backToWeek(page);
}

/**
 * Back to the week after something was chosen: "← Wochenplan" on a phone's chooser page. In
 * the pane, the meal is planned and the pane goes on to the next open meal, or closes: it is
 * closed, as the week was before.
 */
export async function backToWeek(page: Page) {
  if (onPhone(page)) return page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page).not.toHaveURL(/waehlen=/);
  await closePen(page);
}

/** An open meal: its "planen" link or pen, or a suggestion standing in it. */
export const open = (page: Page, name: string) =>
  meal(page, name)
    .getByRole(onPhone(page) ? "link" : "button", { name: `${name} planen` })
    .or(meal(page, name).getByRole("group", { name: "Vorschlag" }))
    .first();

/** The pane of an open meal on an iPad or a laptop, opened by a tap on the meal. */
export async function openPane(page: Page, name: string): Promise<Locator> {
  // Not one on its way out: a form sent from it closes it.
  await expect(page.locator("dialog.going")).toHaveCount(0);
  const pane = page.getByRole("dialog", { name, exact: true });
  if (!(await pane.isVisible())) {
    await meal(page, name)
      .getByRole("button", { name: `${name} planen` })
      .click();
  }
  await expect(pane).toBeVisible();
  return pane;
}

/**
 * The pen of a planned meal, opened: everything that is done with the meal is a row of what
 * it opens, a sheet on a phone and a pane down the right edge on a wider screen. Opened
 * already, it is that one.
 */
export async function openPen(page: Page, name: string): Promise<Locator> {
  // Not one on its way out: a form sent from it closes it.
  await expect(page.locator("dialog.going")).toHaveCount(0);
  const pen = page.getByRole("dialog", { name, exact: true });
  if (!(await pen.isVisible())) {
    await meal(page, name)
      .getByRole("button", { name: `${name} bearbeiten` })
      .click();
  }
  await expect(pen).toBeVisible();
  return pen;
}

/** Closes the pen's sheet or panel that is open, if one is. */
export async function closePen(page: Page) {
  await expect(page.locator("dialog.going")).toHaveCount(0);
  const open = page.getByRole("dialog");
  if (await open.isVisible()) await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
}

/**
 * Opens the recipe of a planned meal: its dish on a phone's week, "Rezept ansehen" in its pane
 * on an iPad or a laptop, where the dish is no link.
 */
export async function openRecipe(page: Page, name: string, recipe: string) {
  if (onPhone(page)) return meal(page, name).getByRole("link", { name: recipe }).click();
  await (
    await openPen(page, name)
  )
    .getByRole("link", { name: new RegExp(`^(Rezept ansehen|${recipe})$`) })
    .click();
}

/** Where a planned meal's persons are stepped: in its pen's sheet or pane. */
export const persons = (page: Page, name: string): Promise<Locator> => openPen(page, name);

/**
 * Where the week's count and "Drucken" are: on the week from the tablet width on, in the
 * sheet "Mehr zur Woche" on a phone's week, which this opens.
 */
export async function weekMore(page: Page): Promise<Locator | Page> {
  // A phone has them in "Mehr", and so has the board from 64rem on (30 November 2026).
  if (!onPhone(page) && page.viewportSize()!.width < 1024) return page;
  await page.getByRole("button", { name: "Mehr", exact: true }).click();
  const more = page.getByRole("dialog", { name: "Mehr zur Woche" });
  await expect(more).toBeVisible();
  return more;
}

/** A shopping note among the others: the notes still to do, or those done at the foot. */
export const tile = (page: Page, note: string) =>
  page.getByRole("list", { name: /Zettel$/ }).getByRole("link", { name: new RegExp(`^${note}`) });

/**
 * Einkauf in one column on the desktop project too. From 64rem (1024px) on it lies in two
 * panes, the notes as rows beside the open one; the tests that walk the notes as tiles, read
 * their first lines and go back to them ("← Alle Zettel") see it as a phone and an iPad
 * upright do. The panes have their own tests (`einkauf-panes.spec.ts`).
 */
export async function onePane(page: Page) {
  const size = page.viewportSize();
  if (size && size.width >= 1024) await page.setViewportSize({ width: 1000, height: size.height });
}

/** The shopping note picked up. */
export const sheet = (page: Page, note: string) =>
  page.getByRole("region", { name: note, exact: true });

/** Whether the service worker has kept the page shown, with `text` on it. */
export async function keptWith(page: Page, text: string): Promise<boolean> {
  const url = new URL(page.url());
  return page.evaluate(
    async ({ key, text }) => {
      const kept = await caches.match(key);
      return kept ? (await kept.text()).includes(text) : false;
    },
    { key: url.origin + url.pathname + url.search, text },
  );
}

/**
 * On Entdecken: "+ Rezept" is the last thing in the search row, a finger tall, and the field
 * beside it still has room for its words ("Titel oder Zutat").
 */
export async function expectSearchRowWithAdd(page: Page) {
  const field = page.getByPlaceholder("Titel oder Zutat");
  const add = page.getByRole("link", { name: "Rezept hinzufügen", exact: true });
  // While the page streams in, the row stands in a hidden part of it and has no box yet.
  await expect(field).toBeVisible();
  await expect(add).toBeVisible();
  const fieldBox = (await field.boundingBox())!;
  const addBox = (await add.boundingBox())!;
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  expect(Math.abs(middle(addBox) - middle(fieldBox))).toBeLessThan(2);
  expect(addBox.x).toBeGreaterThan(fieldBox.x + fieldBox.width);
  const filter = page.getByRole("button", { name: "Filter", exact: true });
  if (await filter.isVisible()) expect(addBox.x).toBeGreaterThan((await filter.boundingBox())!.x);
  expect(addBox.height).toBeGreaterThanOrEqual(44);
  // The words measured as drawn. WebKit's clear button would take about 15px more, which the
  // canvas does not see: the field keeps it out while it is empty (globals.css).
  const room = await field.evaluate((input: HTMLInputElement) => {
    const style = getComputedStyle(input);
    const context = document.createElement("canvas").getContext("2d")!;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const inner =
      input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return inner - context.measureText(input.placeholder).width;
  });
  expect(room).toBeGreaterThanOrEqual(0);
}
