import { expect, test, type Page } from "@playwright/test";
import { planAsExtra, planMeal, resetHousehold, resetLibrary, signIn } from "./fixtures";
import { sheet, tile } from "./helpers";

// From 64rem (1024px) on, an iPad held across and a laptop, Einkauf lies in two panes: the
// notes of the week as rows at the left, the open note beside them. The desktop project is
// 1280px wide; the iPad of `tablet-webkit` is 810px upright and is turned across here. The
// page learns the width from a cookie its own script sets (`WideScreen`); each test starts
// without it, as a first visit.

// A week far enough ahead that every errand of it is still to come.
const WEEK = "2027-03-01";
const MONDAY = "Supermarkt, Montag, 1. März";
const BUTCHER = "Metzger, Montag, 1. März";

test.beforeEach(async ({ page }, info) => {
  test.skip(!["desktop", "tablet-webkit"].includes(info.project.name), "two panes from 64rem on");
  if (info.project.name === "tablet-webkit") {
    await page.setViewportSize({ width: 1080, height: 810 });
  }
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
});

/** The notes of the week as rows, the open one marked. */
const rows = (page: Page) => page.getByRole("list", { name: "Zettel" });
const row = (page: Page, note: string) =>
  rows(page).getByRole("link", { name: new RegExp(`^${note}`) });
/** The pane of the notes. */
const notesPane = (page: Page) => page.locator(".pane-list");
/** Whether the device has told the server that its screen is wide. */
const saidWide = async (page: Page) =>
  (await page.context().cookies()).some(({ name, value }) => name === "panes" && value === "1");

test("the first visit on a wide screen opens a note after one more read", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.headers()["rsc"] === "1" && new URL(request.url()).pathname === "/einkauf") {
      reads.push(request.url());
    }
  });
  await page.goto(`/einkauf?w=${WEEK}`);
  // Drawn as tiles first, the page asks once more and opens the week's first note.
  await expect(sheet(page, MONDAY)).toBeVisible();
  await expect(page).toHaveURL(`/einkauf?w=${WEEK}`);
  expect(await saidWide(page)).toBe(true);
  await page.waitForTimeout(1000);
  expect(reads).toHaveLength(1);
  // One heading for the page, the week's; the note's title under it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1.–7. März");
  await expect(sheet(page, MONDAY).getByRole("heading", { level: 2 })).toHaveCount(1);
});

/** A day as the app writes it, `days` from today in the household's time zone. */
function fromToday(days: (weekday: number) => number): { date: string; monday: string } {
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const today = new Date(`${now}T00:00:00Z`);
  const day = new Date(today.getTime() + days(today.getUTCDay()) * 86_400_000);
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000);
  return { date: day.toISOString().slice(0, 10), monday: monday.toISOString().slice(0, 10) };
}

test("the notes lie beside the next errand, open without a note in the address @webkit", async ({
  page,
}) => {
  // The next dm is today or later, the only note with something on it.
  const next = fromToday((weekday) => (6 - weekday + 7) % 7);
  await page.goto(`/einkauf?w=${next.monday}&zettel=${next.date}.drugstore`);
  // A note in the address is open on any screen; told that this one is wide, the page has
  // the week's heading over both panes.
  await expect.poll(() => saidWide(page)).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await page.getByLabel("Was").fill("Zahnpasta");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Zahnpasta: gekauft" })).toBeVisible();

  await page.goto("/einkauf");
  await expect(page).not.toHaveURL(/zettel=/);
  // Its note lies open at the right, the notes as rows at the left, the next errand first
  // and selected.
  const dm = page.getByRole("region", { name: /^dm, / });
  await expect(dm).toContainText("Zahnpasta");
  await expect(dm.getByRole("link", { name: "Jetzt einkaufen" })).toBeVisible();
  const first = rows(page).getByRole("listitem").first();
  await expect(first.getByRole("heading", { name: "Nächster Einkauf" })).toBeVisible();
  await expect(first.getByRole("link")).toHaveAttribute("aria-current", "true");
  await expect(first.getByRole("link")).toContainText("1 offen");
  // Side by side, and no tile, no way back to them.
  const list = (await notesPane(page).boundingBox())!;
  const note = (await dm.boundingBox())!;
  expect(note.x).toBeGreaterThan(list.x + list.width);
  await expect(page.locator(".tiles:visible")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "← Alle Zettel" })).toHaveCount(0);
  // The page itself stands still: each pane scrolls on its own. Measured once the page has
  // come in: on its way it is moved down a little, and taller for that moment.
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1),
    )
    .toBe(true);

  // Printed, it is the note alone.
  await page.emulateMedia({ media: "print" });
  await expect(notesPane(page)).toBeHidden();
  await expect(dm).toBeVisible();
});

