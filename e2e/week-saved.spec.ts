import { expect, test } from "@playwright/test";
import { onPhone, resetLibrary, signIn } from "./fixtures";
import { meal, openPen, plan } from "./helpers";

// The week is planned on the iPad and the laptop (decided on 25 November 2026).
test.beforeEach(async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await resetLibrary();
  await signIn(page);
});

// Audit, 24 November 2026: one tap on the stepper of a saved meal closed its pen, so the
// second tap after a pause landed on a meal to read. A saved meal opens the same pane as one
// being planned (30 November 2026).
test("a saved meal's pane stays open while its persons change, until Fertig", async ({ page }) => {
  await page.goto("/woche?w=2027-05-10");
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await page.getByRole("button", { name: "Plan speichern" }).click();
  await expect(page.getByRole("button", { name: "Plan bearbeiten" })).toBeVisible();

  const monday = meal(page, "Montag Mittag");
  const pane = await openPen(page, "Montag Mittag");
  const fewer = pane.getByRole("button", { name: "Weniger von Pilzrisotto" });
  for (const persons of ["3 Personen", "2 Personen"]) {
    await fewer.click();
    await expect(pane).toContainText(persons);
    await expect(pane.locator('[aria-busy="true"]')).toHaveCount(0);
    // The page has come back from the server, and the pane is still open.
    await page.waitForTimeout(500);
    await expect(fewer).toBeVisible();
  }
  // Only "Fertig" closes it.
  await pane.getByRole("button", { name: "Fertig" }).click();
  await expect(pane).toHaveCount(0);
  await expect(monday).toContainText("2 Pers.");

  // "Mehr kochen" is done in the pane too, which then goes.
  const again = await openPen(page, "Montag Mittag");
  await again.getByRole("button", { name: "Mehr kochen für Reste" }).click();
  await again.getByRole("button", { name: "Übernehmen" }).click();
  await expect(again).toHaveCount(0);
  await expect(monday).toContainText("Extra-Portion");
});
