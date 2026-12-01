import { expect, test, type Page } from "@playwright/test";
import { closeFilters, onPhone, pickFilter, resetLibrary, signIn } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await resetLibrary();
  await signIn(page);
});

test("the library has a recipe of the day, themes and shelves to browse", async ({ page }) => {
  await page.goto("/rezepte");
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeVisible();
  await expect(page.getByText("20 Rezepte im Kochbuch")).toBeVisible();
  // Favourites and wishes have a page of their own, and recipes are added on the import's
  // page, which "+ Rezept" leads to.
  await expect(page.getByRole("region", { name: "Favoriten", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Möchte ich kochen" })).toHaveCount(0);
  await expect(
    page.getByRole("group", { name: "Auswahl" }).getByRole("link", { name: /^Favoriten/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Rezept hinzufügen", exact: true })).toHaveAttribute(
    "href",
    "/import",
  );

  // A recipe of the day to plan at once, on the iPad and the laptop, where the week is planned;
  // and a theme says what is behind it and how many.
  const planIt = page
    .getByRole("region", { name: "Heute entdecken" })
    .getByRole("link", { name: "Einplanen" });
  if (onPhone(page)) await expect(planIt).toBeHidden();
  else await expect(planIt).toBeVisible();
  // On an iPad and a laptop each theme is a choice or two under the filter's words.
  const themes = page.getByRole("region", { name: "Worauf habt ihr Lust?" });
  if (onPhone(page)) {
    const evening = themes.getByRole("link", { name: /Feierabendküche/ });
    await expect(evening).toContainText("Hauptgerichte in höchstens 30 Minuten");
    const count = (await evening.textContent())!.match(/(\d+)\s*$/)![1];
    await evening.click();
    await expect(page.getByRole("status")).toHaveText(`${count} Rezepte passen dazu`);
    await expect(page).toHaveURL(/kategorie=hauptgericht/);
  } else {
    await expect(themes).toBeHidden();
  }

  // A filter finds every recipe: the favourite Gemüse-Lasagne is among the main dishes, though
  // no shelf brings it up.
  await page.goto("/rezepte?kategorie=hauptgericht");
  await expect(page.getByRole("status")).toHaveText("15 Rezepte passen dazu");
  await expect(page.getByRole("link", { name: /Gemüse-Lasagne/ })).toBeVisible();

  // The filters say how many recipes each choice leaves, and stay open while choosing.
  const status = page.getByRole("status");
  await pickFilter(page, "Ernährung", /^Fisch 2$/);
  await expect(status).toHaveText("2 Rezepte passen dazu");
  await pickFilter(page, "Zeit", /^bis 20 Min\. 1$/);
  await expect(status).toHaveText("1 Rezept passt dazu");
  await closeFilters(page);
  await expect(page.getByRole("link", { name: /Lachs mit Currysahne/ })).toBeVisible();

  if (onPhone(page)) {
    // What is on stands above the list, each to take away with a tap.
    const active = page.getByRole("group", { name: "Aktive Filter" });
    await active.getByRole("link", { name: "bis 20 Min. entfernen" }).click();
    await expect(status).toHaveText("2 Rezepte passen dazu");
    await active.getByRole("link", { name: "Alle entfernen" }).click();
  } else {
    // The words say what is on themselves: there is no row of chips.
    await expect(page.getByRole("group", { name: "Aktive Filter" })).toBeHidden();
    const time = page.locator('details[data-word="Zeit"] > summary');
    await expect(time).toHaveText("Zeit: bis 20 Min.");
    await pickFilter(page, "Zeit", /^bis 20 Min\./);
    await expect(status).toHaveText("2 Rezepte passen dazu");
    await expect(time).toHaveText("Zeit");
    await closeFilters(page);
    await page.getByRole("link", { name: "Zurücksetzen", exact: true }).click();
  }
  await expect(page.getByRole("region", { name: "Heute entdecken" })).toBeVisible();

  // Nothing left: each filter that is on, left out, shows how many recipes come back.
  await page.goto("/rezepte?kost=fisch&kategorie=salat");
  await expect(page.getByRole("status")).toHaveText("Kein Rezept passt dazu.");
  await page.getByRole("link", { name: /^Ohne „Salat“: 2 Rezepte$/ }).click();
  await expect(page.getByRole("status")).toHaveText("2 Rezepte passen dazu");

  // A tag narrows the library down like everything else, and two tags mean both.
  await page.goto("/rezepte?tag=herbst");
  await expect(page.getByRole("status")).toHaveText("2 Rezepte passen dazu");
  // Groups beyond the questions asked first unfold with a tap on their line.
  await pickFilter(page, "Gericht", /^Reis & Getreide/);
  await closeFilters(page);
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
  await expect(page.getByRole("link", { name: /Pilzrisotto/ })).toBeVisible();
});

test("two filters tapped quickly one after the other are both on", async ({ page }) => {
  await page.goto("/rezepte?kategorie=hauptgericht");
  await expect(page.getByRole("status")).toHaveText("15 Rezepte passen dazu");
  // The second before the server has answered the first: it used to keep only the second.
  const fish = await pickFilter(page, "Ernährung", /^Fisch \d+$/);
  const quick = await pickFilter(page, "Zeit", /^bis 20 Min\. \d+$/);
  await expect(page).toHaveURL(/kost=fisch/);
  await expect(page).toHaveURL(/zeit=20/);
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  // On a wide screen the second word closed the first list: the word says what is on.
  if (onPhone(page)) await expect(fish).toHaveAttribute("aria-pressed", "true");
  else {
    await expect(page.locator('details[data-word="Ernährung"] > summary')).toHaveText(
      "Ernährung: Fisch",
    );
  }
  await closeFilters(page);
});

test.describe("on an iPad", () => {
  test.use({ viewport: { width: 810, height: 1080 } });

  test("the filter is words in the search row, each a short list at it @webkit", async ({
    page,
  }) => {
    test.skip(onPhone(page), "an iPad's width");
    await page.goto("/rezepte");
    const status = page.getByRole("status");
    // No "Filter" to open a panel or a sheet: the questions stand beside the field.
    await expect(page.getByRole("button", { name: /^Filter/ })).toBeHidden();
    const diet = page.locator('details[data-word="Ernährung"]');
    const dietWord = diet.locator(":scope > summary");
    await dietWord.click();
    const list = diet.locator(".filter-menu");
    await expect(list.getByRole("link").first()).toBeVisible();
    const box = (await list.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(810);

    // A tap beside it closes it and does nothing else; Escape closes it too.
    await page.mouse.click(780, 1050);
    await expect(list).toBeHidden();
    await expect(page).toHaveURL(/\/rezepte$/);
    await dietWord.click();
    await expect(list).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();

    // A tap ticks at once, the list stays open, and the word reads its answer, looking on.
    const veg = await pickFilter(page, "Ernährung", /^Vegetarisch/);
    await expect(veg).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/kost=vegetarisch/);
    await expect(status).toHaveText(/passen dazu$/);
    await expect(list).toBeVisible();
    await expect(dietWord).toHaveText("Ernährung: Vegetarisch");
    await expect(dietWord).toHaveClass(/chip-on/);

    // Another word closes the first; "Mehr" counts what is on under it.
    await pickFilter(page, "Art", /^Hauptgericht/);
    await expect(list).toBeHidden();
    await expect(page).toHaveURL(/kategorie=hauptgericht/);
    const more = page.locator('details[data-word="Mehr"] > summary');
    await expect(more).toHaveText("Mehr · 1");
    const art = page.locator('details[data-word="Mehr"] summary').filter({ hasText: /^Art/ });
    await expect(art).toContainText("Hauptgericht");
    await closeFilters(page);

    // "Zurücksetzen" at the end of the words takes everything away.
    await page.getByRole("link", { name: "Zurücksetzen", exact: true }).click();
    await expect(page).toHaveURL(/\/rezepte$/);
    await expect(dietWord).toHaveText("Ernährung");
    await expect(more).toHaveText("Mehr");
    await expect(page.getByRole("link", { name: "Zurücksetzen", exact: true })).toHaveCount(0);
  });
});

test("on a phone the filter is one sheet of questions, and Back closes it @webkit", async ({
  page,
}) => {
  test.skip(!onPhone(page), "a phone's screen");
  await page.goto("/rezepte?kategorie=hauptgericht");
  await page.getByRole("button", { name: "Filter, 1 an" }).click();
  const sheet = page.getByRole("dialog", { name: "Filter" });
  await sheet.waitFor();
  const line = (title: string) =>
    sheet.locator("summary").filter({ hasText: new RegExp(`^${title}`) });
  // Folded, each question is one line with its answer, and the whole sheet fits the screen.
  await expect(line("Art")).toContainText("Hauptgericht");
  await expect(line("Zeit")).toContainText("egal");
  await expect(line("Weitere Filter")).toContainText("Aufwand");
  await expect(sheet.getByRole("link", { name: /^Vegetarisch/ })).toBeHidden();
  expect(await sheet.evaluate((dialog) => dialog.scrollHeight <= dialog.clientHeight)).toBe(true);
  const show = sheet.getByRole("button", { name: /^\d+ Rezepte? anzeigen$/ });
  await expect(show).toBeInViewport();

  // A question unfolds in place, and a tap ticks at once; the button stays in view.
  const veg = await pickFilter(page, "Ernährung", /^Vegetarisch/);
  await expect(veg).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/kost=vegetarisch/);
  await expect(line("Ernährung")).toContainText("Vegetarisch");
  await pickFilter(page, "Gericht", /^Reis & Getreide/);
  await expect(show).toBeInViewport();
  await show.click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("group", { name: "Aktive Filter" })).toContainText("Vegetarisch");

  // A step back closes the sheet, as every other one, and keeps the filter.
  await page.getByRole("button", { name: "Filter, 3 an" }).click();
  await sheet.waitFor();
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/kost=vegetarisch/);

  // "Zurücksetzen" is in the sheet.
  await page.getByRole("button", { name: "Filter, 3 an" }).click();
  await sheet.getByRole("link", { name: "Zurücksetzen", exact: true }).click();
  await expect(page).toHaveURL(/\/rezepte$/);
  await expect(page.getByRole("button", { name: "Filter", exact: true })).toBeVisible();
});

test("the list under the search field changes with every letter", async ({ page }) => {
  await page.goto("/rezepte");
  const field = page.getByPlaceholder("Titel oder Zutat");
  const hits = page.getByRole("region", { name: "Treffer beim Tippen" });
  // Tapped first, as someone would: typing alone does not wait until the field can be seen,
  // and the page's content is in the document a moment before it is shown.
  await field.click();
  await field.pressSequentially("l");
  await expect(hits.getByRole("listitem").first()).toBeVisible();
  await expect(hits).toContainText("Lachs mit Currysahne");
  await expect(hits).toContainText("Linsen-Eintopf");

  await field.pressSequentially("ac");
  await expect(hits).toContainText("Lachs mit Currysahne");
  await expect(hits).not.toContainText("Linsen-Eintopf");

  // An ingredient is found as well, and a result opens its recipe.
  await field.fill("rindersteak");
  await hits.getByRole("link", { name: /Pfeffersteak/ }).click();
  await expect(page.getByRole("heading", { name: "Pfeffersteak" })).toBeVisible();
});

test("the search finds a title however it is spelled", async ({ page }) => {
  await page.goto("/rezepte");
  await page.getByPlaceholder("Titel oder Zutat").fill("kurbis");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("1 Rezept passt dazu");
  await expect(page.getByRole("link", { name: /Kürbisgnocchi/ })).toBeVisible();

  // A typing mistake still leads to the recipe.
  await page.getByPlaceholder("Titel oder Zutat").fill("lasange");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("link", { name: /Gemüse-Lasagne/ })).toBeVisible();

  // Two words: what has both is a result, what has one of them is offered as related.
  await page.getByPlaceholder("Titel oder Zutat").fill("lachs suppe");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("Kein Rezept passt dazu.");
  await expect(page.getByRole("region", { name: "Ähnliche Rezepte" })).toContainText(
    "Lachs mit Currysahne",
  );

  await page.getByPlaceholder("Titel oder Zutat").fill("xyz gibt es nicht");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("Kein Rezept passt dazu.");
});

test("a favourite is one tap and has a page of its own", async ({ page }) => {
  await page.goto("/rezepte?q=Pfeffersteak");
  await page.getByRole("link", { name: /Pfeffersteak/ }).click();
  const heart = page.getByRole("button", { name: "Favorit: Pfeffersteak" });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");

  // An old link to the favourites under "Entdecken" leads to their page.
  await page.goto("/rezepte?favoriten=1");
  await expect(page).toHaveURL(/\/favoriten/);
  await page.goto("/rezepte");

  // The favourites have a page of their own, sorted by what they are.
  await page
    .getByRole("navigation", { name: "Hauptbereiche" })
    .getByRole("link", { name: "Favoriten" })
    .click();
  await expect(page.getByRole("heading", { name: "Favoriten", level: 1 })).toBeVisible();
  await expect(page.getByText("2 Favoriten", { exact: true })).toBeVisible();
  const mains = page.getByRole("region", { name: "Hauptgericht" });
  await expect(mains).toContainText("Gemüse-Lasagne");
  await expect(mains).toContainText("Pfeffersteak");
  // The search there looks through the favourites only.
  await page.getByPlaceholder("Titel oder Zutat").fill("lachs");
  await page.getByPlaceholder("Titel oder Zutat").press("Enter");
  await expect(page.getByRole("status")).toHaveText("Kein Favorit passt dazu.");
});

test("the heart on a card makes a recipe a favourite without opening it", async ({ page }) => {
  await page.goto("/rezepte?q=Pfeffersteak");
  const heart = page.getByRole("button", { name: "Favorit: Pfeffersteak" });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\/rezepte\?q=Pfeffersteak/);

  await page.goto("/favoriten");
  const mains = page.getByRole("region", { name: "Hauptgericht" });
  await expect(mains).toContainText("Pfeffersteak");
  // Tapped again, it is no favourite any more.
  await page.getByRole("button", { name: "Favorit: Pfeffersteak" }).click();
  await expect(mains).not.toContainText("Pfeffersteak");
});

