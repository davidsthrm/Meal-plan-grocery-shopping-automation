import { expect, test } from "@playwright/test";
import { resetHousehold, resetLibrary, signIn } from "./fixtures";
import { plan } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
});

/** Today where the household lives, with its weekday, its week's Monday and the hour. */
function today(): { weekday: string; monday: string; hour: number } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(
    day,
  );
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Berlin",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return { weekday, monday: monday.toISOString().slice(0, 10), hour };
}

test("the meal that comes next today is cooked from the card of today", async ({ page }) => {
  const now = today();
  // From nine in the evening the day's meals are over, and the card offers nothing to cook.
  test.skip(now.hour >= 21, "today's meals are over");
  await page.goto(`/woche?w=${now.monday}`);
  await plan(page, `${now.weekday} Mittag`, "Kartoffelsuppe");
  await plan(page, `${now.weekday} Abend`, "Kartoffelsuppe");

  // One "Kochen", for lunch until two and for dinner after.
  const card = page.getByRole("region", { name: "Heute" });
  const cook = card.getByRole("link", { name: "Kartoffelsuppe kochen" });
  await expect(cook).toHaveCount(1);
  await expect(cook).toHaveText("Kochen");

  // It opens the cooking view on the recipe's page, for the persons the meal is planned for.
  await cook.click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  await expect(cooking).toBeVisible();
  await expect(cooking).toContainText("4 Personen");
  await expect(page).toHaveURL(/portionen=4/);
  await cooking.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(page.getByRole("link", { name: "← Wochenplan" })).toBeVisible();
});

test("a meal without steps offers nothing to cook on the card of today", async ({ page }) => {
  const now = today();
  await page.goto(`/woche?w=${now.monday}`);
  await plan(page, `${now.weekday} Mittag`, "Kürbisgnocchi");
  await plan(page, `${now.weekday} Abend`, "Kürbisgnocchi");
  const card = page.getByRole("region", { name: "Heute" });
  await expect(card).toContainText("Kürbisgnocchi");
  await expect(card.getByRole("link", { name: /kochen$/ })).toHaveCount(0);
});
