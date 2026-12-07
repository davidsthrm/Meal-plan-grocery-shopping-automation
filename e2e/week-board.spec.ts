import { expect, test, type Locator, type Page } from "@playwright/test";
import { resetLibrary, signIn } from "./fixtures";
import { closePen, meal, open, persons, plan } from "./helpers";

// From 64rem on the week is a board: seven days side by side, lunch and dinner in rows, the
// whole week on the screen, and while planning a meal is dragged to another place of its
// week (25 November 2026). A laptop's screen.

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-05-17";
const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "a laptop with a mouse");
  await resetLibrary();
  await signIn(page);
});

/**
 * Presses a meal beside its dish, where nothing else of it is, and moves the mouse onto
 * another place, as a hand does: a few pixels first, which pick it up, then the way there.
 * The button is still down when it returns.
 */
async function dragOnto(page: Page, from: Locator, to: Locator) {
  // Once the week has come back from closing the pane: a drag started before it is redrawn
  // holds a meal that is replaced under it, and lifts nothing (7 December 2026).
  await page.waitForLoadState("networkidle");
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  const x = start.x + start.width - 12;
  const y = start.y + start.height - 10;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y + 4, { steps: 3 });
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
}

/** What the board says above the meal while it is dragged. */
const caption = (page: Page) => page.locator(".board-caption");

test("the whole week is in view without scrolling the page", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await plan(page, "Mittwoch Abend", "Kartoffelsuppe");

  for (const size of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`/woche?w=${WEEK}`);
    const board = page.locator("#wochenblatt");
    await expect(board).toHaveCSS("display", "grid");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    // Every lunch and dinner lies inside the screen, below the header, side by side.
    const header = (await page.locator(".app-header").boundingBox())!;
    for (const day of DAYS) {
      for (const which of ["Mittag", "Abend"]) {
        const box = (await meal(page, `${day} ${which}`).boundingBox())!;
        expect(box.y, `${day} ${which} at ${size.width}`).toBeGreaterThanOrEqual(
          header.y + header.height - 1,
        );
        expect(box.y + box.height, `${day} ${which} at ${size.width}`).toBeLessThanOrEqual(
          size.height,
        );
      }
    }
    const monday = (await meal(page, "Montag Mittag").boundingBox())!;
    const sunday = (await meal(page, "Sonntag Mittag").boundingBox())!;
    expect(Math.abs(monday.y - sunday.y)).toBeLessThan(2);
    expect(sunday.x).toBeGreaterThan(monday.x);
  }
});