test("the cookbook page is folded away and shows the recipe's own part", async ({ page }) => {
  await page.goto("/rezepte?q=lasagne");
  await page.getByRole("link", { name: /Gemüse-Lasagne/ }).click();
  await expect(page.getByRole("heading", { name: "Zutaten" })).toBeVisible();
  const photo = page.getByAltText("Seite 1 von Gemüse-Lasagne");
  await expect(photo).toBeHidden();

  await page.getByText("Originalfoto").click();
  await expect(photo).toBeVisible();
  // What opens is the part cut out for this recipe, and it really loads.
  await expect(photo).toHaveAttribute("src", /crops\/lasagne\.jpg/);
  await expect
    .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "Ganze Seite ansehen" })).toHaveAttribute(
    "href",
    /pages\/0001\.jpg/,
  );

  // A recipe without a part of its own shows the page.
  await page.goto("/rezepte?q=spätzle");
  await page.getByRole("link", { name: /Käsespätzle/ }).click();
  await page.getByText("Originalfoto").click();
  await expect(page.getByAltText("Seite 1 von Käsespätzle")).toHaveAttribute(
    "src",
    /pages\/0001\.jpg/,
  );
  await expect(page.getByRole("link", { name: "In voller Größe ansehen" })).toBeVisible();
});

