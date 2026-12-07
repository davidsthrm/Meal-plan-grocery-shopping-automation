import { expect, test, type Page } from "@playwright/test";
import { onPhone, planMeal, resetHousehold, resetLibrary, signIn } from "./fixtures";
import {
  backToWeek,
  choose,
  meal,
  onePane,
  openPen,
  openRecipe,
  plan,
  weekMore,
  writeDown,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
});

/**
 * Ticks or unticks a weekday chip the way a finger does, on its visible label. The box itself
 * is hidden for screen readers only; clicked by force at its spot, the click could land on
 * whatever lies over it, as the strip of the sections did at a phone's foot until 24
 * November 2026.
 */
async function setDay(page: Page, name: string, on: boolean) {
  const box = page.getByLabel(name);
  if ((await box.isChecked()) !== on) {
    await page.locator("label", { has: box }).click();
  }
  await expect(box).toBeChecked({ checked: on });
}

/** Today where the household lives, as the app sees it. */
function today(): { date: string; weekday: string; monday: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(
    day,
  );
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000);
  return { date, weekday, monday: monday.toISOString().slice(0, 10) };
}

test("a saved plan is read, with what there is today on top and a pen for a change", async ({
  page,
}) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  const now = today();
  const lunch = `${now.weekday} Mittag`;
  await page.goto(`/woche?w=${now.monday}`);
  await plan(page, lunch, "Pilzrisotto");

  // What there is to eat today stands on top of the running week. The test user has a name,
  // so the greeting above says the day and the card does not repeat it.
  await expect(page.getByRole("region", { name: "Heute" })).toContainText("Pilzrisotto");
  // On the board (from 64rem) today's column says the day instead, so the week fits.
  if (page.viewportSize()!.width >= 1024) {
    await expect(page.getByRole("heading", { name: `${now.weekday} Heute` })).toBeVisible();
  } else {
    await expect(page.getByText(new RegExp(`^${now.weekday}, \\d`)).first()).toBeVisible();
  }

  // Done planning. The controls go, the meals stay.
  await page.getByRole("button", { name: "Plan speichern" }).click();
  await expect(page.getByRole("button", { name: "Plan bearbeiten" })).toBeVisible();
  await expect(meal(page, lunch)).toContainText("Pilzrisotto");
  await expect(page.getByRole("link", { name: `${lunch} ändern` })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `${lunch} leeren` })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Was könnten wir kochen/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plan vervollständigen" })).toHaveCount(0);

  // The meal's pen opens it, and only it.
  const pen = await openPen(page, lunch);
  await expect(pen.getByRole("button", { name: "Entfernen" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await pen.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Taking the pen to the whole plan opens it for planning again: each meal one line with
  // its pen.
  await page.getByRole("button", { name: "Plan bearbeiten" }).click();
  await expect(
    meal(page, lunch).getByRole("button", { name: `${lunch} bearbeiten` }),
  ).toBeVisible();
});

/** The Monday `weeks` weeks after `monday`. */
function weeksOn(monday: string, weeks: number): string {
  return new Date(Date.parse(`${monday}T00:00:00Z`) + weeks * 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

test("today's dishes on a small phone break between words, not into a letter or two", async ({
  page,
}) => {
  // Today's dishes stand on a phone's week; the meals are planned on the iPad.
  test.skip(!onPhone(page), "a phone's screen");
  await page.setViewportSize({ width: 375, height: 667 });
  const now = today();
  await planMeal("Kartoffelsuppe", now.date, "lunch");
  await planMeal("Schweinemedaillons", now.date, "dinner");
  await page.goto(`/woche?w=${now.monday}`);
  const card = page.getByRole("region", { name: "Heute" });
  await expect(card).toContainText("Schweinemedaillons");

  // The lines each dish's name takes, as laid out: "Kartoffelsupp|e" left an "e" alone.
  const lines = await card
    .getByRole("link", { name: /^(Kartoffelsuppe|Schweinemedaillons)$/ })
    .evaluateAll((links) =>
      links.map((link) => {
        const text = link.firstChild as Text;
        const parts: string[] = [];
        let top: number | null = null;
        for (let at = 0; at < text.length; at++) {
          const range = document.createRange();
          range.setStart(text, at);
          range.setEnd(text, at + 1);
          const rect = range.getBoundingClientRect();
          if (top === null || Math.abs(rect.top - top) > 4) parts.push("");
          top = rect.top;
          parts[parts.length - 1] += text.data[at];
        }
        return parts;
      }),
    );
  expect(lines).toHaveLength(2);
  for (const parts of lines) {
    for (const part of parts) expect(part.trim().length, parts.join("|")).toBeGreaterThan(2);
  }
});

test("today's dishes stand on the week the plan opens on, not on the week after", async ({
  page,
}) => {
  const now = today();
  await planMeal("Pilzrisotto", now.date, "lunch");
  await page.goto(`/woche?w=${now.monday}`);
  await expect(page.getByRole("region", { name: "Heute" })).toContainText("Pilzrisotto");

  // From Saturday on the plan opens on the week ahead, which says what there is today too.
  const weekend = ["Samstag", "Sonntag"].includes(now.weekday);
  const opening = weekend ? weeksOn(now.monday, 1) : now.monday;
  await page.goto(`/woche?w=${weeksOn(opening, 1)}`);
  await expect(page.locator(`#tag-${weeksOn(opening, 1)}`)).toBeVisible();
  await expect(page.getByRole("region", { name: "Heute" })).toHaveCount(0);
});

test("a recipe opened from the plan leads back to the plan", async ({ page }) => {
  await planMeal("Pilzrisotto", "2027-03-01", "lunch");
  await page.goto("/woche?w=2027-03-01");
  await openRecipe(page, "Montag Mittag", "Pilzrisotto");
  await expect(page.getByRole("heading", { name: "Pilzrisotto" })).toBeVisible();
  // Not the library: the week it was opened from.
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page.getByRole("heading", { name: "1.–7. März" })).toBeVisible();
});

test("a week is rubbed out as a whole, after asking", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await page.goto("/woche?w=2027-03-01");
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await plan(page, "Mittwoch Abend", "Tomatensalat");

  await page.getByRole("button", { name: "Ganze Woche leeren" }).click();
  // Asked first, in place of the plan's other actions, and "no" leaves everything.
  await expect(page.getByRole("button", { name: "Plan speichern" })).toBeHidden();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(meal(page, "Montag Mittag")).toContainText("Pilzrisotto");
  await expect(page.getByRole("button", { name: "Plan speichern" })).toBeVisible();

  await page.getByRole("button", { name: "Ganze Woche leeren" }).click();
  await page.getByRole("button", { name: "Ja, leeren" }).click();
  await expect(page.getByRole("button", { name: "Montag Mittag planen" })).toBeVisible();
  // The rubber is gone and the empty plan can be seen: it once stayed rubbed out.
  await expect(page.locator("#wochenblatt")).not.toHaveClass(/erasing/);
  await expect(page.getByRole("button", { name: "Montag Mittag planen" })).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(page.locator("#wochenblatt > li").first()).toHaveCSS("opacity", "1");
  await expect(page.getByRole("button", { name: "Mittwoch Abend planen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ganze Woche leeren" })).toHaveCount(0);
});

test("a meal at grandma's or one that is ordered asks for no recipe", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await page.goto("/woche?w=2027-03-01");
  // One tap away, like eating out.
  await choose(page, "Dienstag Mittag");
  await page.getByRole("button", { name: "Oma Heidrun" }).click();
  // The pane goes on to the next meal and says what was planned.
  await expect(page.getByRole("dialog", { name: "Dienstag Abend" }).getByRole("status")).toHaveText(
    "Dienstag Mittag: Oma Heidrun",
  );
  await backToWeek(page);
  await expect(meal(page, "Dienstag Mittag")).toContainText("Oma Heidrun");
  await expect(meal(page, "Dienstag Mittag")).not.toContainText("Noch kein Rezept vorhanden");
  // Complete: the meal is filled in the green's pastel.
  await expect(meal(page, "Dienstag Mittag")).toHaveClass(/meal-complete/);
  // Typed in, it is the same meal.
  await choose(page, "Mittwoch Mittag");
  await writeDown(page, "oma heidrun");
  await expect(meal(page, "Mittwoch Mittag")).toContainText("Oma Heidrun");
  await expect(meal(page, "Mittwoch Mittag")).not.toContainText("Noch kein Rezept vorhanden");

  // Anything else that needs no recipe says so once, in the amber, with "+ Rezept" in the
  // meal itself, above its pen: a tap on it adds the recipe.
  await choose(page, "Donnerstag Abend");
  await writeDown(page, "Pizza bestellen");
  await expect(meal(page, "Donnerstag Abend")).toContainText("Noch kein Rezept vorhanden");
  await expect(meal(page, "Donnerstag Abend")).toHaveClass(/meal-no-recipe/);
  await meal(page, "Donnerstag Abend")
    .getByRole("link", { name: "Donnerstag Abend: Rezept hinzufügen" })
    .click();
  await expect(page).toHaveURL(/\/rezepte\/hinzufuegen\?d=2027-03-04&m=dinner/);
  await expect(page.getByRole("heading", { name: "Pizza bestellen" })).toBeVisible();
  // Einkauf says it above the notes: its ingredients are on none.
  await page.goto("/einkauf?w=2027-03-01");
  await expect(page.getByText("Ohne Rezept, Zutaten fehlen:")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Donnerstag Abend: Rezept hinzufügen" }),
  ).toHaveAttribute("href", "/rezepte/hinzufuegen?d=2027-03-04&m=dinner");
  await page.goto("/woche?w=2027-03-01");
  await (
    await openPen(page, "Donnerstag Abend")
  )
    .getByRole("button", { name: "Donnerstag Abend: braucht kein Rezept" })
    .click();
  await expect(meal(page, "Donnerstag Abend")).toContainText("Pizza bestellen");
  await expect(meal(page, "Donnerstag Abend")).not.toContainText("Noch kein Rezept vorhanden");
  await expect(meal(page, "Donnerstag Abend")).toHaveClass(/meal-complete/);
});

