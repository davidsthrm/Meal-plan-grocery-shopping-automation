import { expect, test } from "@playwright/test";
import { onPhone, resetLibrary, signIn } from "./fixtures";
import { choose, closePen, meal, onePane, persons, weekMore } from "./helpers";

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-03-01";

test.beforeEach(async () => {
  await resetLibrary();
});

test("the first visit on a device asks what a week should contain", async ({ page }) => {
  await signIn(page, "first");
  await expect(page.getByRole("heading", { name: "Ziele der Woche" })).toBeVisible();

  // "höchstens" offers nothing below "mindestens", and rises with it: a pair that did not
  // fit was refused only after "Speichern" (audit, 24 November 2026).
  const most = page.getByLabel("Fisch höchstens");
  await most.selectOption("2");
  await page.getByLabel("Fisch mindestens").selectOption("5");
  await expect(most).toHaveValue("5");
  await expect(most.locator("option", { hasText: /^2 mal$/ })).toHaveCount(0);

  await page.getByLabel("Fisch mindestens").selectOption("2");
  await page.getByLabel("Fisch höchstens").selectOption("");
  await page.getByLabel("Fleisch höchstens").selectOption("1");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/woche$/);
  // On a phone the week's count is behind "Mehr".
  const balance = (await weekMore(page)).getByRole("list", { name: "Ausgewogenheit der Woche" });
  await expect(balance.getByRole("listitem").filter({ hasText: "Fisch" })).toContainText("mind. 2");
  await expect(balance.getByRole("listitem").filter({ hasText: "Fleisch" })).toContainText(
    "max. 1",
  );

  // Asked once: the plan opens directly from now on, and the goals stay reachable.
  await page.goto("/woche");
  await expect(page).toHaveURL(/\/woche$/);
  await (await weekMore(page)).getByRole("link", { name: "Ziele ändern" }).click();
  await expect(page.getByLabel("Fisch mindestens")).toHaveValue("2");
});

// Before the page's script has run, "höchstens" still offers what lies below a new
// "mindestens": the server refuses such a pair (review, 24 November 2026). Without the script
// the page never shows (it streams in), so the pair is put into the form by hand.
test("goals that do not fit together are refused with a reason", async ({ page }) => {
  await signIn(page);
  await page.goto("/woche/ziele");
  await page.getByLabel("Fisch mindestens").selectOption("5");
  await page.getByLabel("Fisch höchstens").evaluate((select: HTMLSelectElement) => {
    select.add(new Option("2 mal", "2", true, true));
  });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("darf nicht größer sein als")).toBeVisible();
});

test("the goals can be left as they are", async ({ page }) => {
  await signIn(page, "first");
  await page.getByRole("button", { name: "So lassen" }).click();
  await expect(page).toHaveURL(/\/woche$/);
  await expect(
    (await weekMore(page))
      .getByRole("list", { name: "Ausgewogenheit der Woche" })
      .getByRole("listitem")
      .first(),
  ).toContainText("mind. 3");
  await page.goto("/woche");
  await expect(page).toHaveURL(/\/woche$/);
});

test("Sunday has a place for coffee and cake", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  await page.goto(`/woche?w=${WEEK}`);
  await expect(meal(page, "Samstag Kaffee & Kuchen")).toHaveCount(0);
  // Optional: nothing is suggested there, and the other meals never get a cake.
  await expect(
    meal(page, "Sonntag Kaffee & Kuchen").getByRole("group", { name: "Vorschlag" }),
  ).toHaveCount(0);
  await expect(page.getByText("Zitronen-Mohn-Kuchen")).toHaveCount(0);

  await page.getByRole("link", { name: "Sonntag Kaffee & Kuchen planen" }).click();
  await expect(page.getByRole("heading", { name: "Kaffee & Kuchen planen" })).toBeVisible();
  await page
    .getByRole("region", { name: "Vorschläge" })
    .getByRole("button", { name: "Zitronen-Mohn-Kuchen einplanen" })
    .click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Sonntag Kaffee & Kuchen")).toContainText("1 Springform (Ø 26 cm)");
});