test("the stepper scales the ingredients, the amounts in the steps and the cooking view", async ({
  page,
}) => {
  await page.goto("/rezepte?q=kartoffelsuppe");
  await page.getByRole("link", { name: /Kartoffelsuppe/ }).click();
  const amount = page.getByRole("group", { name: "Menge" });
  const ingredients = page.getByRole("region", { name: "Zutaten" });
  const steps = page.locator("#arbeitsschritte");
  await expect(amount).toContainText("4 Personen");
  await expect(ingredients).toContainText("1 kg");

  await amount.getByRole("button", { name: "Mehr" }).click();
  await amount.getByRole("button", { name: "Mehr" }).click();
  await expect(amount).toContainText("6 Personen");
  await expect(ingredients).toContainText("1,5 kg");
  await expect(ingredients).toContainText("150 ml");
  await page.getByText("Arbeitsschritte · 3").click();
  await expect(steps).toContainText("3 Karotten und die Kartoffeln");
  await expect(steps).toContainText("150 ml Sahne");
  // A time is no amount.
  await expect(steps).toContainText("20 Minuten weich kochen");
  await expect(steps).toContainText("Mengen für 6 Personen");

  // The steps as printed, one tap away.
  await steps.getByRole("button", { name: "Wie gedruckt zeigen" }).click();
  await expect(steps).toContainText("2 Karotten und die Kartoffeln");
  await expect(steps).toContainText("100 ml Sahne");
  await steps.getByRole("button", { name: "Umgerechnet zeigen" }).click();
  await expect(steps).toContainText("150 ml Sahne");

  // The number is kept in the address: a reload finds it again.
  await expect(page).toHaveURL(/portionen=6/);
  await page.reload();
  await expect(amount).toContainText("6 Personen");

  await page.getByRole("link", { name: "Kochen" }).click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  await expect(cooking).toContainText("6 Personen");
  await expect(cooking).toContainText("150 ml");
  await expect(cooking).toContainText("3 Karotten");
});

