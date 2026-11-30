import { expect, test, type Page } from "@playwright/test";
import { onPhone, planMeal, resetLibrary, signIn } from "./fixtures";

// A phone reads the week first; the week is mostly planned on the iPad, but a phone plans
// too, when the iPad is out of reach: a meal's pen opens the iPad's sheet, an open meal's "+"
// the chooser (30 November 2026; the phone's screen picked from drafts on 29 November 2026).
// "Heute" only reads.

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

/** A meal in the week's list, by its name ("Montag Mittag"), on the day it stands on. */
const listed = (page: Page, date: string, name: string) =>
  page.locator(`#tag-${date}`).getByRole("region", { name, exact: true });

/** Opens the pen of a meal in the week's list: its sheet. */
async function pen(page: Page, date: string, name: string) {
  await listed(page, date, name)
    .getByRole("button", { name: `${name} bearbeiten` })
    .click();
  const sheet = page.getByRole("dialog", { name, exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("a phone shows today first and the week as a list, each meal with its pen @webkit", async ({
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

  // "Heute" only reads: no "Ändern" on it (30 November 2026). In the week a planned meal has
  // its pen, an open one its "+"; there is nothing to save.
  await expect(card.getByRole("button", { name: /ändern$/ })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /bearbeiten$/ })).toHaveCount(0);
  const lunch = `${now.weekday} Mittag`;
  await expect(
    listed(page, now.date, lunch).getByRole("button", { name: `${lunch} bearbeiten` }),
  ).toBeVisible();
  await expect(
    listed(page, now.date, `${now.weekday} Abend`).getByRole("link", {
      name: `${now.weekday} Abend planen`,
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan speichern" })).toHaveCount(0);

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
  await expect(more.getByText("Geplant wird am iPad oder Laptop.")).toHaveCount(0);
  await more.getByRole("button", { name: "Fertig" }).click();
  await expect(more).toHaveCount(0);

  // The weeks around it are a tap away.
  await expect(page.getByRole("link", { name: "Nächste Woche" })).toBeVisible();
});

test("a meal's pen on a phone holds what the iPad's does, and the recipe leads back to it @webkit", async ({
  page,
}) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await pen(page, now.date, lunch);
  await expect(sheet.getByRole("button", { name: "Mehr von Pilzrisotto" })).toBeVisible();
  for (const row of ["Rezept ansehen", "Pilzrisotto kochen", "Anderes Gericht", "Etwas dazu"]) {
    await expect(sheet.getByRole("link", { name: row })).toBeVisible();
  }
  for (const row of ["Mehr kochen für Reste", "Auf einen anderen Tag", "Entfernen"]) {
    await expect(sheet.getByRole("button", { name: row })).toBeVisible();
  }

  // The persons step in the sheet, which stays open.
  await sheet.getByRole("button", { name: "Mehr von Pilzrisotto" }).click();
  await expect(sheet.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(sheet).toContainText("5");
  await expect(sheet).toBeVisible();

  // To the recipe and back: the week again, with the same sheet open, not Rezepte.
  await sheet.getByRole("link", { name: "Rezept ansehen" }).click();
  await expect(page).toHaveURL(/\/rezepte\//);
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page).toHaveURL(/\/woche/);
  await expect(page.getByRole("dialog", { name: lunch, exact: true })).toBeVisible();
});

test("a phone removes a meal, and Widerrufen brings it back @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  // The card stays while lunch is removed: something else is planned for today.
  await planMeal("Tomatensalat", now.date, "dinner");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await pen(page, now.date, lunch);
  await sheet.getByRole("button", { name: "Entfernen" }).click();
  await expect(listed(page, now.date, lunch)).not.toContainText("Pilzrisotto");
  const bar = page.getByRole("status").filter({ hasText: "geleert" });
  await expect(bar).toContainText(`${now.short} Mittag geleert`);
  await bar.getByRole("button", { name: "Widerrufen" }).click();
  await expect(listed(page, now.date, lunch)).toContainText("Pilzrisotto");
});

test("a phone moves a meal to another place of the week @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);

  const sheet = await pen(page, now.date, lunch);
  await sheet.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  await sheet.getByText(`${now.short} Abend: frei`).click();
  await expect(sheet).toContainText("Frei.");
  await sheet.getByRole("button", { name: "Verschieben" }).click();

  await expect(listed(page, now.date, `${now.weekday} Abend`)).toContainText("Pilzrisotto");
  await expect(listed(page, now.date, lunch)).not.toContainText("Pilzrisotto");
});

test("a phone plans an open meal from its plus @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  const now = today();
  const dinner = `${now.weekday} Abend`;
  await page.goto(`/woche?w=${now.monday}`);
  await listed(page, now.date, dinner)
    .getByRole("link", { name: `${dinner} planen` })
    .click();
  await page.getByPlaceholder("Titel oder Zutat").fill("Tomatensalat");
  await page
    .getByRole("region", { name: "Treffer beim Tippen" })
    .getByRole("button", { name: "Tomatensalat einplanen" })
    .click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(listed(page, now.date, dinner)).toContainText("Tomatensalat");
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
