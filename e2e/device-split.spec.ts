import { expect, test } from "@playwright/test";
import { onPhone, resetLibrary, signIn } from "./fixtures";
import { TABLET_COOKIE } from "../src/lib/tablet";

// Decided on 25 November 2026: the phone is for the week at a glance, shopping and a little
// browsing; planning and looking after the recipes happen on the iPad and the laptop. What
// is not a phone's is not loaded there: its page says in one line where it is.

test.beforeEach(async ({ page }) => {
  await resetLibrary();
  await signIn(page);
});

test("a phone adds one recipe and is told where the rest is @webkit", async ({ page }) => {
  test.skip(!onPhone(page), "a phone's screen");
  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Rezept hinzufügen", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Foto aufnehmen")).toBeAttached();
  await expect(page.getByRole("link", { name: /^Text einfügen/ })).toBeVisible();
  await expect(
    page.getByText("Prüfen, viele Seiten einlesen und Rezepte verwalten: am iPad oder Laptop."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Viele Seiten auf einmal" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Alle Rezepte/ })).toHaveCount(0);

  // The pages themselves: their name and the line, nothing of them.
  for (const [path, name] of [
    ["/import/rezepte", "Alle Rezepte"],
    ["/rezepte/stichworte", "Stichworte"],
    ["/import/pruefen", "Prüfen"],
    ["/import/vorschlaege", "Neue Zutaten"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText("Das geht am iPad oder Laptop.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Kartoffelsuppe" })).toHaveCount(0);
  }
  await page.getByRole("link", { name: "← Rezepte" }).click();
  await expect(page).toHaveURL(/\/rezepte$/);
  // The phone never said it was anything else.
  const cookies = await page.context().cookies();
  expect(cookies.some((cookie) => cookie.name === TABLET_COOKIE)).toBe(false);
});

test("an iPad and a laptop look after the recipes, from the first visit on @webkit", async ({
  page,
}) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Viele Seiten auf einmal" })).toBeVisible();
  await page.getByRole("link", { name: /Alle Rezepte/ }).click();
  await expect(page.getByRole("link", { name: "Kartoffelsuppe", exact: true })).toBeVisible();

  // A device that opens the app for the first time has not said yet what it is: the page
  // comes as a phone's, the device says so, and the page is read once more by itself.
  await page.context().clearCookies({ name: TABLET_COOKIE });
  await page.goto("/import/rezepte");
  await expect(page.getByRole("link", { name: "Kartoffelsuppe", exact: true })).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === TABLET_COOKIE)?.value).toBe("1");
});