test("the cooking view has its own buttons, not the recipe page's", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's screen");
  await page.goto("/rezepte?q=kartoffelsuppe");
  await page.getByRole("link", { name: /Kartoffelsuppe/ }).click();
  await page.getByRole("link", { name: "Kochen" }).click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  await cooking.getByRole("button", { name: "Erster Schritt" }).click();
  // It grew to 199px with the row of the recipe page's buttons, and its steps' to 15px.
  const done = cooking.getByRole("button", { name: "Fertig", exact: true });
  expect((await done.boundingBox())!.width).toBeLessThan(100);
  await expect(cooking.getByRole("button", { name: "Weiter" })).toHaveCSS("font-size", "19px");
});

test("the cooking view's buttons stand at the screen's foot, above the steps' times @webkit", async ({
  page,
}) => {
  const { cooking } = await cookSoup(page);
  const height = page.viewportSize()!.height;
  const foot = cooking.locator(".cook-foot");
  // The foot reaches the screen's edge: with the view's padding as well, the buttons stood
  // 80 points above it on an iPhone and the steps scrolled on beneath them.
  await expect
    .poll(async () => (await foot.boundingBox())!.y + (await foot.boundingBox())!.height)
    .toBeCloseTo(height, 0);
  // A time in a step scrolled behind the foot lies under it, not over the buttons.
  const time = cooking.getByRole("button", { name: "Timer 20 Minuten starten" });
  const box = (await foot.boundingBox())!;
  await time.evaluate((element, top) => {
    const scroller = element.closest("dialog")!;
    scroller.scrollTop += element.getBoundingClientRect().top - top - 4;
  }, box.y + 20);
  const at = (await time.boundingBox())!;
  // A screen tall enough for the whole recipe has nothing behind its foot.
  test.skip(at.y + at.height / 2 < box.y, "the recipe fits the screen");
  const above = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest(".cook-time, .cook-foot")?.className,
    [at.x + at.width / 2, at.y + at.height / 2],
  );
  expect(above).toContain("cook-foot");
});