test("choosing a note changes the right pane and the address, not the left one", async ({
  page,
}) => {
  // Low, so that the notes' pane scrolls.
  await page.setViewportSize({ width: 1280, height: 420 });
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  // A second note on Monday: the butcher's, for Tuesday's steak. An empty dm note is not
  // among the rows since 7 December 2026.
  await planMeal("Pfeffersteak", "2027-03-02", "dinner");
  await page.goto(`/einkauf?w=${WEEK}`);
  // A week the arrows lead to has no next errand: its first note is open.
  await expect(sheet(page, MONDAY)).toBeVisible();
  await expect(row(page, MONDAY)).toHaveAttribute("aria-current", "true");

  // Something opened in the left pane, and the pane scrolled a little.
  await notesPane(page).getByText("Neuer Zettel").click();
  await expect(page.getByRole("button", { name: "Zettel anlegen" })).toBeVisible();
  await notesPane(page).evaluate((pane) => {
    pane.scrollTop = 40;
    pane.dataset.kept = "yes";
  });
  await row(page, BUTCHER).click();
  await expect(page).toHaveURL(/zettel=2027-03-01\.butcher/);
  await expect(sheet(page, BUTCHER)).toContainText("Rindersteaks");
  await expect(sheet(page, MONDAY)).toHaveCount(0);
  await expect(row(page, BUTCHER)).toHaveAttribute("aria-current", "true");
  await expect(row(page, MONDAY)).not.toHaveAttribute("aria-current");
  // The same pane, where it was: not drawn anew, not scrolled, still open.
  expect(await notesPane(page).evaluate((pane) => [pane.dataset.kept, pane.scrollTop])).toEqual([
    "yes",
    40,
  ]);
  await expect(page.getByRole("button", { name: "Zettel anlegen" })).toBeVisible();

  // With a row in focus, arrow up and down open the note above or below, in place of the
  // address: Back goes to where the tap came from.
  await row(page, BUTCHER).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page).toHaveURL(new RegExp(`zettel=${WEEK}\\.supermarket`));
  await expect(sheet(page, MONDAY)).toBeVisible();
  await expect(row(page, MONDAY)).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(`/einkauf?w=${WEEK}`);
  await expect(sheet(page, MONDAY)).toBeVisible();
});

test("a line written in the open note shows there, and its count at the left follows", async ({
  page,
}) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(sheet(page, MONDAY)).toBeVisible();
  const monday = row(page, MONDAY);
  const open = Number((await monday.textContent())!.match(/(\d+) offen/)![1]);

  const write = page.getByLabel("Auf den Zettel schreiben");
  await write.fill("Lakritzschnecken");
  await write.press("Enter");
  await expect(sheet(page, MONDAY)).toContainText("Lakritzschnecken");
  await expect(monday).toContainText(`${open + 1} offen`);
  // A tick counts at once, before the server has it.
  await sheet(page, MONDAY).getByRole("button", { name: "Lakritzschnecken: gekauft" }).click();
  await expect(monday).toContainText(`${open} offen, 1 gekauft`);
});

test("below 64rem the notes are tiles and one is picked up over the page, as before", async ({
  page,
}) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(sheet(page, MONDAY)).toBeVisible();
  // Turned upright, an iPad stops asking for the panes; so does a phone.
  for (const size of [
    { width: 810, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await expect.poll(() => saidWide(page)).toBe(false);
    await page.goto(`/einkauf?w=${WEEK}`);
    await expect(tile(page, MONDAY)).toContainText("Eier");
    // No note carried out of sight, nor the catalog's names its field offers.
    await expect(page.locator(".pane-note")).toHaveCount(0);
    await expect(page.locator("datalist#zutaten")).toHaveCount(0);
    await expect(page.locator(".note-row")).toHaveCount(0);
    await tile(page, MONDAY).click();
    await expect(sheet(page, MONDAY)).toBeVisible();
    await expect(page.getByRole("link", { name: "← Alle Zettel" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "1.–7. März" })).toHaveCount(0);
  }
});

test("a note done is one compact row under Erledigt, with its stamp", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await expect.poll(() => saidWide(page)).toBe(true);
  await sheet(page, MONDAY).getByRole("button", { name: "Einkauf erledigt" }).click();
  await page
    .getByRole("dialog", { name: /noch offen$/ })
    .getByRole("button", { name: "Alles gekauft" })
    .click();
  // Saved once the note says so: a reload before it lost the ticks.
  await expect(sheet(page, MONDAY).getByRole("status").filter({ hasText: "Erledigt" })).toBeVisible(
    { timeout: 20_000 },
  );
  const done = page
    .getByRole("list", { name: "Erledigte Zettel" })
    .getByRole("link", { name: new RegExp(`^${MONDAY}: erledigt$`) });
  await expect(async () => {
    await page.reload();
    await expect(done).toBeVisible({ timeout: 2000 });
  }).toPass();
  // Its place, its day and the stamp, "✓ Lena", on one line: no count.
  await expect(done).toContainText("Mo 1.");
  await expect(done.locator(".done-stamp")).toHaveText(/^✓ \S/);
  await expect(done).not.toContainText("gekauft");
  expect((await done.boundingBox())!.height).toBeLessThan(56);
});
