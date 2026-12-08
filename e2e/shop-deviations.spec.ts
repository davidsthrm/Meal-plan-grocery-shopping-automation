import { expect, test, type Page } from "@playwright/test";
import { planAsExtra, resetHousehold, resetLibrary, signIn } from "./fixtures";
import { onePane, sheet, tile } from "./helpers";

// A week far enough ahead that every errand of it is still to come.
const WEEK = "2027-03-01";
const MONDAY = "Supermarkt, Montag, 1. März";
const TUESDAY = "Supermarkt, Dienstag, 2. März";
const FRIDAY = "Supermarkt, Freitag, 5. März";
const DRUGSTORE = "dm, Samstag, 6. März";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
  await onePane(page);
});

/** Writes lines onto Monday's note, as the household does before it goes. */
async function write(page: Page, ...lines: string[]) {
  const field = page.getByLabel("Auf den Zettel schreiben");
  for (const line of lines) {
    await field.fill(line);
    await field.press("Enter");
    // A number in front is how many: "4 Ingwer-Shots" reads "4x Ingwer-Shots".
    await expect(sheet(page, MONDAY)).toContainText(line.replace(/^\d+ /, ""));
  }
}

/** What "Einkauf erledigt" asks while lines are open: "3 Einträge sind noch offen". */
const asked = (page: Page) => page.getByRole("dialog", { name: /noch offen$/ });

test("the Monday errand closes with what was not bought, and the eggs go to Tuesday", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Two cakes for an invitation: eggs, butter, lemons, bought on the week's first errand.
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "4 Ingwer-Shots", "6 Ensinger Sport");

  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  const row = (text: string | RegExp) => shop.getByRole("listitem").filter({ hasText: text });
  // A line still to buy has its bin. Once the server has a removal, the line is listed again
  // under "Nicht gekaufte Einträge": counting every row with its name raced the server.
  const bin = (name: string) => shop.getByRole("button", { name: `${name} entfernen` });

  // The ginger shots are not needed after all: the bin, and nothing asks.
  await bin("Ingwer-Shots").click();
  await expect(bin("Ingwer-Shots")).toHaveCount(0);
  // Taken back from the bar at the foot, and removed again.
  await page.getByRole("status").getByRole("button", { name: "Widerrufen" }).click();
  await expect(bin("Ingwer-Shots")).toHaveCount(1);
  await bin("Ingwer-Shots").click();
  await expect(bin("Ingwer-Shots")).toHaveCount(0);

  // Three bottles of six, and the rest not bought.
  await row("Ensinger Sport")
    .getByRole("button", { name: "Ensinger Sport: Menge oder Produkt ändern" })
    .click();
  const edit = page.getByRole("dialog", { name: "Ensinger Sport" });
  for (let time = 0; time < 3; time++) await edit.getByRole("button", { name: "Weniger" }).click();
  await expect(edit).toContainText("Es fehlen noch 3 Stück Ensinger Sport.");
  await edit.getByRole("button", { name: "Rest verwerfen" }).click();
  // Bought in part, it goes under "Gekauft"; the rest is among what was not bought.
  await expect(
    shop
      .getByRole("region", { name: "Gekauft", exact: true })
      .getByRole("listitem")
      .filter({ hasText: "3 von 6 Stück · Rest nicht gekauft" }),
  ).toHaveCount(1);

  // The eggs are sold out: bought on Tuesday instead, the shop stays.
  await row("Eier").getByRole("button", { name: "Eier verschieben" }).click();
  const move = page.getByRole("dialog", { name: "Eier verschieben" });
  await move.getByRole("button", { name: "Di 2." }).click();
  await move.getByRole("button", { name: "Eier auf Di 2." }).click();
  await expect(row(/^Eier/)).toContainText("→ Di 2.");

  // Everything else is in the trolley.
  await shop.getByRole("button", { name: "Einkauf erledigt" }).click();
  await asked(page).getByRole("button", { name: "Alles gekauft" }).click();
  await shop.getByRole("button", { name: "Fertig" }).first().click();

  // Read again from the server: done, with what was not bought, and where the eggs went.
  await page.reload();
  const monday = sheet(page, MONDAY);
  await expect(monday.getByRole("status")).toContainText("Erledigt");
  await expect(monday.getByRole("status")).toContainText("2 Einträge nicht gekauft");
  const notBought = monday.getByRole("region", { name: "Nicht gekaufte Einträge" });
  await expect(notBought).toContainText("Ingwer-Shots");
  await expect(notBought).toContainText("Ensinger Sport · 3 Stück");
  await expect(notBought).not.toContainText("Eier");
  await expect(monday.getByRole("region", { name: "Verschoben" })).toContainText("Eier→ Di 2.");

  await page.getByRole("link", { name: "← Alle Zettel" }).click();
  await expect(tile(page, MONDAY)).toHaveAccessibleName(/: erledigt$/);
  // Small under "Erledigt": no lines and no counts, those are on the note.
  await expect(tile(page, MONDAY)).not.toContainText("nicht gekauft");
  await expect(tile(page, TUESDAY)).toContainText("Eier");

  // Put back on the note, the shots open the errand again.
  await tile(page, MONDAY).click();
  await notBought.getByRole("button", { name: "Wieder aufnehmen" }).first().click();
  await page.reload();
  await expect(sheet(page, MONDAY).getByRole("status")).toHaveCount(0);
});

