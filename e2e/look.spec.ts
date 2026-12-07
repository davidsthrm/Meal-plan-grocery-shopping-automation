import { test } from "@playwright/test";
import { resetLibrary } from "./fixtures";

// Not a test of behaviour: walks through the screens and saves pictures of them, to look at
// what was built. Run with `npm run e2e:look`.
test("screens @look @webkit", async ({ page }, info) => {
  const shot = async (name: string) =>
    page.screenshot({ path: `test-results/look/${info.project.name}-${name}.png`, fullPage: true });

  // Something to look at: the made-up cookbook of the tests. It is removed after the run.
  await resetLibrary();
  // Pages come in with a short fade. A picture taken in the middle of it would be pale.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Not a first visit: the page about the goals of a week would stand in front of the plan.
  await page.context().addCookies([
    {
      name: "ziele-gesehen",
      value: "1",
      url: `http://localhost:${process.env.E2E_PORT ?? 3100}`,
    },
  ]);
  await page.goto("/");
  await shot("1-login");
  await page.getByLabel("E-Mail").fill(process.env.E2E_EMAIL!);
  await page.getByLabel("Passwort").fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL("**/woche");
  await page.waitForLoadState("networkidle");
  await shot("2-woche");
  // A week that is still to come: ideas show, and a suggestion can be asked for.
  await page.goto("/woche?w=2027-03-01");
  await page.waitForLoadState("networkidle");
  await shot("2-woche-leer");
  const ask = page.getByRole("link", { name: /Was könnten wir kochen/ }).first();
  if (await ask.count()) {
    await ask.click();
    // A library with nothing left to suggest answers with nothing: then there is no picture.
    const answer = page.getByRole("group", { name: "Vorschlag" }).first();
    const answered = await answer.waitFor({ timeout: 5000 }).then(
      () => true,
      () => false,
    );
    if (answered) await shot("2-woche-vorschlag");
  }
  await page.goto("/woche/verlauf");
  await page.waitForLoadState("networkidle");
  await shot("2-wochen");
  // A planned week has a list for every shopping day, and the note has something on it.
  // One meal is typed in and has no recipe yet.
  await page.goto("/woche?w=2027-03-01");
  const typed = page.getByRole("link", { name: "Donnerstag Abend planen" });
  if (await typed.count()) {
    await typed.click();
    await page.getByLabel("Eigener Eintrag").fill("Lasagne nach Oma");
    await page.getByRole("button", { name: "Eintragen" }).click();
    await page.getByRole("link", { name: "← Wochenplan" }).click();
    await page.getByText("Noch kein Rezept vorhanden").first().waitFor();
  }
  const complete = page.getByRole("button", { name: "Plan vervollständigen" });
  if (await complete.count()) {
    await complete.click();
    await page.getByRole("button", { name: "Montag Mittag bearbeiten" }).waitFor();
  }
  await shot("2-woche-geplant");
  // Choosing a recipe for one meal: on a phone its own page, on an iPad the meal's pane.
  await page.goto("/woche/auswahl?w=2027-03-01&d=2027-03-04&m=dinner&modus=replace");
  await page.waitForLoadState("networkidle");
  await shot("2-auswahl");
  // The note is pulled down over the page that is open.
  await page.getByRole("link", { name: /^Merkzettel/ }).click();
  const note = page.getByRole("dialog", { name: "Merkzettel" });
  for (const text of ["Mehl", "Spülmittel", "Karotten"]) {
    if (await note.getByRole("button", { name: `${text} streichen` }).count()) continue;
    await note.getByLabel("Auf den Merkzettel schreiben").fill(text);
    await note.getByRole("button", { name: "Notieren" }).click();
    await note.getByRole("button", { name: `${text} auf den Einkaufszettel` }).waitFor();
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/look/${info.project.name}-2-merkzettel.png` });
  await note.getByRole("button", { name: "Zurückstecken" }).click();
  // The notes of the week next to each other, and one picked up: on a wide screen beside
  // them.
  await page.goto("/einkauf?w=2027-03-01");
  await page.waitForLoadState("networkidle");
  await shot("2-einkauf");
  const first = page
    .getByRole("list", { name: "Zettel" })
    .getByRole("link", { name: /^Supermarkt, Montag/ });
  if (await first.count()) {
    await first.click();
    await page.waitForURL(/zettel=/);
    // A few lines written by hand, so that the note and the view for the shop show some.
    const write = page.getByLabel("Auf den Zettel schreiben");
    for (const text of ["Milch", "Brot", "Tomaten"]) {
      await write.fill(text);
      await write.press("Enter");
      await page.getByRole("button", { name: new RegExp(`${text}: gekauft$`) }).waitFor();
    }
    await page.waitForTimeout(500);
    await shot("2-einkauf-zettel");
    // The same note for the shop, one line ticked.
    const shopping = page.getByRole("link", { name: "Jetzt einkaufen" });
    if (await shopping.count()) {
      await shopping.click();
      const view = page.getByRole("dialog", { name: /^Einkaufen: / });
      await view.getByRole("button").nth(1).click();
      // Ticked, it goes under "Gekauft" at the end a moment later.
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `test-results/look/${info.project.name}-2-einkaufen.png` });
      await view.getByRole("button", { pressed: true }).click();
      await view.getByRole("button", { name: "Fertig" }).first().click();
    }
  }
  // A saved plan, as the family reads it during the week.
  await page.goto("/woche?w=2027-03-01");
  const save = page.getByRole("button", { name: "Plan speichern" });
  if (await save.count()) {
    await save.click();
    await page.getByRole("button", { name: "Plan bearbeiten" }).waitFor();
  }
  await shot("2-woche-gespeichert");
  const edit = page.getByRole("button", { name: "Plan bearbeiten" });
  if (await edit.count()) await edit.click();
  await page.goto("/einstellungen");
  await page.waitForLoadState("networkidle");
  await shot("2-einstellungen");
  await page.goto("/favoriten");
  await page.waitForLoadState("networkidle");
  await shot("2-favoriten");
  await page.goto("/rezepte");
  await page.waitForLoadState("networkidle");
  await shot("2-entdecken");
  await page.getByPlaceholder("Titel oder Zutat").pressSequentially("la");
  await page
    .getByRole("region", { name: "Treffer beim Tippen" })
    .getByRole("listitem")
    .first()
    .waitFor();
  await shot("2-suche");
  await page.getByPlaceholder("Titel oder Zutat").fill("");
  // The first recipe on the page, and its photographed page opened if it has one.
  const recipe = page
    .locator(
      'main a[href^="/rezepte/"]:not([href$="/neu"]):not([href^="/rezepte/regal"]):not([href^="/rezepte/stichworte"])',
    )
    .first();
  if (await recipe.count()) {
    await recipe.click();
    await page.waitForURL(/\/rezepte\/[0-9a-f-]{36}$/);
    await page.waitForLoadState("networkidle");
    await shot("2-rezept");
    const edit = page.getByRole("link", { name: "Rezept ändern" });
    if (await edit.count()) {
      const recipeUrl = page.url();
      await edit.click();
      await page.getByRole("heading", { name: "Rezept ändern" }).waitFor();
      await shot("2-rezept-aendern");
      await page.goto(recipeUrl);
      await page.waitForLoadState("networkidle");
    }
    const photo = page.getByText("Originalfoto");
    if (await photo.count()) {
      await photo.click();
      // The picture is only fetched once it is shown.
      await page
        .locator("details img")
        .first()
        .evaluate((image: HTMLImageElement) => image.decode());
      await shot("2-rezept-foto");
    }
  }

  // A recipe with ingredients and steps: side by side on an iPad, and the view for cooking.
  await page.goto("/rezepte?q=kartoffelsuppe");
  await page
    .getByRole("link", { name: /Kartoffelsuppe/ })
    .first()
    .click();
  await page.waitForURL(/\/rezepte\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
  await shot("2-rezept-schritte");
  await page.getByRole("link", { name: "Kochen" }).click();
  const cooking = page.getByRole("dialog", { name: "Kochen: Kartoffelsuppe" });
  await cooking.getByRole("button", { name: "1 kg Kartoffeln" }).click();
  await cooking.getByRole("button", { name: "Erster Schritt" }).click();
  await cooking.getByRole("button", { name: "Weiter" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/look/${info.project.name}-2-kochen.png` });
  await cooking.getByRole("button", { name: "Fertig", exact: true }).first().click();

  await page.goto("/import/rezepte");
  await page.waitForLoadState("networkidle");
  await shot("2-alle-rezepte");
  // Two recipes ticked: the bar for them opens.
  const boxes = page.locator('input[name="rezept"]');
  if ((await boxes.count()) >= 2) {
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.locator(".selection-bar summary").click();
    // The bar rises and its fold opens: the picture is of where they come to rest.
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/look/${info.project.name}-2-regal-auswahl.png` });
  }
  const tagLink = page.locator('a[aria-label^="Stichworte ändern: "]').first();
  if (await tagLink.count()) {
    await page.goto((await tagLink.getAttribute("href"))!);
    await page.waitForLoadState("networkidle");
    await shot("2-regal-stichworte");
  }
  await page.goto("/rezepte/stichworte");
  await page.waitForLoadState("networkidle");
  await shot("2-stichworte");

  await page.goto("/rezepte/neu?art=text");
  await page.waitForLoadState("networkidle");
  await shot("2-rezept-text");

  await page.goto("/import");
  await shot("3-import");
  const batch = page
    .locator('a[href^="/import/"]:not([href*="pruefen"]):not([href*="vorschlaege"])')
    .first();
  if (await batch.count()) {
    await batch.click();
    await page.waitForLoadState("networkidle");
    await shot("4-stapel");
  }
  await page.goto("/import/pruefen");
  await page.waitForLoadState("networkidle");
  await shot("5-pruefen");
  await page.goto("/import/vorschlaege");
  await shot("6-vorschlaege");
});