test("a week can need recipes that belong to none of its meals", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Außerdem" }).click();
  await page.getByRole("link", { name: "Rezept hinzufügen" }).click();
  await expect(page.getByRole("heading", { name: "Außerdem einplanen" })).toBeVisible();
  await page.getByPlaceholder("Titel oder Zutat").fill("kuchen");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
  await page.getByRole("button", { name: "Zitronen-Mohn-Kuchen einplanen" }).click();

  const extras = page.getByRole("region", { name: "Außerdem" });
  await expect(extras).toContainText("1 Springform (Ø 26 cm)");
  await page.getByRole("button", { name: "Mehr von Zitronen-Mohn-Kuchen" }).click();
  await expect(extras).toContainText("2 Springform (Ø 26 cm)");
  await page.getByLabel("Wofür ist Zitronen-Mohn-Kuchen?").fill("Einladung");
  // Needed on Saturday: bought for Saturday like a meal on it.
  await page
    .getByLabel("An welchem Tag wird Zitronen-Mohn-Kuchen gebraucht?")
    .selectOption({ label: "Samstag, 6. März" });
  await page.getByRole("button", { name: "Merken" }).click();
  await expect(page.getByLabel("Wofür ist Zitronen-Mohn-Kuchen?")).toHaveValue("Einladung");
  await expect(extras).toContainText("für Samstag");
  await expect(page.getByRole("link", { name: "Außerdem (1)" })).toBeVisible();

  // The meals of the week are untouched by it.
  await page.getByRole("link", { name: "Mahlzeiten" }).click();
  // Fifteen open places; on the board one with a suggestion has its pen in place of "planen".
  const board = page.viewportSize()!.width >= 1024;
  const places = page.getByRole("link", { name: / planen$/ });
  const offered = page.getByRole("group", { name: "Vorschlag" });
  await expect
    .poll(async () => (await places.count()) + (board ? await offered.count() : 0))
    .toBe(15);
});

test("a cold supper gets the things to buy for it", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Montag Abend planen" }).click();
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "Montag Abend: Lebensmittel" }).click();
  await expect(page.getByRole("heading", { name: "Lebensmittel für Vesper" })).toBeVisible();

  // One tap, and bread for a cold supper comes from the bakery: its chip is on.
  await page.getByRole("button", { name: "Brot hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Brot entfernen" })).toContainText("Bäcker");
  await expect(page.getByRole("button", { name: "Brot hinzufügen" })).toHaveCount(0);

  // What is typed is listed as chosen, with where it is bought.
  const chosen = page.getByRole("region", { name: "Ausgewählt" });

  await page.getByLabel("Anderes Lebensmittel").fill("Obatzter");
  await page.getByLabel("Wo wird es gekauft?").selectOption("Metzger");
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(chosen).toContainText("Obatzter · Metzger");
  await page.getByRole("button", { name: "Gurke hinzufügen" }).click();
  await page.getByRole("button", { name: "Obatzter entfernen" }).click();
  await expect(chosen).toHaveCount(0);

  // A chip's food typed with an amount and a shop of its own is listed too: its chip, on,
  // shows neither.
  await page.getByLabel("Anderes Lebensmittel").fill("8 Brötchen");
  await page.getByLabel("Wo wird es gekauft?").selectOption("Metzger");
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(chosen).toContainText("8 Brötchen · Metzger");
  await page.getByRole("button", { name: "Brötchen entfernen" }).first().click();
  await expect(chosen).toHaveCount(0);

  await page.getByRole("link", { name: "Fertig" }).click();
  await expect(meal(page, "Montag Abend")).toContainText("Brot, Gurke");
});

