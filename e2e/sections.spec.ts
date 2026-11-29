import { expect, test } from "@playwright/test";
import { resetLibrary, signIn } from "./fixtures";
import { expectSearchRowWithAdd } from "./helpers";

// On a phone the four sections are a strip at the foot of the screen, where the thumb is,
// that stays there while the page scrolls (29 November 2026; from 24 November a row at the
// top, under the logo, was a reach for the thumb).
test("every section is one tap away far down a long page on a phone @webkit", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile || page.viewportSize()!.width >= 640, "a phone's screen");
  // A long page: Entdecken with the test cookbooks' recipes.
  await resetLibrary();
  await signIn(page);
  await page.goto("/rezepte");
  // Entdecken streams in: before its recipes are there, there is nowhere to scroll to (in
  // WebKit the page was scrolled too early, 29 November 2026).
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight / innerHeight))
    .toBeGreaterThan(3);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const { y, height } = await page.evaluate(() => ({ y: scrollY, height: innerHeight }));
  expect(y).toBeGreaterThan(height * 2);

  // The header stands at the top of the screen, one line, and the sections at its foot.
  const header = (await page.locator(".app-header").boundingBox())!;
  expect(header.y).toBeLessThanOrEqual(0);
  expect(header.height).toBeLessThan(80);
  const sections = page.getByRole("navigation", { name: "Hauptbereiche" }).getByRole("link");
  await expect(sections).toHaveCount(4);
  for (const link of await sections.all()) {
    const box = (await link.boundingBox())!;
    expect(box.y).toBeGreaterThan(height - 80);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.height).toBeGreaterThanOrEqual(44);
    // Where a finger lands on it, nothing of the page lies over it.
    const middle = [box.x + box.width / 2, box.y + box.height / 2];
    expect(
      await link.evaluate(
        (element, [x, y]) => element.contains(document.elementFromPoint(x, y)),
        middle,
      ),
    ).toBe(true);
  }

  // A tap where the word stands, without scrolling back up.
  const einkauf = (await sections.filter({ hasText: "Einkauf" }).boundingBox())!;
  await page.mouse.click(einkauf.x + einkauf.width / 2, einkauf.y + einkauf.height / 2);
  await expect(page).toHaveURL(/\/einkauf/);
});

// On an iPad and a laptop the sections stay in the header's line, beside the logo.
test("on a wider screen the sections stand in the header", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 640, "a wider screen");
  await signIn(page);
  await page.goto("/woche");
  const header = (await page.locator(".app-header").boundingBox())!;
  const strip = (await page.getByRole("navigation", { name: "Hauptbereiche" }).boundingBox())!;
  expect(strip.y).toBeGreaterThanOrEqual(header.y);
  expect(strip.y + strip.height).toBeLessThanOrEqual(header.y + header.height);
});

// Import is a task done now and then, not a place gone to every week: it is "+ Rezept" on
// Rezepte, and its pages belong to Rezepte (25 November 2026).
test("+ Rezept on both views of Rezepte leads to the import, which belongs to Rezepte", async ({
  page,
}) => {
  await signIn(page);
  const sections = page.getByRole("navigation", { name: "Hauptbereiche" });
  await expect(sections.getByRole("link")).toHaveText(["Woche", "Einkauf", "Rezepte", "Favoriten"]);

  for (const view of ["/rezepte", "/rezepte/regal"]) {
    await page.goto(view);
    await page.getByRole("link", { name: "Rezept hinzufügen", exact: true }).click();
    await expect(page).toHaveURL(/\/import$/);
    await expect(page.getByRole("heading", { name: "Rezept hinzufügen", level: 1 })).toBeVisible();
    // Rezepte is the current section there, with its colour at the top.
    await expect(sections.getByRole("link", { name: "Rezepte" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect
      .poll(() =>
        page.evaluate(() =>
          getComputedStyle(document.querySelector(".app-shell")!).getPropertyValue(
            "--section-tint",
          ),
        ),
      )
      .toBe("rgb(255, 223, 199)");
  }
  // And back.
  await page.getByRole("link", { name: "← Rezepte" }).click();
  await expect(page).toHaveURL(/\/rezepte$/);

  // Deeper in, too.
  await page.goto("/import/vorschlaege");
  await expect(sections.getByRole("link", { name: "Rezepte" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("+ Rezept stands at the end of the search row, clear of the field's words @webkit", async ({
  page,
}) => {
  await resetLibrary();
  await signIn(page);
  await page.goto("/rezepte");
  await expectSearchRowWithAdd(page);
});