/** The cooking view of the Kartoffelsuppe, whose second step cooks "20 Minuten". */
async function cookSoup(page: Page) {
  await page.goto("/rezepte?q=kartoffelsuppe");
  await page.getByRole("link", { name: /Kartoffelsuppe/ }).click();
  await page.getByRole("link", { name: "Kochen" }).click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  return { cooking, timers: cooking.getByRole("list", { name: "Timer" }) };
}

test("a time in a step starts a timer at the foot, which stays from step to step @webkit", async ({
  page,
}) => {
  await page.clock.install();
  const { cooking, timers } = await cookSoup(page);
  await expect(timers).toHaveCount(0);
  const time = cooking.getByRole("button", { name: "Timer 20 Minuten starten" });
  await expect(time).toHaveText("20 Minuten");
  await time.click();
  await expect(timers).toContainText("Schritt 2");
  await expect(timers.getByRole("timer")).toHaveText("20:00");
  // A second tap starts no second timer.
  await time.click();
  await expect(timers.getByRole("listitem")).toHaveCount(1);
  await page.clock.runFor("01:05");
  await expect(timers.getByRole("timer")).toHaveText("18:55");

  // As wide as it is, just above the buttons at the foot: at the top it pushed the steps down
  // each time one started (1 December 2026).
  const chip = (await timers.getByRole("listitem").boundingBox())!;
  expect(chip.width).toBeLessThan(250);
  const back = (await cooking.getByRole("button", { name: "Zurück" }).boundingBox())!;
  expect(chip.y + chip.height).toBeLessThanOrEqual(back.y);
  expect(back.y - (chip.y + chip.height)).toBeLessThan(40);

  await cooking.getByRole("button", { name: "Erster Schritt" }).click();
  await cooking.getByRole("button", { name: "Weiter" }).click();
  await cooking.getByRole("button", { name: "Weiter" }).click();
  await expect(cooking.getByRole("button", { name: "Fertig gekocht" })).toBeVisible();
  await expect(timers).toContainText("Schritt 2");
  await expect(timers.getByRole("timer")).toBeInViewport();

  await cooking.getByRole("button", { name: "Timer Schritt 2 stoppen" }).click();
  await expect(timers).toHaveCount(0);
});

test("a timer that has ended rings until it is tapped @webkit", async ({ page }) => {
  await page.clock.install();
  const { cooking, timers } = await cookSoup(page);
  await cooking.getByRole("button", { name: "Timer 20 Minuten starten" }).click();
  await expect(timers.getByRole("timer")).toHaveText("20:00");
  // The phone slept: the time left is read from the clock, not counted down.
  await page.clock.fastForward("20:00");
  await expect(timers.getByRole("timer")).toHaveText("0:00");
  await expect(timers.getByRole("listitem")).toHaveAttribute("data-done", "true");
  await cooking
    .getByRole("button", { name: "Timer Schritt 2 ist abgelaufen, ausschalten" })
    .click();
  await expect(timers).toHaveCount(0);
});

