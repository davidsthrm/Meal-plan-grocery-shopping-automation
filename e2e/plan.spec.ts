import { expect, test, type Page } from "@playwright/test";
import { onPhone, openFilters, resetLibrary, signIn } from "./fixtures";
import { choose, meal, openPen, persons } from "./helpers";

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-03-01";

test.beforeEach(async ({ page }) => {
  // The week is planned on the iPad and the laptop (decided on 25 November 2026).
  test.skip(onPhone(page), "an iPad or a laptop");
  await resetLibrary();
  await signIn(page);
});

const count = async (page: Page, group: string) => {
  const line = page
    .getByRole("list", { name: "Ausgewogenheit der Woche" })
    .getByRole("listitem")
    .filter({ hasText: group });
  return Number((await line.innerText()).match(/\d+/)?.[0]);
};

test("an empty week waits to be asked: a suggestion comes on request", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await expect(page.getByRole("heading", { name: "1.–7. März" })).toBeVisible();
  // Nothing is put on the plan unasked. A few meals offer a suggestion, to take or leave.
  await expect(page.getByRole("group", { name: "Vorschlag" })).toHaveCount(5);
  await expect(page.getByText("4 Personen")).toHaveCount(0);
  // Offered unasked, a suggestion says what it is for: nothing is planned, so a gap.
  await expect(page.getByText(/fehlt diese Woche noch/).first()).toBeVisible();

  // Asked for, whether it offered one already or not.
  const monday = meal(page, "Montag Mittag");
  await page.goto(`/woche?w=${WEEK}&frage=${WEEK}.lunch&v=0`);
  await expect(monday.getByRole("group", { name: "Vorschlag" })).toBeVisible();
  const first = await monday.getByRole("link").first().innerText();
  // On the board (from 64rem) the suggestion's pen holds what the row under it holds on a
  // list: the cell is its name alone (29 November 2026).
  const choices = async () =>
    page.viewportSize()!.width >= 1024 ? openPen(page, "Montag Mittag") : monday;
  await (await choices()).getByRole("link", { name: "Was anderes" }).click();
  await expect(monday.getByRole("link").first()).not.toHaveText(first);

  await (await choices()).getByRole("button", { name: /einplanen/ }).click();
  await expect(monday).toContainText("4 Personen");
  await expect(monday.getByRole("group", { name: "Vorschlag" })).toHaveCount(0);

  await page.getByRole("button", { name: "Plan vervollständigen" }).click();
  await expect(page.getByRole("group", { name: "Vorschlag" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Was könnten wir kochen/ })).toHaveCount(0);
  // Completed, the week meets what the household aims for.
  await expect.poll(() => count(page, "Vegetarisch")).toBeGreaterThanOrEqual(3);
  expect(await count(page, "Fisch")).toBeGreaterThanOrEqual(1);
  expect(await count(page, "Fleisch")).toBeLessThanOrEqual(2);
  expect(await count(page, "Geflügel")).toBeLessThanOrEqual(2);
});

test("on a workday nothing is suggested that takes long", async ({ page }) => {
  // The goulash has no printed time and is tagged as taking long; the lasagne as well.
  await page.goto(`/woche/auswahl?w=${WEEK}&d=2027-03-03&m=dinner&modus=replace`);
  const workday = page.getByRole("region", { name: "Vorschläge" });
  await expect(workday.getByRole("listitem").first()).toBeVisible();
  await expect(workday).not.toContainText("Rindergulasch");
  await expect(workday).not.toContainText("Gemüse-Lasagne");
  // In the evening only what is quick or cold.
  await expect(workday).not.toContainText("Käsespätzle");

  await page.goto(`/woche/auswahl?w=${WEEK}&d=2027-03-06&m=lunch&modus=replace`);
  const saturday = page.getByRole("region", { name: "Vorschläge" });
  // The lasagne is a favourite: on a Saturday it leads the list.
  await expect(saturday.getByRole("listitem").first()).toContainText("Gemüse-Lasagne");
});