test("the rest of a typed line moved to Tuesday keeps its unit", async ({ page }) => {
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "500 g Lakritzschnecken");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  await shop.getByRole("button", { name: "Lakritzschnecken: Menge oder Produkt ändern" }).click();
  const edit = page.getByRole("dialog", { name: "Lakritzschnecken" });
  await edit.getByLabel("Menge von Lakritzschnecken").fill("200");
  await expect(edit).toContainText("Es fehlen noch 300 g Lakritzschnecken.");
  await edit.getByRole("button", { name: "Rest verschieben" }).click();
  const move = page.getByRole("dialog", { name: "Rest: 300 g Lakritzschnecken" });
  await move.getByRole("button", { name: "Di 2.", exact: true }).click();
  await move.getByRole("button", { name: "Rest auf Di 2." }).click();
  await expect(
    shop.getByRole("region", { name: "Gekauft", exact: true }).getByRole("listitem"),
  ).toContainText("Rest → Di 2.");

  // On Tuesday's note the rest is weighed: it read "300x Lakritzschnecken" (November 2026).
  await expect(async () => {
    await page.goto(`/einkauf?w=${WEEK}&zettel=2027-03-02.supermarket`);
    await expect(sheet(page, TUESDAY)).toContainText("300 g Lakritzschnecken", { timeout: 2000 });
  }).toPass();
});

test("a swipe buys a line or removes it, and holding it is a slow tap", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Geschenkpapier", "Kerzen");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  const row = (text: string) => shop.getByRole("listitem").filter({ hasText: text });

  const swipe = async (text: string, by: number) => {
    const box = (await row(text).boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step++) {
      await page.mouse.move(box.x + box.width / 2 + (by * step) / 8, y);
    }
    await page.mouse.up();
  };

  await swipe("Geschenkpapier", 260);
  // Bought, it goes under "Gekauft" a moment later. The next swipe waits for that, or the
  // rows would move under the finger.
  await expect(
    shop
      .getByRole("region", { name: "Gekauft", exact: true })
      .getByRole("button", { name: "Geschenkpapier", pressed: true }),
  ).toHaveCount(1);
  await swipe("Kerzen", -260);
  // Removed, it is no longer to buy, and once the server has it, it is among what was not
  // bought. Counting every row named "Kerzen" failed whenever the server was quicker than
  // the check (November 2026).
  await expect(shop.getByRole("button", { name: "Kerzen entfernen" })).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Kerzen entfernt");
  await expect(shop.getByRole("region", { name: "Nicht gekaufte Einträge" })).toContainText(
    "Kerzen",
  );

  // A finger held still opens no menu: the three signs beside the row do what it did
  // (29 November 2026). Lifted, it was a tap, and buys the row.
  const eggs = (await row("Eier").boundingBox())!;
  await page.mouse.move(eggs.x + 40, eggs.y + eggs.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(
    shop.getByRole("button", { name: "20x Eier", exact: true, pressed: true }),
  ).toHaveCount(1);
});

test("the shop's pen takes a part of a kilo as it is typed", async ({ page }) => {
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "2 kg Lakritzschnecken");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  await shop.getByRole("button", { name: "Lakritzschnecken: Menge oder Produkt ändern" }).click();
  const edit = page.getByRole("dialog", { name: "Lakritzschnecken" });
  const amount = edit.getByLabel("Menge von Lakritzschnecken");
  // Read at every key, "1," was 1 and "1,5" became 15 (audit, 24 November 2026).
  await amount.fill("");
  await amount.pressSequentially("1,5");
  await expect(amount).toHaveValue("1,5");
  await expect(edit).toContainText("Es fehlen noch 500 g Lakritzschnecken.");
  await edit.getByRole("button", { name: "Rest verschieben" }).click();
  await expect(page.getByRole("dialog", { name: "Rest: 500 g Lakritzschnecken" })).toBeVisible();
});

