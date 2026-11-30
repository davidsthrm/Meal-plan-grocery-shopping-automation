import { expect, test } from "@playwright/test";
import { onPhone, plannedItems, resetLibrary, signIn } from "./fixtures";
import { choose, meal, open, openPen, persons, plan } from "./helpers";

// Changes to one meal of the week: its persons, its extra portions, emptying it and taking
// that back (audit, 24 November 2026).

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-05-10";

// The week is planned on the iPad and the laptop (decided on 25 November 2026).
test.beforeEach(async ({ page }) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  await resetLibrary();
  await signIn(page);
});

test("an emptied meal comes back with Widerrufen, with its persons and its leftovers", async ({
  page,
}) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Dienstag Mittag", "Kartoffelsuppe");
  const lunch = meal(page, "Dienstag Mittag");
  // On the iPad and the laptop the persons are stepped on the meal's line.
  const cookedFor = async () => (await plannedItems()).map((item) => item.servings);
  await (
    await persons(page, "Dienstag Mittag")
  )
    .getByRole("button", { name: "Mehr von Kartoffelsuppe" })
    .click();
  await expect.poll(cookedFor).toEqual([5]);
  // The tap's answer draws the week once more, and a fold opened before it has come closes
  // again under the next tap: on a slow connection "Übernehmen" was gone every time (30
  // November 2026). The pen is opened once the stepper is at rest.
  await expect(lunch.locator('[aria-busy="true"]')).toHaveCount(0);
  const pen = await openPen(page, "Dienstag Mittag");
  await pen.getByRole("button", { name: "Mehr kochen für Reste" }).click();
  await pen.getByRole("button", { name: "Übernehmen" }).click();
  const evening = meal(page, "Dienstag Abend");
  await expect(evening).toContainText("Reste von Di Mittag");
  await expect(lunch).toContainText("4 Extra-Portionen für Reste am Di Abend");
  // Back to no extra portions and cooked for leftovers again: a second meal of leftovers.
  const again = await openPen(page, "Dienstag Mittag");
  const fewer = again.getByRole("button", { name: "Dienstag Mittag: eine Extra-Portion weniger" });
  for (const left of ["3 Extra-Portionen", "2 Extra-Portionen", "1 Extra-Portion"]) {
    await fewer.click();
    await expect(again).toContainText(left);
  }
  await fewer.click();
  await again.getByRole("button", { name: "Mehr kochen für Reste" }).click();
  await again.getByRole("button", { name: "Übernehmen" }).click();
  const wednesday = meal(page, "Mittwoch Mittag");
  await expect(wednesday).toContainText("Reste von Di Mittag");

  // "Entfernen" empties it at once, and says so with a way back.
  await (await openPen(page, "Dienstag Mittag")).getByRole("button", { name: "Entfernen" }).click();
  const bar = page.getByRole("status").filter({ hasText: "Di Mittag geleert" });
  await expect(bar).toBeVisible();
  await expect(open(page, "Dienstag Mittag")).toBeVisible();
  await expect(evening).not.toContainText("von Di Mittag");
  await expect(wednesday).not.toContainText("von Di Mittag");

  await bar.getByRole("button", { name: "Widerrufen" }).click();
  await expect(lunch).toContainText("Kartoffelsuppe");
  await expect.poll(cookedFor).toEqual([5]);
  await expect(lunch).toContainText("4 Extra-Portionen");
  // Both meals of leftovers know again which meal they are from.
  await expect(evening).toContainText("Reste von Di Mittag");
  await expect(wednesday).toContainText("Reste von Di Mittag");
});

test("the last recipe stepped to nothing empties the meal with the same way back", async ({
  page,
}) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Mittwoch Mittag", "Pilzrisotto");
  const lunch = meal(page, "Mittwoch Mittag");
  const fewer = (await persons(page, "Mittwoch Mittag")).getByRole("button", {
    name: "Weniger von Pilzrisotto",
  });
  for (let tap = 0; tap < 4; tap++) await fewer.click();
  const bar = page.getByRole("status").filter({ hasText: "Mi Mittag geleert" });
  await expect(bar).toBeVisible();
  await expect(open(page, "Mittwoch Mittag")).toBeVisible();
  await bar.getByRole("button", { name: "Widerrufen" }).click();
  await expect(lunch).toContainText("Pilzrisotto");
});

test("a step of the persons changes the recipe's row, not a new one", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  const [before] = await plannedItems();
  await (
    await persons(page, "Montag Mittag")
  )
    .getByRole("button", { name: "Mehr von Pilzrisotto" })
    .click();
  await expect.poll(plannedItems).toEqual([{ id: before.id, servings: 5 }]);
});

test("quick taps on the extra portions all count", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  const lunch = meal(page, "Montag Mittag");
  const pen = await openPen(page, "Montag Mittag");
  await pen.getByRole("button", { name: "Mehr kochen für Reste" }).click();
  await pen.getByRole("button", { name: "Übernehmen" }).click();
  await expect(lunch).toContainText("4 Extra-Portionen");
  const sheet = await openPen(page, "Montag Mittag");
  const more = sheet.getByRole("button", { name: "Montag Mittag: eine Extra-Portion mehr" });
  // One after the other without waiting for the server: none of them is refused. (Forced taps
  // do not wait for the pane to have come in.)
  await expect(more).toBeInViewport({ ratio: 1 });
  for (let tap = 0; tap < 3; tap++) await more.click({ force: true });
  await expect(sheet).toContainText("7 Extra-Portionen");
  await expect(sheet.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.reload();
  await expect(meal(page, "Montag Mittag")).toContainText("7 Extra-Portionen");
});

test("food chips stay where they are and are tapped on and off", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await choose(page, "Montag Abend");
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await (await openPen(page, "Montag Abend")).getByRole("link", { name: "Lebensmittel" }).click();

  const where = async (name: string) => {
    const box = await page.getByRole("button", { name }).boundingBox();
    return { x: box!.x, y: box!.y };
  };
  // In its place to the pixel: rounded, a chip at 284.5 read as 284 once and 285 the next
  // time on a laptop's screen, and a chip that moves at all moves by a whole chip.
  const inPlace = (now: { x: number; y: number }, before: { x: number; y: number }) => {
    expect(Math.abs(now.x - before.x)).toBeLessThan(1);
    expect(Math.abs(now.y - before.y)).toBeLessThan(1);
  };
  const butter = await where("Butter hinzufügen");
  const cucumber = await where("Gurke hinzufügen");
  // Quickly, one after the other: each lands on the food it was meant for.
  await page.getByRole("button", { name: "Brot hinzufügen" }).click();
  await page.getByRole("button", { name: "Butter hinzufügen" }).click();
  await page.getByRole("button", { name: "Gurke hinzufügen" }).click();
  for (const food of ["Brot", "Butter", "Gurke"]) {
    await expect(page.getByRole("button", { name: `${food} entfernen` })).toBeVisible();
  }
  inPlace(await where("Butter entfernen"), butter);
  inPlace(await where("Gurke entfernen"), cucumber);
  await expect(page.getByRole("button", { name: /entfernen$/ })).toHaveCount(3);

  // A second tap takes it off again, in its place.
  await page.getByRole("button", { name: "Butter entfernen" }).click();
  await expect(page.getByRole("button", { name: "Butter hinzufügen" })).toBeVisible();
  inPlace(await where("Butter hinzufügen"), butter);
  await page.getByRole("link", { name: "Fertig" }).click();
  await expect(meal(page, "Montag Abend")).toContainText("Brot, Gurke");
});
