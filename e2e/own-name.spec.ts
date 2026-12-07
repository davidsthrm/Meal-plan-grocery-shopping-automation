import { expect, test } from "@playwright/test";
import { nameRecipeLine, planMeal, resetHousehold, resetLibrary, signIn } from "./fixtures";
import { onePane, sheet, tile } from "./helpers";

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-03-01";
const MONDAY = "Supermarkt, Montag, 1. März";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
  await onePane(page);
});

test("a recipe line keeps its own word on the recipe and on the note @webkit", async ({ page }) => {
  // Two names of one product were combined: the soup's line keeps the word its recipe prints.
  const soup = await nameRecipeLine("Kartoffelsuppe", "Sahne", "Schlagsahne");
  await page.goto(`/rezepte/${soup}`);
  await expect(page.getByText("Schlagsahne").first()).toBeVisible();

  await planMeal("Kartoffelsuppe", WEEK, "dinner");
  await page.goto(`/einkauf?w=${WEEK}`);
  await tile(page, MONDAY).click();
  await expect(sheet(page, MONDAY)).toContainText("Schlagsahne");
});