test("closing the cooking view while a timer runs asks first @webkit", async ({ page }) => {
  const { cooking, timers } = await cookSoup(page);
  // A real button: Tab reaches it, Return starts it.
  await cooking.getByRole("button", { name: "Timer 20 Minuten starten" }).focus();
  await page.keyboard.press("Enter");
  await expect(timers).toContainText("Schritt 2");

  await cooking.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(cooking).toContainText("Der Timer endet beim Schließen.");
  await cooking.getByRole("button", { name: "Weiterkochen" }).click();
  await expect(cooking).toBeVisible();
  await expect(timers).toContainText("Schritt 2");

  await cooking.getByRole("button", { name: "Fertig", exact: true }).click();
  await cooking.getByRole("button", { name: "Schließen" }).click();
  await expect(cooking).toBeHidden();
  // Opened again, the timer has ended with it.
  await page.getByRole("link", { name: "Kochen" }).click();
  await expect(cooking).toBeVisible();
  await expect(timers).toHaveCount(0);
});

test("the Arbeitsschritte are folded away, and a recipe without any says so", async ({ page }) => {
  await page.goto("/rezepte?q=risotto");
  await page.getByRole("link", { name: /Pilzrisotto/ }).click();
  const first = page.getByText("Pilze putzen und in Scheiben schneiden.");
  await expect(first).toBeHidden();
  await page.getByText("Arbeitsschritte · 3").click();
  await expect(first).toBeVisible();

  await page.goto("/rezepte?q=spätzle");
  await page.getByRole("link", { name: /Käsespätzle/ }).click();
  await expect(page.getByText("Keine Arbeitsschritte vorhanden.")).toBeVisible();
});

test("steps read with a doubt are checked against the photo and taken over", async ({ page }) => {
  test.skip(onPhone(page), "checking is the iPad's and the laptop's");
  await page.goto("/import");
  await page.getByRole("link", { name: /1 Rezept mit unsicheren Arbeitsschritten/ }).click();
  await expect(page.getByRole("heading", { name: "Arbeitsschritte prüfen" })).toBeVisible();
  await expect(page.getByText("Schritt 2: Die Garzeit ist verwischt.")).toBeVisible();

  const steps = page.getByLabel("Arbeitsschritte, einer pro Zeile");
  await steps.fill("Linsen waschen.\nEtwa 30 Minuten köcheln lassen.");
  await page.getByRole("button", { name: "Stimmt so, übernehmen" }).click();
  await expect(page.getByText("Alle Arbeitsschritte sind geprüft.")).toBeVisible();

  await page.goto("/rezepte?q=linsen");
  await page.getByRole("link", { name: /Linsen-Eintopf/ }).click();
  await expect(page.getByText("nicht ganz sicher gelesen")).toHaveCount(0);
  await page.getByText("Arbeitsschritte · 2").click();
  await expect(page.getByText("Etwa 30 Minuten köcheln lassen.")).toBeVisible();
});

test("the Arbeitsschritte are changed on the recipe's page, and emptied mean none", async ({
  page,
}) => {
  await page.goto("/rezepte?q=risotto");
  await page.getByRole("link", { name: /Pilzrisotto/ }).click();
  await page.getByText("Arbeitsschritte · 3").click();
  await page.getByRole("link", { name: "Arbeitsschritte ändern" }).click();
  const field = page.getByLabel("Arbeitsschritte, einer pro Zeile");
  await expect(field).toHaveValue(/^Pilze putzen/);
  await field.fill("Pilze putzen.\nReis rühren.");
  await page.getByRole("button", { name: "Speichern" }).click();
  // Saved, the steps stand open as they are now.
  await expect(page.getByText("Reis rühren.")).toBeVisible();
  await expect(page.getByText("Arbeitsschritte · 2")).toBeVisible();
  // The way back still leads where the recipe was opened from.
  await expect(page.getByRole("link", { name: "← Entdecken" })).toBeVisible();

  await page.getByRole("link", { name: "Arbeitsschritte ändern" }).click();
  await page.getByLabel("Arbeitsschritte, einer pro Zeile").fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Keine Arbeitsschritte vorhanden.")).toBeVisible();

  // A recipe without steps gets them where it says it has none.
  await page.getByRole("link", { name: "Eintragen" }).click();
  await page.getByLabel("Arbeitsschritte, einer pro Zeile").fill("Reis kochen.");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Reis kochen.")).toBeVisible();
});