test("a meal with a recipe takes bread to go with it, which the bakery's note buys", async ({
  page,
}) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  // The bakery's note is read as its tile shows it, with its first lines.
  await onePane(page);
  await page.goto(`/woche?w=${WEEK}`);
  // Sunday's lunch: a recipe from the library, then a spelt baguette with it.
  await page.getByRole("link", { name: "Sonntag Mittag planen" }).click();
  await page.getByLabel("Eigener Eintrag").fill("pilzrisotto");
  await page.getByRole("button", { name: "Eintragen" }).click();
  const sides = page.getByRole("region", { name: "Dazu, ohne Rezept" });
  await sides.getByRole("button", { name: "Dinkelbaguette dazu" }).click();
  await expect(page.getByRole("status").first()).toContainText("Pilzrisotto + 1 Dinkelbaguette");
  await expect(sides.getByRole("button", { name: "Dinkelbaguette entfernen" })).toBeVisible();

  await page.getByRole("link", { name: "← Wochenplan" }).click();
  const sunday = meal(page, "Sonntag Mittag");
  await expect(sunday).toContainText("Dazu: 1 Dinkelbaguette");
  // Another person at the table keeps the bread.
  const steps = await persons(page, "Sonntag Mittag");
  await steps.getByRole("button", { name: "Mehr von Pilzrisotto" }).click();
  await expect(sunday).toContainText("5 Personen");
  await expect(sunday).toContainText("Dazu: 1 Dinkelbaguette");
  // The number changes with the tap; the link to the recipe carries it once the server has
  // answered.
  await expect(sunday.locator('[aria-busy="true"]')).toHaveCount(0);
  await closePen(page);
  // The recipe's page starts with as much as the meal cooks.
  await sunday.getByRole("link", { name: "Pilzrisotto" }).click();
  await expect(page.getByRole("group", { name: "Menge" })).toContainText("5 Personen");
  await page.goBack();

  // Bread from the bakery, for a Sunday on the Saturday.
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(
    page.getByRole("list", { name: /Zettel$/ }).getByRole("link", { name: /^Bäcker, Samstag/ }),
  ).toContainText("1x Dinkelbaguette");
});

test("a typed meal becomes its recipe, or a new recipe typed in by hand", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  await page.goto(`/woche?w=${WEEK}`);

  // The library has this one: typing its name plans the recipe.
  await page.getByRole("link", { name: "Dienstag Abend planen" }).click();
  await page.getByLabel("Eigener Eintrag").fill("pilzrisotto");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(
    meal(page, "Dienstag Abend").getByRole("link", { name: "Pilzrisotto" }),
  ).toBeVisible();
  await expect(meal(page, "Dienstag Abend")).toContainText("4 Personen");

  // This one it does not have: it stays as typed, and can be made a recipe from there.
  await choose(page, "Mittwoch Abend");
  await page.getByLabel("Eigener Eintrag").fill("Pestonudeln");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await expect(meal(page, "Mittwoch Abend")).toContainText("Pestonudeln");
  await page.getByRole("link", { name: "Mittwoch Abend: Rezept hinzufügen" }).click();
  // Photo, pasted text or typed: chosen here.
  await page.getByRole("link", { name: /^Eintippen/ }).click();

  await expect(page.getByRole("heading", { name: "Neues Rezept" })).toBeVisible();
  await expect(page.getByLabel("Titel")).toHaveValue("Pestonudeln");
  // Without ingredients it is no recipe.
  await page.getByRole("button", { name: "Speichern und einplanen" }).click();
  await expect(page.getByText("Mindestens eine Zutat, eine pro Zeile.")).toBeVisible();
  await expect(page.getByLabel("Titel")).toHaveValue("Pestonudeln");

  await page.getByLabel("Art").selectOption("Hauptgericht");
  await page.getByLabel("Zählt in der Woche als").selectOption("Vegetarisch");
  await page.getByLabel("Minuten").fill("15");
  await page.getByLabel("Zutaten, eine pro Zeile").fill("500 g Spaghetti\n1 Glas Pesto\nParmesan");
  await page.getByRole("button", { name: "Speichern und einplanen" }).click();

  const wednesday = meal(page, "Mittwoch Abend");
  await expect(wednesday.getByRole("link", { name: "Pestonudeln" })).toBeVisible();
  await expect(wednesday).toContainText("4 Personen");
  await wednesday.getByRole("link", { name: "Pestonudeln" }).click();
  await expect(page.getByRole("heading", { name: "Pestonudeln" })).toBeVisible();
  await expect(page.getByText("500 g")).toBeVisible();
  await expect(page.getByText("Spaghetti")).toBeVisible();
  await expect(page.getByText("15 Min.")).toBeVisible();
});