test("what someone wants to cook is suggested first, until it is planned", async ({ page }) => {
  await page.goto("/rezepte?q=forelle");
  await page.getByRole("link", { name: /Forelle Müllerin/ }).click();
  await page.getByRole("button", { name: "Möchte ich kochen" }).click();
  await expect(page.getByRole("button", { name: "Steht auf der Wunschliste" })).toBeVisible();

  await page.goto(`/woche?w=${WEEK}`);
  const wishes = page.getByRole("region", { name: "Möchte ich kochen" });
  await expect(wishes.getByRole("link", { name: "Forelle Müllerin einplanen" })).toBeVisible();
  const monday = meal(page, "Montag Mittag");
  await page.goto(`/woche?w=${WEEK}&frage=${WEEK}.lunch&v=0`);
  await expect(monday).toContainText("Forelle Müllerin");
  await expect(monday).toContainText("Auf der Wunschliste");

  // On the board the suggestion's pen holds "Gute Idee!".
  const take = page.viewportSize()!.width >= 1024 ? await openPen(page, "Montag Mittag") : monday;
  await take.getByRole("button", { name: /einplanen/ }).click();
  await expect(monday).toContainText("4 Personen");
  // Planned, the wish is fulfilled.
  await expect(page.getByRole("region", { name: "Möchte ich kochen" })).toHaveCount(0);
});

test("a meal can be something without a recipe, and be emptied again", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Montag Abend planen" }).click();
  await expect(page.getByRole("heading", { name: "Abendessen planen" })).toBeVisible();
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Montag Abend")).toContainText("Vesper");

  await (
    await openPen(page, "Montag Abend")
  )
    .getByRole("link", { name: "Anderes Gericht" })
    .click();
  await page.getByLabel("Eigener Eintrag").fill("bei Oma");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Montag Abend")).toContainText("bei Oma");
  await expect(meal(page, "Montag Abend")).not.toContainText("Vesper");

  await (await openPen(page, "Montag Abend")).getByRole("button", { name: "Entfernen" }).click();
  await expect(page.getByRole("link", { name: "Montag Abend planen" })).toBeVisible();
  await expect(meal(page, "Montag Abend")).not.toContainText("bei Oma");
});

test("one meal after the other is planned without going back to the week", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Montag Mittag planen" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Noch nichts geplant");
  await page.getByPlaceholder("Titel oder Zutat").fill("pilz");
  await page
    .getByRole("region", { name: "Treffer beim Tippen" })
    .getByRole("button", { name: "Pilzrisotto einplanen" })
    .click();
  // The page stays and says what the meal is now.
  await expect(page.getByRole("heading", { name: "Mittagessen planen" })).toBeVisible();
  await expect(page.getByText("Geplant: Pilzrisotto")).toBeVisible();

  await page.getByRole("link", { name: "Nächste Mahlzeit: Montag Abend" }).click();
  await expect(page.getByRole("heading", { name: "Abendessen planen" })).toBeVisible();
  await page.getByRole("button", { name: "Keiner daheim" }).click();
  await expect(page.getByText("Geplant: Keiner daheim")).toBeVisible();

  // Tuesday's lunch is planned already: the next open meal is its dinner.
  await page.goto(`/woche?w=${WEEK}`);
  await choose(page, "Dienstag Mittag");
  await page.getByRole("button", { name: "Reste" }).click();
  // Left before it is stored, the meal would still be open.
  await expect(page.getByText("Geplant: Reste")).toBeVisible();
  await page.goto(`/woche/auswahl?w=${WEEK}&d=2027-03-01&m=dinner&modus=replace`);
  await page.getByRole("link", { name: "Nächste Mahlzeit: Dienstag Abend" }).click();
  await expect(page.getByText("Dienstag, 2. März")).toBeVisible();

  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Montag Mittag")).toContainText("Pilzrisotto");
  await expect(meal(page, "Montag Abend")).toContainText("Keiner daheim");
});