test("the household sets its shopping days, and the notes follow", async ({ page }) => {
  await page.goto("/einstellungen");
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();
  // Thursday instead of Friday.
  await setDay(page, "Supermarkt am Freitag", false);
  await setDay(page, "Supermarkt am Donnerstag", true);
  await page
    .getByRole("region", { name: "Einkaufstage" })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByRole("status")).toContainText("Gespeichert");

  await page.goto("/einkauf?w=2027-03-01");
  const notes = page.getByRole("list", { name: "Zettel" });
  await expect(
    notes.getByRole("link", { name: /^Supermarkt, Donnerstag, 4\. März/ }),
  ).toBeVisible();
  await expect(notes.getByRole("link", { name: /^Supermarkt, Freitag/ })).toHaveCount(0);

  // Without a day at the supermarket there is nowhere to buy the rest.
  await page.goto("/einstellungen");
  await setDay(page, "Supermarkt am Montag", false);
  await setDay(page, "Supermarkt am Donnerstag", false);
  await page
    .getByRole("region", { name: "Einkaufstage" })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByRole("region", { name: "Einkaufstage" }).getByRole("alert")).toContainText(
    "mindestens einen Tag im Supermarkt",
  );
});

test("the meat of several meals is one visit to the butcher, on the household's day", async ({
  page,
}) => {
  // The butcher's note is read as its tile shows it, with its first lines.
  await onePane(page);
  // Without a butcher day of its own, the household goes there when it shops anyway.
  // Dinners: a lunch on a working day is bought on the errand before its day.
  await planMeal("Pfeffersteak", "2027-03-01", "dinner");
  await planMeal("Pfeffersteak", "2027-03-02", "dinner");
  await page.goto("/einkauf?w=2027-03-01");
  const notes = page.getByRole("list", { name: "Zettel" });
  const butcher = notes.getByRole("link", { name: /^Metzger, / });
  await expect(butcher).toHaveCount(1);
  await expect(butcher).toHaveAccessibleName(/^Metzger, Montag, 1\. März/);
  await expect(butcher).toContainText("8x Rindersteaks");

  // Saturday morning at the butcher: the steaks for Monday and Tuesday are bought then.
  await page.goto("/einstellungen");
  await setDay(page, "Metzger am Samstag", true);
  await page
    .getByRole("region", { name: "Einkaufstage" })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByRole("status")).toContainText("Gespeichert");
  await page.goto("/einkauf?w=2027-03-01");
  await expect(butcher).toHaveCount(1);
  await expect(butcher).toHaveAccessibleName(/^Metzger, Samstag, 27\. Februar/);
  await expect(butcher).toContainText("8x Rindersteaks");
});

