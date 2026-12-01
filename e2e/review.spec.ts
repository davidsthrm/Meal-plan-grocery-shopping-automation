import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { addWaitingRecipe, onPhone, resetImportData, signIn, uploadIsFor } from "./fixtures";
import { choose, openPen } from "./helpers";

let waiting: { jobId: string; batchId: string };

// The review, the new ingredients and the batches are the iPad's and the laptop's, and so is
// a recipe photographed from its meal on the week: the week is planned there.

test.beforeEach(async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  waiting = await resetImportData();
  await signIn(page);
});

test("a recipe that needs a decision is reviewed, corrected and lands in the library", async ({
  page,
}) => {
  await page.goto("/import");
  await page.getByRole("link", { name: "1 Rezept prüfen" }).click();

  await expect(page.getByText("Auf dem Foto steht kein Titel. Bitte trage ihn ein.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto 1 des Rezepts" })).toBeVisible();
  await expect(page.getByText("Gedruckt: 300 g Topinambur")).toBeVisible();
  await expect(page.getByText("Steht noch nicht im Katalog.")).toHaveCount(1);

  // Without a title it cannot be approved, and the form says why.
  await page.getByRole("button", { name: "Stimmt so, übernehmen" }).click();
  await expect(page.getByText("Bitte einen Titel eingeben.")).toBeVisible();

  await page.getByLabel("Titel").fill("Kartoffelsuppe mit Topinambur");
  await page.getByLabel("Menge", { exact: true }).first().fill("750");
  // The recipe does not count persons: it fills six jars.
  await page.getByLabel("Reicht für").fill("6");
  await page.getByLabel("statt Personen").fill("Gläser");
  await page.getByRole("button", { name: "Stimmt so, übernehmen" }).click();

  // Nothing else waits, so it goes back to the batch.
  await expect(page.getByRole("heading", { name: "E2E Kochbuch" })).toBeVisible();
  await expect(page.getByText("übernommen", { exact: true })).toBeVisible();

  await page.goto("/rezepte");
  // The one recipe of the library stands on several shelves, and as a card among all of them.
  const card = page
    .getByRole("region", { name: "Alle Rezepte" })
    .getByRole("link", { name: /Kartoffelsuppe mit Topinambur/ });
  await expect(card).toContainText("6 Gläser");
  await card.click();
  await expect(page.getByRole("heading", { name: "Kartoffelsuppe mit Topinambur" })).toBeVisible();
  await expect(page.getByText("750 g")).toBeVisible();
  // Made as written, six jars, and the stepper counts jars.
  await expect(page.getByRole("group", { name: "Menge" })).toContainText("6 Gläser");
  await expect(page.getByText("E2E Kochbuch, S. 12")).toBeVisible();
});

test("unknown ingredients are decided in one list and one step", async ({ page }) => {
  await page.goto("/import/vorschlaege");
  await expect(page.getByText("Topinambur", { exact: true })).toBeVisible();
  await expect(page.getByText("Pak Choi", { exact: true })).toBeVisible();

  // One is really another name for something the catalog has, the other is new.
  await page.getByLabel("Entscheidung für Topinambur").selectOption("same");
  await page.getByLabel("Topinambur ist dasselbe wie").fill("Kartoffeln");
  await page.getByRole("button", { name: "Alle 2 Entscheidungen übernehmen" }).click();
  await expect(page.getByText("Keine offenen Vorschläge.")).toBeVisible();

  // The recipe line that waited now belongs to the catalog ingredient.
  await page.goto("/import/pruefen");
  await expect(page.getByText("Gedruckt: 300 g Topinambur")).toBeVisible();
  await expect(page.getByText("Steht noch nicht im Katalog.")).toHaveCount(0);
  await expect(page.getByLabel("Zutat").nth(1)).toHaveValue("Kartoffeln");
});