test("a swipe that buys a line says so, to take it back", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Geschenkpapier");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  const row = (text: string) => shop.getByRole("listitem").filter({ hasText: text });
  const box = (await row("Geschenkpapier").boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(box.x + box.width / 2 + (260 * step) / 8, y);
  }
  await page.mouse.up();
  const bar = page.getByRole("status").filter({ hasText: "Geschenkpapier gekauft" });
  await bar.getByRole("button", { name: "Widerrufen" }).click();
  await expect(
    shop.getByRole("button", { name: "Geschenkpapier", exact: true, pressed: false }),
  ).toBeVisible();
});

test("Widerrufen stands clear of the shop view's button at its foot @webkit", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Geschenkpapier");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  await shop.getByRole("button", { name: "Geschenkpapier entfernen" }).click();
  const bar = page.getByRole("status").filter({ hasText: "Widerrufen" });
  await expect(bar).toBeVisible();
  // At the end of the list the button lies at the foot of the screen, where the bar is.
  await shop.evaluate((view) => view.scrollTo(0, view.scrollHeight));
  const foot = shop.getByRole("button", { name: "Einkauf erledigt" });
  await expect(foot).toBeInViewport();
  const barBox = (await bar.boundingBox())!;
  const footBox = (await foot.boundingBox())!;
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(footBox.y);
});

test("Einkauf erledigt asks about what is open, and what the shop did not have goes to Friday", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Geschenkpapier", "Kerzen", "Servietten", "Luftballons");
  await page.getByRole("link", { name: "Jetzt einkaufen" }).click();
  const shop = page.getByRole("dialog", { name: /^Einkaufen/ });
  const line = (name: string, pressed: boolean) =>
    shop.getByRole("button", { name, exact: true, pressed });
  const bar = (text: string) => page.getByRole("status").filter({ hasText: text });
  const others = ["Kerzen", "Servietten", "Luftballons"];
  await line("Geschenkpapier", false).click();
  await expect(line("Geschenkpapier", true)).toHaveCount(1);

  // Three lines are open: it asks, and names them. Closed, nothing has happened.
  await shop.getByRole("button", { name: "Einkauf erledigt" }).click();
  await expect(asked(page)).toHaveAccessibleName("3 Einträge sind noch offen");
  for (const name of others) await expect(asked(page)).toContainText(name);
  await asked(page).getByRole("button", { name: "Abbrechen" }).click();
  await expect(asked(page)).toHaveCount(0);
  for (const name of others) await expect(line(name, false)).toHaveCount(1);

  // "Alles gekauft" is what the button did: every open line bought, and the bar takes it back.
  await shop.getByRole("button", { name: "Einkauf erledigt" }).click();
  await asked(page).getByRole("button", { name: "Alles gekauft" }).click();
  for (const name of others) await expect(line(name, true)).toHaveCount(1);
  await bar("3 Einträge als gekauft").getByRole("button", { name: "Widerrufen" }).click();
  for (const name of others) await expect(line(name, false)).toHaveCount(1);

  // "Nicht bekommen": each goes to the next errand that sells it, and back from the bar.
  await shop.getByRole("button", { name: "Einkauf erledigt" }).click();
  await asked(page).getByRole("button", { name: "Nicht bekommen" }).click();
  const row = (name: string) => shop.getByRole("listitem").filter({ hasText: name });
  // Once the server has it, the row is under "Verschoben": `first` while both are there.
  for (const name of others) await expect(row(name).first()).toContainText("→ Fr 5.");
  await bar("3 Einträge zum nächsten Einkauf").getByRole("button", { name: "Widerrufen" }).click();
  for (const name of others) {
    await expect(line(name, false)).toHaveCount(1, { timeout: 20_000 });
  }

  // Once more, and the errand is done: the lines are on Friday's note.
  await shop.getByRole("button", { name: "Einkauf erledigt" }).click();
  await asked(page).getByRole("button", { name: "Nicht bekommen" }).click();
  for (const name of others) await expect(row(name).first()).toContainText("→ Fr 5.");
  await shop.getByRole("button", { name: "Fertig" }).first().click();
  const monday = sheet(page, MONDAY);
  await expect(async () => {
    await page.reload();
    await expect(monday.getByRole("status")).toContainText("Erledigt", { timeout: 2000 });
  }).toPass();
  for (const name of others) {
    await expect(monday.getByRole("region", { name: "Verschoben" })).toContainText(name);
  }
  await expect(monday.getByRole("region", { name: "Nicht gekaufte Einträge" })).toHaveCount(0);
  // Nothing is open on it any more: no "Einkauf erledigt" to tap.
  await expect(monday.getByRole("button", { name: "Einkauf erledigt" })).toHaveCount(0);
  await page.getByRole("link", { name: "← Alle Zettel" }).click();
  for (const name of others) await expect(tile(page, FRIDAY)).toContainText(name);
});