test("a recipe can be corrected by hand, its ingredients included", async ({ page }) => {
  await signIn(page);
  await page.goto("/rezepte?q=mohn");
  await page.getByRole("link", { name: /Zitronen-Mohn-Kuchen/ }).click();
  await page.getByRole("link", { name: "Rezept ändern" }).click();
  await expect(page.getByRole("heading", { name: "Rezept ändern" })).toBeVisible();

  await page.getByLabel("Reicht für").fill("2");
  await page.getByLabel("statt Personen").fill("Kastenform");
  await page.getByLabel("Art").selectOption("Dessert & Süßspeise");

  // Every ingredient line is there to correct: an amount, a line too many, a line missing.
  await expect(page.getByLabel("Zutat", { exact: true })).toHaveCount(2);
  await expect(page.getByText("Gedruckt: 250 g Butter")).toBeVisible();
  await page.getByLabel("Menge", { exact: true }).first().fill("300");
  await page.getByRole("button", { name: "Zeile Eier entfernen" }).click();
  await page.getByRole("button", { name: "Zutat hinzufügen" }).click();
  await page.getByLabel("Menge", { exact: true }).last().fill("200");
  await page.getByLabel("Einheit").last().selectOption("g");
  await page.getByLabel("Zutat", { exact: true }).last().fill("Mehl");
  // An amount without its ingredient is refused, and nothing typed is lost.
  await page.getByRole("button", { name: "Zutat hinzufügen" }).click();
  await page.getByLabel("Menge", { exact: true }).last().fill("3");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Noch nicht gespeichert.")).toBeVisible();
  await expect(page.getByLabel("Menge", { exact: true }).first()).toHaveValue("300");
  // A row that was added and left empty is simply not a line.
  await page.getByLabel("Menge", { exact: true }).last().fill("");
  // What describes the recipe is switched on and off; in a group of one, the other goes.
  const effort = page.getByRole("group", { name: "Aufwand" });
  await effort.getByRole("button", { name: "Schnell" }).click();
  await effort.getByRole("button", { name: "Braucht Zeit" }).click();
  await expect(effort.getByRole("button", { name: "Schnell" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByLabel("Eigenes Stichwort").fill("Omas Rezept");
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByRole("heading", { name: "Zitronen-Mohn-Kuchen" })).toBeVisible();
  // Made as written, two tins, and the stepper counts tins.
  await expect(page.getByRole("group", { name: "Menge" })).toContainText("2 Kastenform");
  await expect(page.getByText("Dessert & Süßspeise")).toBeVisible();
  await expect(page.getByText("300 g")).toBeVisible();
  await expect(page.getByText("Mehl")).toBeVisible();
  await expect(page.getByText("Eier")).toHaveCount(0);
  const tags = page.getByRole("list", { name: "Stichworte" });
  await expect(tags).toContainText("Braucht Zeit");
  await expect(tags).toContainText("Omas Rezept");
  await expect(tags).not.toContainText("Schnell");
  // A tag of the household's own is a way to browse like the others.
  await tags.getByRole("link", { name: "Omas Rezept" }).click();
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
});

test("a recipe can come in as pasted text, which is asked for before anything is read", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/import");
  await page.getByRole("link", { name: /^Text einfügen/ }).click();
  await expect(page.getByLabel("Text des Rezepts")).toBeVisible();
  // Nothing pasted: nothing is sent to be read.
  await page.getByRole("button", { name: "Einlesen" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Füge den Text" })).toBeVisible();
});

test("Return adds a food the field offers while typing @webkit", async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await signIn(page);
  await page.goto(`/woche?w=${WEEK}`);
  await page.getByRole("link", { name: "Montag Abend planen" }).click();
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "Montag Abend: Lebensmittel" }).click();
  // A word the catalog knows, offered while typing: in Safari, Return picked the offer and
  // added nothing (audit, 24 November 2026).
  const field = page.getByLabel("Anderes Lebensmittel");
  await field.fill("Salami");
  await field.press("Enter");
  await expect(page.getByRole("region", { name: "Ausgewählt" })).toContainText("Salami");
});