test("a decision can be left for later, and a wrong one is refused", async ({ page }) => {
  await page.goto("/import/vorschlaege");
  await page.getByLabel("Entscheidung für Pak Choi").selectOption("later");
  await page.getByLabel("Entscheidung für Topinambur").selectOption("same");
  await page.getByLabel("Topinambur ist dasselbe wie").fill("Gibt es nicht");
  await page.getByRole("button", { name: "1 Entscheidung übernehmen" }).click();
  await expect(page.getByText("Diese Zutat gibt es im Katalog nicht.")).toBeVisible();
  await expect(page.getByText("Pak Choi", { exact: true })).toBeVisible();
});

test("a photo that is no recipe can be thrown out", async ({ page }) => {
  await page.goto("/import/pruefen");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Kein Rezept" }).click();
  await expect(page.getByText("verworfen")).toBeVisible();
  await page.goto("/rezepte");
  await expect(page.getByText("Noch keine Rezepte.")).toBeVisible();
});

test("a batch can be deleted together with what was read from it", async ({ page }) => {
  await page.goto("/import");
  // The earlier batches are folded below "Alle Rezepte".
  await page.getByText("Bisherige Stapel").click();
  await page.getByRole("link", { name: /E2E Kochbuch/ }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Stapel löschen" }).click();
  await expect(page.getByRole("heading", { name: "Rezept hinzufügen" })).toBeVisible();
  await expect(page.getByRole("link", { name: /E2E Kochbuch/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Rezept prüfen/ })).toHaveCount(0);
});

test("a meal planned as text gets its recipe from an upload started there", async ({ page }) => {
  const lunch = page.getByRole("region", { name: "Mittwoch Mittag", exact: true });
  await page.goto("/woche?w=2027-03-01");
  await choose(page, "Mittwoch Mittag");
  await page.getByLabel("Eigener Eintrag").fill("Topinambursuppe");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();

  // The cookbook has no such recipe: the meal says so and offers to upload the page.
  await expect(lunch).toContainText("Noch kein Rezept dazu");
  await (
    await openPen(page, "Mittwoch Mittag")
  )
    .getByRole("link", { name: "Mittwoch Mittag: Rezept hinzufügen" })
    .click();
  await expect(page.getByRole("heading", { name: "Topinambursuppe" })).toBeVisible();
  await expect(page.getByText("Für Mittwoch Mittag")).toBeVisible();
  await expect(page.getByLabel("Foto aufnehmen")).toBeAttached();

  // The photo was uploaded from there and read; its recipe waits for a title.
  await uploadIsFor(waiting.batchId, "2027-03-03", "lunch");
  await page.goto(`/import/${waiting.batchId}`);
  await expect(page.getByText("Für Mittwoch Mittag: Topinambursuppe")).toBeVisible();
  await page.goto(`/import/pruefen/${waiting.jobId}`);
  await page.getByLabel("Titel").fill("Topinambursuppe");
  await page.getByRole("button", { name: "Stimmt so, übernehmen" }).click();

  // Approved, the recipe stands on the meal instead of the text.
  await page.waitForURL("**/woche?w=2027-03-01**");
  await expect(lunch).toContainText("Topinambursuppe");
  await expect(lunch).not.toContainText("Noch kein Rezept dazu");
  // The batch has done what it was uploaded for.
  await page.goto(`/import/${waiting.batchId}`);
  await expect(page.getByText("übernommen", { exact: true })).toBeVisible();
  await expect(page.getByText("Für Mittwoch Mittag")).toHaveCount(0);
});

test("a recipe is photographed from its meal, with more from the gallery, and read without the page open", async ({
  page,
}) => {
  const lunch = page.getByRole("region", { name: "Donnerstag Mittag", exact: true });
  await page.goto("/woche?w=2027-03-01");
  await choose(page, "Donnerstag Mittag");
  await page.getByLabel("Eigener Eintrag").fill("Linsensuppe nach Oma");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await (
    await openPen(page, "Donnerstag Mittag")
  )
    .getByRole("link", { name: "Donnerstag Mittag: Rezept hinzufügen" })
    .click();
  await expect(page.getByRole("heading", { name: "Linsensuppe nach Oma" })).toBeVisible();

  // The camera's tile is the camera itself: what it took is shown at once, in order.
  const photo = await sharp({
    create: { width: 60, height: 80, channels: 3, background: "#eeeeee" },
  })
    .jpeg()
    .toBuffer();
  const taken = (name: string) => ({ name, mimeType: "image/jpeg", buffer: photo });
  await page.getByLabel("Foto aufnehmen").setInputFiles(taken("image.jpg"));
  await expect(page.getByRole("img", { name: "Seite 1" })).toBeVisible();
  await page.getByLabel("Weitere Seite fotografieren").setInputFiles(taken("image.jpg"));
  await expect(page.getByRole("img", { name: "Seite 2" })).toBeVisible();
  // Many at once from the gallery, after those taken: one batch.
  await page
    .getByLabel("Weitere Fotos wählen")
    .setInputFiles([taken("image.jpg"), taken("image.jpg")]);
  await expect(page.getByText("4 Fotos, in dieser Reihenfolge")).toBeVisible();
  await page.getByRole("button", { name: "Seite 4 entfernen" }).click();
  await expect(page.getByRole("img", { name: "Seite 4" })).toHaveCount(0);

  // The cookbook is what a photo cannot show: without it there is nothing to finish.
  await expect(page.getByRole("button", { name: "Kochbuch oder Heft angeben" })).toBeDisabled();
  await page.getByLabel("Kochbuch oder Heft").fill("E2E Kochbuch");
  // The reading itself is the model's and costs money: here it is only asked for.
  let asked = false;
  await page.route("**/api/import/*/run", (route) => {
    asked = true;
    return route.fulfill({ json: { started: true } });
  });
  await page.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByText("Fertig. 3 Fotos werden eingelesen.")).toBeVisible();
  await expect(page.getByText("steht es im Wochenplan am Donnerstag Mittag")).toBeVisible();
  expect(asked).toBe(true);
  await page.getByRole("link", { name: "Zum Wochenplan", exact: true }).click();
  await expect(lunch).toContainText("Linsensuppe nach Oma");
});