test("steps that are not on the photo are put away with one tap", async ({ page }) => {
  test.skip(onPhone(page), "checking is the iPad's and the laptop's");
  await page.goto("/import/pruefen/schritte");
  await page.getByRole("button", { name: "Keine Arbeitsschritte" }).click();
  await expect(page.getByText("Alle Arbeitsschritte sind geprüft.")).toBeVisible();

  await page.goto("/rezepte?q=linsen");
  await page.getByRole("link", { name: /Linsen-Eintopf/ }).click();
  await expect(page.getByText("Keine Arbeitsschritte vorhanden.")).toBeVisible();
});

test("the season page shows what is harvested and the recipes made with it", async ({ page }) => {
  await page.goto("/rezepte");
  await page.getByRole("link", { name: /Saison im / }).click();
  await expect(page.getByRole("heading", { name: "Was hat gerade Saison?" })).toBeVisible();
  // A month ahead is one tap away, and the way back too.
  const months = page.getByRole("navigation", { name: "Monat" });
  await months.getByRole("link").last().click();
  await expect(page.getByRole("heading", { name: /^Saison im / })).toBeVisible();
  await page.getByRole("link", { name: /^Zurück zum / }).click();
  await expect(page.getByRole("heading", { name: "Was hat gerade Saison?" })).toBeVisible();

  // In a month with pumpkins, the made-up Kürbisgnocchi are made with them. They open under
  // the pumpkin, where it was tapped: the page jumped to its top for them.
  await page.goto("/rezepte/saison?monat=10");
  const row = page.getByRole("link", { name: /^Kürbis / });
  await row.scrollIntoViewIfNeeded();
  const before = (await row.boundingBox())!.y;
  await row.click();
  const pumpkin = page.getByRole("region", { name: "Rezepte mit Kürbis" });
  await expect(pumpkin.getByRole("link", { name: /Kürbisgnocchi/ })).toBeVisible();
  await expect(page).toHaveURL(/zutat=kuerbis/);
  expect(Math.abs((await row.boundingBox())!.y - before)).toBeLessThan(2);
  expect((await pumpkin.boundingBox())!.y).toBeGreaterThan(before);

  // The way back is the app's way back, the page coming in from the left.
  await page.getByRole("link", { name: "← Entdecken" }).click();
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeVisible();
});

test("a phone held across asks to be turned upright", async ({ page, isMobile }) => {
  test.skip(!isMobile, "only a phone");
  await page.goto("/rezepte");
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByText("Bitte das Handy hochkant halten.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Entdecken" })).toBeVisible();
});

test("the Regal is a shelf of cookbooks, and a recipe leads back to the open book", async ({
  page,
}) => {
  await page.goto("/rezepte");
  await page
    .getByRole("navigation", { name: "Ansicht" })
    .getByRole("link", { name: "Regal" })
    .click();
  const shelf = page.getByRole("navigation", { name: "Kochbücher und Hefte" });
  await shelf.getByRole("link", { name: /^Zweites Buch, 0 von 9 gekocht$/ }).click();
  await expect(page).toHaveURL(/\/rezepte\/regal\?buch=Zweites\+Buch$/);
  const book = page.getByRole("region", { name: "Zweites Buch" });
  await expect(book).toContainText("0 von 9 gekocht");
  await book
    .getByRole("region", { name: "Noch nie gekocht" })
    .getByRole("link", { name: /Forelle Müllerin/ })
    .click();
  await expect(page.getByRole("heading", { name: "Forelle Müllerin" })).toBeVisible();
  await page.getByRole("link", { name: "← Regal" }).click();
  await expect(page).toHaveURL(/\/rezepte\/regal\?buch=Zweites\+Buch$/);
  await expect(page.getByRole("heading", { name: "Zweites Buch" })).toBeVisible();
});

test("the switch between Entdecken and Regal stays where it is", async ({ page }) => {
  const views = page.getByRole("navigation", { name: "Ansicht" });
  // Where it stands once the page has come in.
  const settled = async () => {
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== "running"),
    );
    return (await views.boundingBox())!.y;
  };
  await page.goto("/rezepte");
  const discover = await settled();
  await views.getByRole("link", { name: "Regal" }).click();
  await expect(page).toHaveURL(/\/rezepte\/regal/);
  // It jumped by about 25px: Entdecken has a line above it the Regal did not.
  await expect(page.getByText(/^\d+ Rezepte im Kochbuch$/)).toBeVisible();
  expect(Math.abs((await settled()) - discover)).toBeLessThan(1);
});

