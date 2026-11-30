import { expect, test, type Page } from "@playwright/test";
import { onPhone, planMeal, resetLibrary, signIn } from "./fixtures";

// A phone reads the week and changes today's meals; the week is planned on the iPad and the
// laptop (decided on 25 November 2026, the phone's screen picked from drafts on 29 November
// 2026). Its meals are planned here through the database, as a phone does not plan.

test.beforeEach(async ({ page }) => {
  await resetLibrary();
  await signIn(page);
});

/** Today where the household lives, as the app sees it. */
function today(): { date: string; weekday: string; short: string; monday: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(
    day,
  );
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000);
  return { date, weekday, short: weekday.slice(0, 2), monday: monday.toISOString().slice(0, 10) };
}

/** Today's meal in the card of today, by its name ("Montag Mittag"). */
const todays = (page: Page, name: string) =>
  page.getByRole("region", { name: "Heute" }).getByRole("region", { name, exact: true });

/** Opens "Ändern" of a meal of today: its sheet. */
async function change(page: Page, name: string) {
  await todays(page, name)
    .getByRole("button", { name: `${name} ändern` })
    .click();
  const sheet = page.getByRole("dialog", { name, exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("a phone shows today first and the week as a list, without planning @webkit", async ({
  page,
}) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);

  // Today on top, above the week's head.
  const card = page.getByRole("region", { name: "Heute" });
  const head = page.getByRole("heading", { level: 1 });
  await expect(card.getByRole("link", { name: "Pilzrisotto" })).toBeVisible();
  expect((await card.boundingBox())!.y).toBeLessThan((await head.boundingBox())!.y);

  // The week: today's dish a link to its recipe, the dinner open.
  const day = page.locator(`#tag-${now.date}`);
  await expect(day.getByRole("link", { name: "Pilzrisotto" })).toBeVisible();
  await expect(day.getByText("offen", { exact: true })).toBeVisible();

  // Nothing to plan with.
  await expect(page.getByRole("button", { name: "Plan bearbeiten" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plan speichern" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /bearbeiten$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /bearbeiten$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /planen$/ })).toHaveCount(0);

  // "Mehr": the week's count, where to go from here, and where the planning is.
  await page.getByRole("button", { name: "Mehr", exact: true }).click();
  const more = page.getByRole("dialog", { name: "Mehr zur Woche" });
  await expect(more).toBeVisible();
  await expect(more.getByRole("list", { name: "Ausgewogenheit der Woche" })).toBeVisible();
  for (const row of ["Ziele der Woche", "Statistik", "Alle Wochen", "Drucken"]) {
    await expect(more.getByRole("link", { name: row })).toBeVisible();
  }
  await expect(more.getByRole("link", { name: "Drucken" })).toHaveAttribute(
    "href",
    `/woche/pdf?w=${now.monday}`,
  );
  await expect(more.getByText("Geplant wird am iPad oder Laptop.")).toBeVisible();
  await more.getByRole("button", { name: "Fertig" }).click();
  await expect(more).toHaveCount(0);

  // The weeks around it are a tap away.
  await expect(page.getByRole("link", { name: "Nächste Woche" })).toBeVisible();
});

test("a phone changes today's meal into one without a recipe @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await change(page, lunch);
  // What it is instead, another day, or nothing: no other dish, no persons.
  for (const row of ["Vesper", "Reste", "Auswärts", "Oma Heidrun", "Keiner daheim", "Entfernen"]) {
    await expect(sheet.getByRole("button", { name: row, exact: true })).toBeVisible();
  }
  await expect(sheet.getByRole("button", { name: "Auf einen anderen Tag" })).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Anderes Gericht" })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Mehr von Pilzrisotto" })).toHaveCount(0);

  await sheet.getByRole("button", { name: "Reste", exact: true }).click();
  await expect(todays(page, lunch)).toContainText("Reste");
  await expect(todays(page, lunch)).not.toContainText("Pilzrisotto");
  await expect(page.locator(`#tag-${now.date}`)).toContainText("Reste");
});

test("a phone removes today's meal, and Widerrufen brings it back @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  // The card stays while lunch is removed: something else is planned for today.
  await planMeal("Tomatensalat", now.date, "dinner");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await change(page, lunch);
  await sheet.getByRole("button", { name: "Entfernen" }).click();
  await expect(todays(page, lunch)).not.toContainText("Pilzrisotto");
  const bar = page.getByRole("status").filter({ hasText: "geleert" });
  await expect(bar).toContainText(`${now.short} Mittag geleert`);
  await bar.getByRole("button", { name: "Widerrufen" }).click();
  await expect(todays(page, lunch)).toContainText("Pilzrisotto");
});

test("a phone moves today's meal to another place of the week @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await change(page, lunch);
  await sheet.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  await sheet.getByText(`${now.short} Abend: frei`).click();
  await expect(sheet).toContainText("Frei.");
  await sheet.getByRole("button", { name: "Verschieben" }).click();

  await expect(todays(page, `${now.weekday} Abend`)).toContainText("Pilzrisotto");
  await expect(todays(page, lunch)).not.toContainText("Pilzrisotto");
});

test("a phone is told that choosing a meal is the iPad's and the laptop's @webkit", async ({
  page,
}) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  for (const path of [
    `/woche/auswahl?w=${now.monday}&d=${now.date}&m=lunch&modus=replace`,
    `/woche/lebensmittel?w=${now.monday}&d=${now.date}&m=lunch`,
  ]) {
    await page.goto(path);
    await expect(page.getByText("Das geht am iPad oder Laptop.")).toBeVisible();
    await expect(page.getByPlaceholder("Titel oder Zutat")).toHaveCount(0);
  }
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page).toHaveURL(new RegExp(`/woche\\?w=${now.monday}$`));
});

test("an iPad and a laptop still plan the week @webkit", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  const now = today();
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);
  await page.getByRole("button", { name: "Plan speichern" }).click();
  await expect(page.getByRole("button", { name: "Plan bearbeiten" })).toBeVisible();
  // The phone's "Mehr" is not there; on the board (from 64rem) one "Mehr" holds "Alle Wochen"
  // and "Drucken" (30 November 2026).
  await expect(page.getByRole("button", { name: "Mehr", exact: true })).toHaveCount(
    page.viewportSize()!.width >= 1024 ? 1 : 0,
  );
});