test("a click anywhere on a meal opens its pane beside the week, and so do a right-click and Enter", async ({
  page,
}) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await plan(page, "Mittwoch Abend", "Kartoffelsuppe");
  const lunch = meal(page, "Montag Mittag");

  // On the dish's name too: the recipe is a row of the pane. (The meal's button lies over its
  // words, so the tap is aimed at where the name stands.)
  const dish = (await lunch.getByText("Pilzrisotto").boundingBox())!;
  await page.mouse.click(dish.x + dish.width / 2, dish.y + dish.height / 2);
  const pane = page.getByRole("dialog", { name: "Montag Mittag", exact: true });
  await expect(pane).toBeVisible();
  await expect(page).toHaveURL(/\/woche/);
  // At the right edge, from the screen's top to its foot, whatever it holds; the week ends
  // where it begins. It started at the week's top, half as tall as the chooser it turned
  // into (7 December 2026).
  // Measured once it has come in: in its first frames, after a meal was planned through the
  // chooser, a box of another height stood there for about 130 ms (1 December 2026).
  const screen = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = (await pane.boundingBox())!;
      return (
        Math.abs(box.y + box.height - screen.height) < 2 && box.x + box.width > screen.width - 2
      );
    })
    .toBe(true);
  const side = (await pane.boundingBox())!;
  const sheet = page.locator(".week-sheet");
  expect(side.y).toBeLessThan(2);
  await expect
    .poll(async () => {
      const box = (await sheet.boundingBox())!;
      return box.x + box.width;
    })
    .toBeLessThanOrEqual(side.x);
  for (const row of ["Mehr von Pilzrisotto", "Auf einen anderen Tag"]) {
    await expect(pane.getByRole("button", { name: row })).toBeVisible();
  }
  await expect(pane.getByRole("link", { name: "Rezept ansehen" })).toBeVisible();

  // The week beside it stays in use: another meal takes the pane.
  await meal(page, "Mittwoch Abend").click();
  await expect(page.getByRole("dialog", { name: "Mittwoch Abend", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await lunch.click({ button: "right" });
  await expect(pane).toBeVisible();
  await closePen(page);

  // By keyboard the meal is a button: Enter opens the pane, Escape gives the focus back.
  const button = lunch.getByRole("button", { name: "Montag Mittag bearbeiten" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(pane).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pane).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("a meal dragged onto a free place moves there", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");

  await dragOnto(page, meal(page, "Montag Mittag"), meal(page, "Mittwoch Abend"));
  await expect(caption(page)).toHaveText("Hierher verschieben");
  await page.mouse.up();

  await expect(meal(page, "Mittwoch Abend")).toContainText("Pilzrisotto");
  await expect(open(page, "Montag Mittag")).toBeVisible();
  // The end of the drag opened nothing.
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a meal dragged onto a planned place swaps with it, each with its persons", async ({
  page,
}) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");
  await (
    await persons(page, "Montag Mittag")
  )
    .getByRole("button", { name: "Mehr von Pilzrisotto" })
    .click();
  await expect(meal(page, "Montag Mittag")).toContainText("5 Personen");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await closePen(page);
  await plan(page, "Dienstag Abend", "Tomatensalat");

  await dragOnto(page, meal(page, "Montag Mittag"), meal(page, "Dienstag Abend"));
  await expect(caption(page)).toHaveText("Tauscht mit Tomatensalat");
  await page.mouse.up();

  const tuesday = meal(page, "Dienstag Abend");
  await expect(tuesday).toContainText("Pilzrisotto");
  await expect(tuesday).toContainText("5 Personen");
  const monday = meal(page, "Montag Mittag");
  await expect(monday).toContainText("Tomatensalat");
  await expect(monday).toContainText("4 Personen");
});

test("Escape during a drag puts the meal back", async ({ page }) => {
  await page.goto(`/woche?w=${WEEK}`);
  await plan(page, "Montag Mittag", "Pilzrisotto");

  await dragOnto(page, meal(page, "Montag Mittag"), meal(page, "Mittwoch Abend"));
  await expect(meal(page, "Montag Mittag")).toHaveAttribute("data-lifted", "");
  await page.keyboard.press("Escape");
  await page.mouse.up();

  await expect(meal(page, "Montag Mittag")).not.toHaveAttribute("data-lifted");
  await expect(meal(page, "Montag Mittag")).toContainText("Pilzrisotto");
  await expect(open(page, "Mittwoch Abend")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Nothing was sent: after a reload it is still there.
  await page.reload();
  await expect(meal(page, "Montag Mittag")).toContainText("Pilzrisotto");
});

test("at an iPad's 810px the week is the list it was", async ({ page }) => {
  await page.setViewportSize({ width: 810, height: 1080 });
  await page.goto(`/woche?w=${WEEK}`);
  // Once the week has streamed in: while it loads there is no sheet to measure.
  await expect(page.locator("#tag-2027-05-17")).toBeVisible();
  await expect(page.locator("#wochenblatt")).not.toHaveCSS("display", "grid");
  // Monday above Tuesday, as the days of a list.
  const monday = (await page.locator("#tag-2027-05-17").boundingBox())!;
  const tuesday = (await page.locator("#tag-2027-05-18").boundingBox())!;
  expect(monday.y + monday.height).toBeLessThanOrEqual(tuesday.y + 2);
  expect(Math.abs(monday.x - tuesday.x)).toBeLessThan(2);
});

test("the board's cells hold no buttons: a tap on a meal opens its pane, and the week makes room", async ({
  page,
}) => {
  // Asked about Monday's lunch: its suggestion is a name, nothing more.
  await page.goto(`/woche?w=${WEEK}&frage=${WEEK}.lunch&v=0`);
  const lunch = meal(page, "Montag Mittag");
  await expect(lunch.getByRole("group", { name: "Vorschlag" })).toBeVisible();
  await expect(lunch).not.toContainText("Gute Idee!", { useInnerText: true });
  await expect(lunch.getByRole("link")).toHaveCount(0);
  // An open place says nothing but its quiet "+", and the meal's name stands once, on
  // Monday. Which places of an empty week offer a suggestion unasked depends on the library,
  // so the first lunch after Monday without one is taken.
  let free: Locator | undefined;
  for (const day of DAYS.slice(1)) {
    const cell = meal(page, `${day} Mittag`);
    if ((await cell.getByRole("group", { name: "Vorschlag" }).count()) === 0) {
      free = cell;
      await expect(cell.getByRole("button", { name: `${day} Mittag planen` })).toBeVisible();
      break;
    }
  }
  expect(free, "a lunch without a suggestion").toBeDefined();
  await expect(free!.getByRole("link")).toHaveCount(0);
  await expect(free!).not.toContainText("Planen", { useInnerText: true });
  await expect(free!).not.toContainText("Was könnten wir kochen?", { useInnerText: true });
  await expect(free!).not.toContainText("Mittag", { useInnerText: true });

  // A tap anywhere on the suggestion opens its pane down the right edge, with what was the
  // cell's signs; the week stands beside it, the meal in sight (30 November 2026).
  const board = page.locator(".week-board");
  const before = (await board.boundingBox())!;
  await lunch.click({ position: { x: 20, y: 12 } });
  const pane = page.getByRole("dialog", { name: "Montag Mittag" });
  await expect(pane).toBeVisible();
  for (const row of ["Was anderes", "Rezept ansehen", "Selbst wählen"]) {
    await expect(pane.getByRole("link", { name: row })).toBeVisible();
  }
  const side = (await pane.boundingBox())!;
  expect(side.x + side.width).toBeGreaterThan(page.viewportSize()!.width - 2);
  await expect
    .poll(async () => {
      const now = (await board.boundingBox())!;
      return now.x + now.width;
    })
    .toBeLessThanOrEqual(side.x);
  const cell = (await lunch.boundingBox())!;
  expect(cell.x + cell.width).toBeLessThanOrEqual(side.x);
  expect(cell.y).toBeGreaterThanOrEqual(0);

  // Taken, the pane goes and the week has its width back.
  await pane.getByRole("button", { name: /einplanen$/ }).click();
  await expect(pane).toHaveCount(0);
  await expect(lunch.getByRole("group", { name: "Vorschlag" })).toHaveCount(0);
  await expect.poll(async () => (await board.boundingBox())!.width).toBeCloseTo(before.width, 0);
  // Planned for as many as the household is, the board does not say how many.
  await expect(lunch.getByRole("button", { name: "Montag Mittag bearbeiten" })).toBeVisible();
  await expect(lunch).not.toContainText("Pers.", { useInnerText: true });
});