test("what comes from the market is the household's to say", async ({ page }) => {
  await page.goto("/einstellungen");
  const fresh = page.getByRole("region", { name: "Frisch vom Markt, vom Metzger und vom Bäcker" });
  await expect(fresh).toContainText("Metzger: Fleisch & Wurst");
  await fresh.getByText("Ändern").click();
  // Eggs come from the market in this household.
  await fresh.getByLabel("Eier").selectOption("market");
  await fresh.getByRole("button", { name: "Speichern" }).click();
  await expect(fresh).toContainText("Markt: Obst & Gemüse, Fisch & Meeresfrüchte, Eier");
  // Back as it was, for the tests after this one.
  await fresh.getByLabel("Eier").selectOption("");
  await fresh.getByRole("button", { name: "Speichern" }).click();
  await expect(fresh).not.toContainText("Eier,");
});

test("a member invites someone, who joins the household with an account of their own", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/einstellungen");
  const family = page.getByRole("region", { name: "Familie", exact: true });
  const account = page.getByRole("region", { name: "Dein Konto" });
  await account.getByLabel("Dein Name").fill("Testkoch");
  await account.getByRole("button", { name: "Speichern" }).click();
  await expect(family).toContainText("Testkoch");

  await family.getByRole("button", { name: "Einladung erstellen" }).click();
  const link = await family.getByLabel("Einladung zu Essensplan").inputValue();
  expect(link).toMatch(/\/einladung\/[\w-]{40,}$/);
  await expect(family).toContainText("Offene Einladung, gilt bis");

  // Someone without an account opens the link on their own phone.
  const context = await browser.newContext({ baseURL });
  const guest = await context.newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("heading", { name: "Hallo!" })).toBeVisible();
  await expect(guest.getByText("Einladung von Testkoch")).toBeVisible();
  await expect(guest.getByText("E2E-Test (automatisch)")).toBeVisible();
  // What is typed is checked before an account is made.
  const email = `e2e-gast-${Date.now()}@example.org`;
  await guest.getByLabel("Dein Name").fill("Gast");
  await guest.getByLabel("E-Mail").fill(email);
  await guest.getByLabel("Passwort").fill("kurz");
  await guest
    .getByLabel("Passwort")
    .evaluate((field: HTMLInputElement) => field.removeAttribute("minlength"));
  await guest.getByRole("button", { name: /beitreten/ }).click();
  await expect(guest.getByText("Das Passwort braucht mindestens 8 Zeichen.")).toBeVisible();
  await guest.getByLabel("Passwort").fill("ein gutes passwort");
  await guest.getByRole("button", { name: /beitreten/ }).click();

  // In, welcomed by name and shown what whoever made the household has set.
  await guest.waitForURL("**/willkommen");
  await expect(guest.getByRole("heading", { name: "Hallo Gast!" })).toBeVisible();
  await expect(guest.getByText("Diese Einstellungen hat Testkoch festgelegt.")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Einkaufstage" })).toBeVisible();
  // "So lassen" leads into the app with the welcome's own transition.
  await guest.evaluate(() => {
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = ((options: { types?: string[] }) => {
      (window as unknown as { types: string[] }).types = [...(options?.types ?? [])];
      return start(options as never);
    }) as typeof document.startViewTransition;
  });
  await guest.getByRole("button", { name: "So lassen" }).click();
  await guest.waitForURL("**/woche");
  expect(await guest.evaluate(() => (window as unknown as { types?: string[] }).types)).toEqual([
    "willkommen",
  ]);
  await guest.goto("/einstellungen");
  const theirs = guest.getByRole("region", { name: "Familie", exact: true });
  await expect(theirs).toContainText("Testkoch");
  await expect(theirs).toContainText("Gast");
  // Only the admin removes anyone.
  await expect(theirs.getByRole("link", { name: "Entfernen" })).toHaveCount(0);

  // The admin removes the guest, after being asked. The account stays and sees nothing.
  await page.reload();
  await family.getByRole("link", { name: "Entfernen" }).click();
  await expect(family.getByRole("alertdialog")).toContainText("Gast aus dem Haushalt entfernen?");
  await family.getByRole("button", { name: "Entfernen" }).click();
  await expect(family).not.toContainText("Gast");
  await guest.goto("/woche");
  await guest.waitForURL("**/kein-haushalt");

  // With a new invitation the same account comes back, by its own password.
  await family.getByRole("button", { name: "Einladung erstellen" }).click();
  const second = await family.getByLabel("Einladung zu Essensplan").inputValue();
  await guest.goto(new URL(second).pathname);
  await guest.getByLabel("Dein Name").fill("Gast");
  await guest.getByLabel("E-Mail").fill(email);
  await guest.getByLabel("Passwort").fill("ein falsches passwort");
  await guest.getByRole("button", { name: /beitreten/ }).click();
  await expect(guest.getByText("Gib sein Passwort ein")).toBeVisible();
  await guest.getByLabel("Passwort").fill("ein gutes passwort");
  await guest.getByRole("button", { name: /beitreten/ }).click();
  await guest.waitForURL("**/willkommen");

  // And leaves by itself, after being asked, signed out.
  await guest.goto("/einstellungen");
  const own = guest.getByRole("region", { name: "Dein Konto" });
  await own.getByRole("link", { name: "Haushalt verlassen" }).click();
  await own.getByRole("button", { name: "Verlassen" }).click();
  await guest.waitForURL("**/login?verlassen=1");
  await expect(guest.getByText("Du hast den Haushalt verlassen")).toBeVisible();
  await page.reload();
  await expect(family).not.toContainText("Gast");

  // The link worked once.
  const again = await (await browser.newContext({ baseURL })).newPage();
  await again.goto(new URL(link).pathname);
  await expect(again.getByText("Diese Einladung gilt nicht mehr")).toBeVisible();
  // And a made-up one never did.
  await again.goto("/einladung/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  await expect(again.getByText("Diese Einladung gilt nicht mehr")).toBeVisible();
  await again.context().close();
  await context.close();
});

test("the week is a small note to print for the pinboard", async ({ page }) => {
  await page.goto("/woche?w=2027-03-01");
  // Nothing planned: nothing to print.
  await expect((await weekMore(page)).getByRole("link", { name: "Drucken" })).toHaveCount(0);
  await planMeal("Pfeffersteak", "2027-03-01", "lunch");
  await page.goto("/woche?w=2027-03-01");
  const link = (await weekMore(page)).getByRole("link", { name: "Drucken" });
  await expect(link).toHaveAttribute("href", "/woche/pdf?w=2027-03-01");
  const pdf = await page.request.get("/woche/pdf?w=2027-03-01");
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});