// The household imports a cookbook at a time and wanted to choose what is checked first
// (30 November 2026): the oldest, the newest, or one cookbook's recipes.
test("the recipes to check come in the order chosen, which the device keeps", async ({ page }) => {
  const newer = await addWaitingRecipe("Rote-Bete-Salat", "Zweites Kochbuch");
  await page.goto("/import/pruefen");
  // The oldest first, as before: the one of the E2E Kochbuch.
  await expect(page).toHaveURL(new RegExp(`/import/pruefen/${waiting.jobId}$`));
  const order = page.getByLabel("Reihenfolge");
  await expect(order).toHaveValue("alt");
  await expect(order.locator("option")).toHaveText([
    "Älteste zuerst",
    "Neueste zuerst",
    "E2E Kochbuch (1)",
    "Zweites Kochbuch (1)",
  ]);

  await order.selectOption("Neueste zuerst");
  await expect(page).toHaveURL(new RegExp(`/import/pruefen/${newer}$`));
  await expect(page.getByLabel("Titel")).toHaveValue("Rote-Bete-Salat");
  // Kept: the queue opens the newest again.
  await page.goto("/import/pruefen");
  await expect(page).toHaveURL(new RegExp(`/import/pruefen/${newer}$`));

  await page.getByLabel("Reihenfolge").selectOption("E2E Kochbuch (1)");
  await expect(page).toHaveURL(new RegExp(`/import/pruefen/${waiting.jobId}$`));
  await page.getByLabel("Reihenfolge").selectOption("Älteste zuerst");
  await expect(page).toHaveURL(new RegExp(`/import/pruefen/${waiting.jobId}$`));
  await expect(page.getByLabel("Reihenfolge")).toHaveValue("alt");
});
