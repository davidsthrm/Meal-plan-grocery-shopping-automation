import { expect, test } from "@playwright/test";
import { planMeal, resetHousehold, resetLibrary, signIn } from "./fixtures";
import { onePane, openPen } from "./helpers";

// A step back closes what lies over the page, and leaves the page only with nothing open
// (`src/lib/back-closes.ts`). `goBack` is the browser's button and the swipe from the edge.

const WEEK = "2027-03-01";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
  await onePane(page);
});

test("a step back closes the view for the shop, the next one leaves the note @webkit", async ({
  page,
}) => {
  await page.goto(`/einkauf?w=${WEEK}&zettel=2027-03-06.drugstore`);
  await page.getByLabel("Was").fill("Zahnpasta");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Zahnpasta: gekauft" })).toBeVisible();
  await page.getByRole("link", { name: "← Alle Zettel" }).click();
  await page
    .getByRole("list", { name: /Zettel$/ })
    .getByRole("link", { name: /^dm, / })
    .click();
  const note = page.getByRole("region", { name: /^dm, / });
  await expect(note).toContainText("1 offen");

  const view = page.getByRole("dialog", { name: /^Einkaufen: / });
  await note.getByRole("link", { name: "Jetzt einkaufen" }).click();
  await view.locator("button.store-row").click();
  await page.goBack();
  // The note is still there, with what was ticked in the view: nothing was loaded anew.
  await expect(view).toBeHidden();
  await expect(page).toHaveURL(/zettel=2027-03-06\.drugstore/);
  await expect(note).toContainText("1 gekauft");

  // Closed by its own button, the view is not in the way of the step that leaves the note.
  await note.getByRole("link", { name: "Jetzt einkaufen" }).click();
  await view.getByRole("button", { name: "Fertig" }).first().click();
  await expect(view).toBeHidden();
  await page.goBack();
  await expect(page).not.toHaveURL(/zettel=/);
  const tile = page.getByRole("list", { name: /Zettel$/ }).getByRole("link", { name: /^dm, / });
  await expect(tile).toBeVisible();

  // A tick has the note read again, which writes the view's entry anew: it is still the
  // view's. From the notes, one step back is the note and the next one leaves it.
  await tile.click();
  await note.getByRole("link", { name: "Jetzt einkaufen" }).click();
  await view.locator("button.store-row").click();
  await expect(view.locator("button.store-row")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(1500);
  await view.getByRole("button", { name: "Fertig" }).first().click();
  await expect(view).toBeHidden();
  await page.getByRole("link", { name: "← Alle Zettel" }).click();
  await expect(page).not.toHaveURL(/zettel=/);
  await page.goBack();
  await expect(page).toHaveURL(/zettel=2027-03-06\.drugstore/);
  await expect(note).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/zettel=/);
  await expect(tile).toBeVisible();
});

test("a step back puts the Merkzettel away and stays on the page @webkit", async ({ page }) => {
  await page.goto("/rezepte");
  const note = page.getByRole("dialog", { name: "Merkzettel" });
  // Tapped before the page's scripts have loaded, the sign is a plain link to the note's own
  // page: wait until React has taken it over.
  await expect
    .poll(() =>
      page
        .getByRole("link", { name: /^Merkzettel/ })
        .evaluate((link) => Object.keys(link).some((key) => key.startsWith("__reactProps"))),
    )
    .toBe(true);
  await page.getByRole("link", { name: /^Merkzettel/ }).click();
  await expect(note).toBeVisible();
  await page.goBack();
  await expect(note).toBeHidden();
  await expect(page).toHaveURL(/\/rezepte$/);
  // Pulled down again and put away by its button, the page before is one step back.
  await page.getByRole("link", { name: /^Merkzettel/ }).click();
  await note.getByRole("button", { name: "Zurückstecken" }).click();
  await expect(note).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/woche$/);
});

test("a step back closes a meal's sheet, and what was changed in it stays @webkit", async ({
  page,
}) => {
  await planMeal("Kartoffelsuppe", WEEK, "dinner");
  await page.goto(`/woche?w=${WEEK}`);
  const pen = await openPen(page, "Montag Abend");
  await page.goBack();
  await expect(pen).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/woche\\?w=${WEEK}`));
  await expect(page.getByRole("region", { name: "Montag Abend", exact: true })).toContainText(
    "Kartoffelsuppe",
  );
});

test("a step back closes the cooking view, and the way back to the list is kept @webkit", async ({
  page,
}) => {
  await page.goto("/rezepte?q=Kartoffelsuppe");
  await page
    .getByRole("link", { name: /Kartoffelsuppe/ })
    .first()
    .click();
  await page.getByRole("link", { name: "Kochen" }).click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  await expect(cooking).toBeVisible();
  const recipe = page.url();
  await page.goBack();
  await expect(cooking).toBeHidden();
  expect(page.url()).toBe(recipe);

  // Opened once more and closed by its button: the list is still one tap back, as it was
  // left, though the view has an entry of its own in the history.
  await page.getByRole("link", { name: "Kochen" }).click();
  await cooking.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(cooking).toBeHidden();
  await page.getByRole("link", { name: "← Entdecken" }).click();
  await expect(page).toHaveURL(/\/rezepte\?q=Kartoffelsuppe$/);
});