test("a cake is planned as written, and a side dish can join a meal", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await choose(page, "Dienstag Mittag");
  // The list under the search field answers while typing; a recipe is planned from it.
  await page.getByPlaceholder("Titel oder Zutat").fill("kuch");
  await page
    .getByRole("region", { name: "Treffer beim Tippen" })
    .getByRole("button", { name: "Zitronen-Mohn-Kuchen einplanen" })
    .click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();

  // One cake tin, not four of them for four persons.
  const tuesday = meal(page, "Dienstag Mittag");
  await expect(tuesday).toContainText("1 Springform (Ø 26 cm)");
  await (
    await persons(page, "Dienstag Mittag")
  )
    .getByRole("button", { name: "Mehr von Zitronen-Mohn-Kuchen" })
    .click();
  await expect(tuesday).toContainText("2 Springform (Ø 26 cm)");

  await (await openPen(page, "Dienstag Mittag")).getByRole("link", { name: "Etwas dazu" }).click();
  await expect(page.getByRole("heading", { name: "Zum Mittagessen dazu" })).toBeVisible();
  // The filters of the chooser are a sheet, whatever the screen.
  const close = await openFilters(page);
  await page
    .getByLabel("Filter", { exact: true })
    .getByRole("link", { name: /^Vegan/ })
    .click();
  await close();
  await page.getByRole("button", { name: "Tomatensalat einplanen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(tuesday).toContainText("Zitronen-Mohn-Kuchen");
  await expect(tuesday).toContainText("Tomatensalat");
  await expect(tuesday).toContainText("4 Personen");
});

test("a recipe found while browsing is put on the plan from its own page", async ({ page }) => {
  await page.goto("/rezepte");
  // "Rindersteak" is in no title: the search also looks at the ingredients.
  // Sent with the keyboard's search key: on a phone that is the only way.
  await page.getByPlaceholder("Titel oder Zutat").fill("Rindersteak");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
  await page.getByRole("link", { name: /Pfeffersteak/ }).click();
  await page.getByRole("link", { name: "Einplanen" }).click();

  await expect(page.getByText("einplanen: Mahlzeit wählen.")).toBeVisible();
  await page.getByRole("button", { name: "Sonntag Abend: hier einplanen" }).click();
  await expect(meal(page, "Sonntag Abend")).toContainText("Pfeffersteak");
  await expect(page.getByText("einplanen: Mahlzeit wählen.")).toHaveCount(0);

  // Back on its page, the recipe says it is planned, and leads to its meal.
  await page.goto("/rezepte?q=Pfeffersteak");
  await page.getByRole("link", { name: /Pfeffersteak/ }).click();
  await expect(page.getByRole("link", { name: "Einplanen" })).toHaveCount(0);
  // Planned for a day still to come is not cooked yet.
  await expect(page.getByText("Noch nie gekocht")).toBeVisible();
  // Where, said under it: the button "Eingeplant" said only that it was.
  await expect(page.getByText(/^Eingeplant: Sonntag Abend, \d+\. \p{L}+$/u)).toBeVisible();
  await page.getByRole("link", { name: "Eingeplant" }).click();
  await expect(meal(page, "Sonntag Abend")).toContainText("Pfeffersteak");
});

test("all weeks are listed month by month and lead back to their plan", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Montag Abend planen" }).click();
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Montag Abend")).toContainText("Vesper");

  // The week is far ahead of today; the list reaches eight weeks ahead and back from there.
  await page.getByRole("link", { name: "Alle Wochen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Wochen" })).toBeVisible();
  await expect(
    page.getByText("Diese Woche").or(page.getByText("Nächste Woche")).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(page.getByRole("heading", { name: "1.–7. März" })).toBeVisible();
});