test("a category is a tab of its own, and its recipes lead back to it", async ({ page }) => {
  await page.goto("/rezepte");
  const tabs = page.getByRole("navigation", { name: "Kategorien" });
  await expect(tabs.getByRole("link", { name: "Für euch" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await tabs.getByRole("link", { name: "Hauptgericht" }).click();
  await expect(page).toHaveURL(/\/rezepte\?art=hauptgericht$/);
  await expect(tabs.getByRole("link", { name: "Hauptgericht" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // Only Für euch has the row of what there is to do besides browsing.
  await expect(page.getByRole("navigation", { name: "Mehr entdecken" })).toHaveCount(0);
  const day = page.getByRole("region", { name: "Heute entdecken" });
  const title = (await day.getByRole("heading").textContent())!;
  await day.getByRole("heading").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.getByRole("link", { name: "← Entdecken" }).click();
  await expect(page).toHaveURL(/\/rezepte\?art=hauptgericht$/);
});

test("the recipe stack keeps a recipe as a wish, and Zurück takes it back", async ({ page }) => {
  await page.goto("/rezepte");
  await page
    .getByRole("navigation", { name: "Mehr entdecken" })
    .getByRole("link", { name: /Rezept-Stapel/ })
    .click();
  await expect(page.getByRole("heading", { name: "Rezept-Stapel" })).toBeVisible();
  const card = page.locator('.stack-card[data-depth="0"]');
  const first = (await card.getByRole("heading").textContent())!;
  await page.getByRole("button", { name: "Vormerken" }).click();
  await expect(page.getByText(/· 1 vorgemerkt/)).toBeVisible();
  await expect(card.getByRole("heading")).not.toHaveText(first);

  // Taken back: the card is on top again and no wish is left.
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(card.getByRole("heading")).toHaveText(first);
  await expect(page.getByText(/· 0 vorgemerkt/)).toBeVisible();

  // Kept for good: it is a wish on Favoriten and out of the stack when it is dealt anew.
  await page.getByRole("button", { name: "Vormerken" }).click();
  await expect(page.getByText(/· 1 vorgemerkt/)).toBeVisible();
  await page.waitForTimeout(500);
  await page.goto("/favoriten");
  await expect(page.getByRole("link", { name: new RegExp(first) }).first()).toBeVisible();
  await page.goto("/rezepte/stapel");
  await expect(card.getByRole("heading")).not.toHaveText(first);

  // Put aside: it stays out of the stack.
  const second = (await card.getByRole("heading").textContent())!;
  await page.getByRole("button", { name: "Nicht jetzt" }).click();
  await expect(card.getByRole("heading")).not.toHaveText(second);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator(".stack-card h2", { hasText: second })).toHaveCount(0);
});

test("Was ist noch da? lists recipes for what is left, and the way back keeps it", async ({
  page,
}) => {
  await page.goto("/rezepte/zutaten");
  const field = page.getByLabel("Zutat suchen");
  await field.fill("kartof");
  await field.press("Enter");
  await field.fill("karott");
  await field.press("Enter");
  const there = page.getByRole("group", { name: "Ist noch da" });
  await expect(there.getByRole("button", { name: "Kartoffeln entfernen" })).toBeVisible();
  await expect(there.getByRole("button", { name: "Karotten entfernen" })).toBeVisible();
  const soup = page.getByRole("link", { name: /Kartoffelsuppe/ });
  await expect(soup).toContainText("2 von");
  await soup.click();
  await expect(page.getByRole("heading", { name: "Kartoffelsuppe" })).toBeVisible();
  await page.getByRole("link", { name: "← Was ist noch da?" }).click();
  await expect(page).toHaveURL(/z=Kartoffeln&z=Karotten/);
  await expect(there.getByRole("button", { name: "Karotten entfernen" })).toBeVisible();
});

test("the roulette says what it needs when no recipe has a main ingredient and a cuisine", async ({
  page,
}) => {
  await page.goto("/rezepte/roulette");
  await expect(page.getByRole("heading", { name: "Rezept-Roulette" })).toBeVisible();
  await expect(
    page.getByText(
      "Für das Roulette brauchen die Rezepte Stichworte zu Hauptzutat, Küche und Aufwand.",
    ),
  ).toBeVisible();
});

test("a choice made on a category's tab stays inside the category", async ({ page }) => {
  await page.goto("/rezepte?art=hauptgericht");
  // The line says how many main dishes it leaves, and the list is that long.
  const line = await pickFilter(page, "Ernährung", /^Vegetarisch/);
  const count = (await line.textContent())!.match(/(\d+)\s*$/)![1];
  await closeFilters(page);
  await expect(page).toHaveURL(/kategorie=hauptgericht/);
  await expect(page).toHaveURL(/kost=vegetarisch/);
  await expect(page.getByRole("status")).toHaveText(new RegExp(`^${count} Rezepte? pass`));
});
