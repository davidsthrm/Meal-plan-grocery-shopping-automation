import { expect, test, type Page } from "@playwright/test";
import { onPhone, resetLibrary, signIn } from "./fixtures";
import { choose, closePen, meal, open, openPen, persons, plan } from "./helpers";

// While planning, a meal is one line with one pen, and the pen holds what the row of signs
// held; a meal moves to another place of its week or swaps with the meal there (decided on
// 25 November 2026).

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-05-17";

test.beforeEach(async ({ page }) => {
  // The week is planned on the iPad and the laptop (decided on 25 November 2026).
  test.skip(onPhone(page), "an iPad or a laptop");
  await resetLibrary();
  await signIn(page);
});

/** Whether the page is as wide and tall as the `tablet` variant of the styles. */
function wide(page: Page): boolean {
  const size = page.viewportSize();
  return !!size && size.width >= 736 && size.height >= 480;
}

test("on an iPad upright a meal opens its pane at the right edge, the persons in it @webkit", async ({
  page,
  browserName,
}) => {
  test.skip(!wide(page), "a wide screen");
  // From 64rem on the week is a board, with its own test (`week-board.spec.ts`).
  test.skip(page.viewportSize()!.width >= 1024, "an iPad upright, not the board");
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  const lunch = meal(page, "Montag Mittag");
  // The persons are a word on the line, their stepper is in the pane (30 November 2026).
  await expect(lunch).toContainText("4 Pers.");
  await expect(lunch.getByRole("button", { name: "Mehr von Pilzrisotto" })).toHaveCount(0);

  const button = lunch.getByRole("button", { name: "Montag Mittag bearbeiten" });
  // By keyboard: the meal is a button, the pane takes the focus, Escape gives it back.
  await button.focus();
  await page.keyboard.press("Enter");
  const pane = page.getByRole("dialog", { name: "Montag Mittag", exact: true });
  await expect(pane).toBeVisible();
  const side = (await pane.boundingBox())!;
  expect(side.width).toBeLessThan(400);
  expect(side.x + side.width).toBeGreaterThan(page.viewportSize()!.width - 2);
  // The meal stays in sight beside it.
  await expect
    .poll(async () => {
      const box = (await lunch.boundingBox())!;
      return box.x + box.width;
    })
    .toBeLessThanOrEqual(side.x);
  await expect(pane.getByRole("button", { name: "Mehr von Pilzrisotto" })).toBeVisible();
  // Safari's Tab visits form fields only; Option+Tab visits every button and link.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(pane.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(pane).toHaveCount(0);
  await expect(button).toBeFocused();

  // A tap on the meal opens it again, and one on the next meal takes it there.
  await lunch.click();
  await expect(pane).toBeVisible();
  await meal(page, "Dienstag Mittag").click();
  await expect(page.getByRole("dialog", { name: "Dienstag Mittag", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

test("a meal moves to a free place of its week with its persons", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await (
    await persons(page, "Montag Mittag")
  )
    .getByRole("button", { name: "Mehr von Pilzrisotto" })
    .click();
  await expect(meal(page, "Montag Mittag")).toContainText("5 Personen");
  await expect(meal(page, "Montag Mittag").locator('[aria-busy="true"]')).toHaveCount(0);
  await closePen(page);

  const pen = await openPen(page, "Montag Mittag");
  await pen.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  // Its own place is marked and is no place to go.
  await expect(pen.getByRole("radio", { name: "Mo Mittag: Pilzrisotto" })).toBeDisabled();
  await pen.getByText("Mi Abend: frei").click();
  await expect(pen).toContainText("Frei.");
  await pen.getByRole("button", { name: "Verschieben" }).click();

  const wednesday = meal(page, "Mittwoch Abend");
  await expect(wednesday).toContainText("Pilzrisotto");
  await expect(wednesday).toContainText("5 Personen");
  await expect(open(page, "Montag Mittag")).toBeVisible();
});

test("two meals swap, each with its persons and its side", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  // Monday's lunch with a spelt baguette, cooked for five.
  await choose(page, "Montag Mittag");
  await page.getByLabel("Eigener Eintrag").fill("pilzrisotto");
  await page.getByRole("button", { name: "Eintragen" }).click();
  await page
    .getByRole("region", { name: "Dazu, ohne Rezept" })
    .getByRole("button", { name: "Dinkelbaguette dazu" })
    .click();
  await expect(page.getByRole("status").first()).toContainText("Pilzrisotto + 1 Dinkelbaguette");
  await page.getByRole("link", { name: "← Wochenplan" }).click();
  await (
    await persons(page, "Montag Mittag")
  )
    .getByRole("button", { name: "Mehr von Pilzrisotto" })
    .click();
  await expect(meal(page, "Montag Mittag")).toContainText("5 Personen");
  await expect(meal(page, "Montag Mittag").locator('[aria-busy="true"]')).toHaveCount(0);
  await closePen(page);
  await plan(page, "Dienstag Abend", "Tomatensalat");

  const pen = await openPen(page, "Montag Mittag");
  await pen.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  await pen.getByText("Di Abend: Tomatensalat").click();
  await expect(pen).toContainText("Tauscht mit Tomatensalat.");
  await pen.getByRole("button", { name: "Tauschen" }).click();

  const tuesday = meal(page, "Dienstag Abend");
  await expect(tuesday).toContainText("Pilzrisotto");
  await expect(tuesday).toContainText("5 Personen");
  await expect(tuesday).toContainText("Dazu: 1 Dinkelbaguette");
  const monday = meal(page, "Montag Mittag");
  await expect(monday).toContainText("Tomatensalat");
  await expect(monday).toContainText("4 Personen");
  await expect(monday).not.toContainText("Dinkelbaguette");
});

test("leftovers do not move before the meal they are cooked with", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Dienstag Mittag", "Kartoffelsuppe");
  const cooked = await openPen(page, "Dienstag Mittag");
  await cooked.getByRole("button", { name: "Mehr kochen für Reste" }).click();
  await cooked.getByRole("button", { name: "Übernehmen" }).click();
  await expect(meal(page, "Dienstag Abend")).toContainText("Reste von Di Mittag");

  // The leftovers before the soup: refused, and said why.
  const leftovers = await openPen(page, "Dienstag Abend");
  await leftovers.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  await leftovers.getByText("Mo Abend: frei").click();
  await expect(leftovers).toContainText(
    "Die Reste am Di Abend sind von Di Mittag und müssen danach kommen.",
  );
  await expect(leftovers.getByRole("button", { name: "Verschieben" })).toBeDisabled();
  // A day later is fine.
  await leftovers.getByText("Mi Mittag: frei").click();
  await expect(leftovers).toContainText("Frei.");
  await expect(leftovers.getByRole("button", { name: "Verschieben" })).toBeEnabled();
  await closePen(page);

  // The soup after its leftovers: refused too.
  const soup = await openPen(page, "Dienstag Mittag");
  await soup.getByRole("button", { name: "Auf einen anderen Tag" }).click();
  await soup.getByText("Mi Abend: frei").click();
  await expect(soup).toContainText(
    "Die Reste am Di Abend sind von Di Mittag und müssen danach kommen.",
  );
  await expect(soup.getByRole("button", { name: "Verschieben" })).toBeDisabled();
});
