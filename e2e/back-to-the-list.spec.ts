import { expect, test, type Page } from "@playwright/test";
import { onPhone, resetLibrary, signIn } from "./fixtures";
import { openPen } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetLibrary();
  await signIn(page);
});

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const RECIPE_PAGE = /\/rezepte\/[0-9a-f-]{36}/;

test("the way back from a recipe leads to the list as it was left", async ({ page }) => {
  await page.goto("/rezepte?kategorie=hauptgericht");
  const results = page.getByRole("region", { name: "Ergebnisse" });
  const card = results.locator("a[href^='/rezepte/']").nth(9);
  await card.scrollIntoViewIfNeeded();
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(400);
  await card.click();
  await expect(page).toHaveURL(RECIPE_PAGE);

  // "← Entdecken" steps back: the filter is kept, and so is the place on the page.
  await page.getByRole("link", { name: "← Entdecken" }).click();
  await expect(page).toHaveURL(/\/rezepte\?kategorie=hauptgericht$/);
  await expect(page.getByRole("status")).toHaveText("15 Rezepte passen dazu");
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before - 60);
  expect(Math.abs((await scrollY(page)) - before)).toBeLessThan(60);
});

test("the way back leads to the list as it was left for the second recipe too", async ({
  page,
}) => {
  await page.goto("/rezepte?kategorie=hauptgericht");
  const results = page.getByRole("region", { name: "Ergebnisse" });
  for (const nth of [3, 9]) {
    const card = results.locator("a[href^='/rezepte/']").nth(nth);
    await card.scrollIntoViewIfNeeded();
    const before = await scrollY(page);
    await card.click();
    await expect(page).toHaveURL(RECIPE_PAGE);
    await page.getByRole("link", { name: "← Entdecken" }).click();
    // A list opened afresh has lost its filter.
    await expect(page).toHaveURL(/\/rezepte\?kategorie=hauptgericht$/);
    await expect.poll(() => scrollY(page)).toBeGreaterThan(before - 60);
  }
});

test("back from a recipe, the week plan stands at the meal it was left at", async ({ page }) => {
  // The week is completed on the iPad or the laptop.
  test.skip(onPhone(page), "an iPad or a laptop");
  // The long list of an iPad upright: from 64rem the week is a board that fits the screen,
  // and nothing is scrolled to come back to.
  const size = page.viewportSize()!;
  if (size.width >= 1024) await page.setViewportSize({ width: 1000, height: size.height });
  // A week far enough ahead that every meal of it is still to come.
  const week = "2027-03-08";
  await page.goto(`/woche?w=${week}`);
  await page.getByRole("button", { name: "Plan vervollständigen" }).click();
  // Fourteen meals are written at once.
  const sunday = page.getByRole("region", { name: "Sonntag Abend", exact: true });
  await expect(sunday.getByRole("button", { name: "Sonntag Abend bearbeiten" })).toBeVisible({
    timeout: 15_000,
  });
  await sunday.scrollIntoViewIfNeeded();
  // The recipe is a row of the meal's pane, which stays open for the way back.
  const pane = await openPen(page, "Sonntag Abend");
  const link = pane.getByRole("link", { name: "Rezept ansehen" });
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(400);
  const href = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(RECIPE_PAGE);

  // "← Wochenplan" steps back, to the place on the plan.
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page).toHaveURL(new RegExp(`/woche\\?w=${week}$`));
  await expect(page.getByRole("dialog", { name: "Sonntag Abend" })).toBeVisible();
  await expect.poll(() => scrollY(page)).toBeGreaterThan(before - 60);
  expect(Math.abs((await scrollY(page)) - before)).toBeLessThan(60);

  // Where it cannot step back, opened from elsewhere, it lands on the recipe's day.
  await page.goto(href!);
  await page.evaluate(() => sessionStorage.clear());
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page).toHaveURL(new RegExp(`/woche\\?w=${week}#tag-2027-03-14$`));
  await expect(page.locator("#tag-2027-03-14")).toBeInViewport();
});

test("back from a recipe the chooser suggests, the chooser again", async ({ page }) => {
  // A suggestion looked at led to "Entdecken" (6 December 2026). On a phone the chooser is a
  // page of its own; on an iPad and a laptop the meal's pane, open again on the way back.
  const phone = onPhone(page);
  const chooser = phone
    ? "/woche/auswahl?w=2027-03-08&d=2027-03-09&m=lunch&modus=replace"
    : "/woche?w=2027-03-08&waehlen=2027-03-09.lunch";
  const back = phone ? "← Mittagessen planen" : "← Wochenplan";
  const where = phone
    ? page.locator("main")
    : page.getByRole("dialog", { name: "Dienstag Mittag" });
  await page.goto(chooser);
  const suggestions = where.getByRole("region", { name: "Vorschläge" });
  await suggestions.locator("a[href^='/rezepte/']").first().click();
  await expect(page).toHaveURL(RECIPE_PAGE);
  await page.getByRole("link", { name: back }).click();
  await expect(page).toHaveURL(chooser);
  await expect(suggestions).toBeVisible();

  // A list narrowed by a filter keeps it on the way back.
  await page.goto(`${chooser}&kategorie=hauptgericht`);
  await where.locator("li a[href^='/rezepte/']").first().click();
  await expect(page).toHaveURL(RECIPE_PAGE);
  await page.getByRole("link", { name: back }).click();
  await expect(page).toHaveURL(/kategorie=hauptgericht/);
  await expect(where.getByRole("region", { name: "Ergebnisse" })).toBeVisible();
});

test("a shelf is scrolled sideways as it was after going back", async ({ page }) => {
  // The made-up cookbook's shelves fit a wide screen whole: narrow enough to scroll them.
  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto("/rezepte");
  // The made-up cookbook was just written: let the live refresh it causes pass first.
  await page.waitForTimeout(4000);
  // Quick recipes are rows three to a column, which scroll sideways like any shelf.
  const shelf = page.getByRole("region", { name: /^Schnell/ }).locator(".shelf-list");
  const sideways = () => shelf.evaluate((element) => Math.round(element.scrollLeft));
  await shelf.evaluate((element) => element.scrollBy({ left: 400 }));
  // The shelf snaps to a card; that is where it was left.
  await page.waitForTimeout(500);
  const left = await sideways();
  // The rows of the made-up cookbook's quick recipes reach a little past the screen.
  expect(left).toBeGreaterThan(50);
  // Tapped where it is: Playwright's own click would scroll the card into view first.
  await shelf
    .locator("a[href^='/rezepte/']")
    .nth(2)
    .evaluate((link: HTMLElement) => link.click());
  await expect(page).toHaveURL(RECIPE_PAGE);

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeVisible();
  await expect.poll(sideways).toBe(left);
});

test("a recipe opened directly leads to the library afresh", async ({ page }) => {
  await page.goto("/rezepte?q=lasagne");
  const href = await page
    .getByRole("region", { name: "Ergebnisse" })
    .locator("a[href^='/rezepte/']")
    .first()
    .getAttribute("href");
  await page.goto(href!);
  await page.getByRole("link", { name: "← Entdecken" }).click();
  await expect(page).toHaveURL(/\/rezepte$/);
});