test("what cannot go to another errand stays on its note, not bought", async ({ page }) => {
  // The drugstore's lines are not bought on a food note.
  await page.goto(`/einkauf?w=${WEEK}&zettel=2027-03-06.drugstore`);
  const dm = sheet(page, DRUGSTORE);
  for (const what of ["Duschgel", "Klopapier"]) {
    await page.getByLabel("Was").fill(what);
    await page.getByRole("button", { name: "Hinzufügen" }).click();
    await expect(dm).toContainText(what);
  }
  await page.getByRole("button", { name: "Duschgel: gekauft" }).click();
  await dm.getByRole("button", { name: "Einkauf erledigt" }).click();
  await expect(asked(page)).toHaveAccessibleName("1 Eintrag ist noch offen");
  await asked(page).getByRole("button", { name: "Nicht bekommen" }).click();
  // The bar, not the stamp of the errand done, which says the same.
  const bar = page
    .getByRole("status")
    .filter({ hasText: "1 Eintrag nicht gekauft" })
    .filter({ has: page.getByRole("button", { name: "Widerrufen" }) });
  await expect(bar).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(dm.getByRole("region", { name: "Nicht gekaufte Einträge" })).toContainText(
      "Klopapier",
      { timeout: 2000 },
    );
  }).toPass();
  await expect(dm.getByRole("status")).toContainText("Erledigt");
});

test("a line moved to another shop without a day is asked onto the note that shop has", async ({
  page,
}) => {
  const BAKERY = "Bäcker, Donnerstag, 4. März";
  const choose = (scope: ReturnType<Page["getByRole"]>, name: string) =>
    scope.locator("label", { has: page.getByRole("radio", { name, exact: true }) }).click();
  // The bakery has its note on Thursday.
  await page.goto(`/einkauf?w=${WEEK}`);
  await page.getByText("Neuer Zettel").click();
  await choose(page.getByRole("main"), "Bäcker");
  await choose(page.getByRole("main"), "Donnerstag, 4. März");
  await page.getByRole("button", { name: "Zettel anlegen" }).click();
  await expect(sheet(page, BAKERY)).toBeVisible();

  // Rolls written onto Monday's note go to the bakery: only the shop is picked.
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Brötchen");
  await sheet(page, MONDAY).getByRole("button", { name: "Brötchen verschieben" }).click();
  const move = page.getByRole("dialog", { name: "Brötchen verschieben" });
  const all = move.getByRole("button", { name: "Alle Geschäfte" });
  if (await all.isVisible()) await all.click();
  await choose(move, "Bäcker");
  await move.getByRole("button", { name: "Brötchen bei Bäcker" }).click();
  // Not a second note for the bakery on Monday: asked first.
  await expect(
    move.getByRole("group", { name: "Bäcker hat schon einen Zettel am Do 4." }),
  ).toBeVisible();
  await move.getByRole("button", { name: "Auf den Zettel vom Do 4." }).click();
  await expect(move).toHaveCount(0);
  // Stored before the page is left: the note lists it as moved.
  await expect(sheet(page, MONDAY).getByRole("region", { name: "Verschoben" })).toContainText(
    "Brötchen",
  );

  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, BAKERY)).toContainText("Brötchen");
  await expect(tile(page, "Bäcker, Montag, 1. März")).toHaveCount(0);
});

test("a day picked for the move is not asked about", async ({ page }) => {
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await write(page, "Kaffee");
  await sheet(page, MONDAY).getByRole("button", { name: "Kaffee verschieben" }).click();
  const move = page.getByRole("dialog", { name: "Kaffee verschieben" });
  await move.getByRole("button", { name: "Di 2." }).click();
  await move.getByRole("button", { name: "Kaffee auf Di 2." }).click();
  await expect(move).toHaveCount(0);
  await expect(sheet(page, MONDAY).getByRole("region", { name: "Verschoben" })).toContainText(
    "Kaffee→ Di 2.",
  );
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, TUESDAY)).toContainText("Kaffee");
});
