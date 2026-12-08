import { expect, test, type Page } from "@playwright/test";
import {
  cookFor,
  onPhone,
  planAsExtra,
  planMeal,
  resetHousehold,
  resetLibrary,
  signIn,
} from "./fixtures";
import { choose, onePane, open, openPen, plan, sheet, tile } from "./helpers";

// A week far enough ahead that every meal of it is still to come.
const WEEK = "2027-03-01";

test.beforeEach(async ({ page }) => {
  await resetHousehold();
  await resetLibrary();
  await signIn(page);
  await onePane(page);
});

/** One kind of grocery on a note picked up. */
const group = (page: Page, note: string, name: string) =>
  sheet(page, note).getByRole("region", { name, exact: true });
const all = (page: Page) => page.getByRole("link", { name: "← Alle Zettel" });
/** "Einkauf erledigt" asks while lines are open: everything was bought. */
const allBought = (page: Page) =>
  page
    .getByRole("dialog", { name: /noch offen$/ })
    .getByRole("button", { name: "Alles gekauft" })
    .click();

const MARKET = "Markt, Samstag, 27. Februar";
const BUTCHER = "Metzger, Montag, 1. März";
const MONDAY = "Supermarkt, Montag, 1. März";
const FRIDAY = "Supermarkt, Freitag, 5. März";
const BAKERY = "Bäcker, Montag, 1. März";
const MARKET_ON_FRIDAY = "Markt, Freitag, 26. Februar";
const DRUGSTORE = "dm, Samstag, 6. März";

test("the week becomes a note for every errand, to pick up and work through @webkit", async ({
  page,
}) => {
  // A long walk: planning, seven notes, ticking, moving, and the plan changed again. The
  // planning and the change are the iPad's and the laptop's.
  test.skip(onPhone(page), "an iPad or a laptop");
  test.setTimeout(150_000);
  await page.goto(`/woche?w=${WEEK}`);
  // The steak for a dinner: a lunch on a working day is bought on the errand before its day.
  await plan(page, "Dienstag Abend", "Pfeffersteak");
  await plan(page, "Dienstag Mittag", "Kartoffelsuppe");
  // A cold supper with bread from the bakery and a cucumber.
  await choose(page, "Montag Abend");
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "Montag Abend: Lebensmittel" }).click();
  await page.getByRole("button", { name: "Brot hinzufügen" }).click();
  await page.getByRole("button", { name: "Gurke hinzufügen" }).click();
  // A chosen food stays in its place, ready to be taken off again.
  await expect(page.getByRole("button", { name: "Gurke entfernen" })).toBeVisible();
  // Two cakes for an invitation, outside the meals.
  await page.goto(`/woche/auswahl?w=${WEEK}&ziel=extra&q=mohn`);
  await page.getByRole("button", { name: "Zitronen-Mohn-Kuchen einplanen" }).click();
  await page.getByRole("button", { name: "Mehr von Zitronen-Mohn-Kuchen" }).click();
  await expect(page.getByRole("region", { name: "Außerdem" })).toContainText("2 Springform");

  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(page.getByRole("heading", { name: "1.–7. März" })).toBeVisible();
  // Every errand with something on it is a note: the market before the week, because it
  // buys for Monday and Tuesday, the supermarket on Monday, and the butcher and the bakery on
  // the day of the meal that needs something from them. Neither has a day of its own.
  // Friday's supermarket, Saturday's market and dm, which the plan never fills, have nothing
  // on them and are left out (dm since 7 December 2026: "Neuer Zettel" opens it).
  await expect(page.getByRole("list", { name: "Zettel" }).getByRole("link")).toHaveCount(4);
  await expect(tile(page, DRUGSTORE)).toHaveCount(0);
  // What is fresh comes from the market, the meat from the butcher on its day before.
  // A note shows its first lines while it lies among the others.
  await expect(tile(page, MARKET)).toContainText("2x Karotten");
  await expect(tile(page, MARKET)).toContainText("1x Gurke");
  await expect(tile(page, BUTCHER)).toContainText("4x Rindersteaks");
  await expect(tile(page, BUTCHER)).not.toContainText("Erledigt");
  await expect(tile(page, FRIDAY)).toHaveCount(0);
  // The supper's bread has a note of its own, for the bakery on that day.
  await tile(page, BAKERY).click();
  await expect(sheet(page, BAKERY)).toContainText("Brot");
  await expect(sheet(page, BAKERY)).not.toContainText("· Bäcker");
  await all(page).click();

  // The market can be done on another day. The note says what speaks against a day: the
  // cucumber is for Monday. Tuesday is asked about, not refused, and offers to buy what is
  // needed before it on Monday's note (7 December 2026). Escape leaves it where it is.
  await tile(page, MARKET).click();
  await page.getByText("An einem anderen Tag einkaufen").click();
  await expect(sheet(page, MARKET)).toContainText("Di 2.: Gurke wird schon am Montag gebraucht.");
  await page.getByRole("button", { name: "Einkauf verlegen auf Dienstag, 2. März" }).click();
  const tuesday = page.getByRole("dialog", { name: "Einkauf am Di 2." });
  await expect(tuesday).toContainText("Gurke");
  await expect(tuesday).toContainText("gebraucht. Wirklich erst am Di 2. kaufen?");
  await expect(tuesday.getByRole("button", { name: "Ja, alles am Di 2." })).toBeVisible();
  await expect(
    tuesday.getByRole("button", {
      name: /^Diese am Mo 1\. · Zettel .+$/,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tuesday).toHaveCount(0);
  await expect(sheet(page, MARKET)).toBeVisible();
  await page.getByRole("button", { name: "Einkauf verlegen auf Freitag, 26. Februar" }).click();
  await expect(sheet(page, MARKET_ON_FRIDAY)).toContainText("2x Karotten");
  // Done there: "Alles gekauft" ticks everything, and the note says so.
  await page.getByRole("button", { name: "Einkauf erledigt" }).click();
  await allBought(page);
  // Beside it, the bar that takes "Einkauf erledigt" back.
  await expect(
    sheet(page, MARKET_ON_FRIDAY).getByRole("status").filter({ hasText: "Erledigt" }),
  ).toBeVisible();
  await all(page).click();
  await expect(tile(page, MARKET)).toHaveCount(0);
  await expect(tile(page, MARKET_ON_FRIDAY)).toHaveAccessibleName(/: erledigt$/);
  // An errand done lies at the foot, apart from what is still to do.
  const friday = { name: new RegExp(`^${MARKET_ON_FRIDAY}`) };
  await expect(
    page.getByRole("list", { name: "Erledigte Zettel" }).getByRole("link", friday),
  ).toHaveCount(1);
  await expect(
    page.getByRole("list", { name: "Zettel", exact: true }).getByRole("link", friday),
  ).toHaveCount(0);
  // Finished moments ago, its stamp is pressed on rather than simply there.
  await expect(tile(page, MARKET_ON_FRIDAY).locator(".stamp-pressed")).toHaveCount(1);

  // Salt is assumed to be at home. What is at home is one list for the whole week.
  await page.getByText("Haben wir schon").click();
  await page.getByRole("button", { name: "Salz doch kaufen" }).click();
  await expect(tile(page, MONDAY)).toContainText("Salz");

  // A note is picked up to work through it.
  await tile(page, MONDAY).click();
  await expect(sheet(page, MONDAY)).toContainText("für Dienstag");
  await expect(group(page, MONDAY, "Obst & Gemüse")).toHaveCount(0);
  // 200 ml and 100 ml of cream: the amount stands in front, the packs are one tap away.
  await expect(sheet(page, MONDAY).getByText("300 ml Sahne")).toBeVisible();
  await expect(group(page, MONDAY, "Gewürze, Öl & Essig")).toContainText("Salz");
  // Two cakes need 8 eggs, bought as a box of ten, on the week's first supermarket day.
  // Where a line comes from is one tap away.
  await sheet(page, MONDAY).getByText("10x Eier").click();
  await expect(page.getByText("Genau: 8 Stück")).toBeVisible();
  await expect(
    page.locator("li:visible", { hasText: /^Außerdem: Zitronen-Mohn-Kuchen$/ }),
  ).toHaveCount(1);

  // Lines written by hand onto the note: one the catalog knows, with its note, and one it
  // does not.
  const write = page.getByLabel("Auf den Zettel schreiben");
  await write.fill("Milch WS 1.29");
  await write.press("Enter");
  await expect(sheet(page, MONDAY).getByText("Milch WS 1.29", { exact: true })).toBeVisible();
  await write.fill("Geschenkpapier");
  await write.press("Enter");
  await expect(sheet(page, MONDAY).getByText("Geschenkpapier", { exact: true })).toBeVisible();

  // The wrapping paper is bought on Friday after all: the arrow moves it to that note. It
  // belongs to no meal, so there is nothing to warn of.
  await sheet(page, MONDAY)
    .getByRole("button", { name: "Geschenkpapier verschieben", exact: true })
    .click();
  const paper = page.getByRole("dialog", { name: "Geschenkpapier verschieben" });
  await paper.getByLabel("Datum wählen").selectOption("2027-03-05");
  await expect(paper.locator(".text-warn")).toHaveCount(0);
  await paper.getByRole("button", { name: "Geschenkpapier auf Fr 5." }).click();
  // On Monday's note it is said, quietly, where it went.
  await expect(
    sheet(page, MONDAY).getByRole("button", { name: "Geschenkpapier: gekauft" }),
  ).toHaveCount(0);
  await expect(sheet(page, MONDAY).getByRole("region", { name: "Verschoben" })).toContainText(
    "Geschenkpapier→ Fr 5.",
  );
  await all(page).click();
  await expect(tile(page, FRIDAY)).toContainText("Geschenkpapier");
  await tile(page, FRIDAY).click();
  await sheet(page, FRIDAY).getByText("Geschenkpapier", { exact: true }).click();
  await expect(sheet(page, FRIDAY)).toContainText("verschoben von Mo 1. Supermarkt");
  await all(page).click();
  // The cream is for lunch on Tuesday. Friday may still be picked, and the form says it is
  // too late.
  // The Metzger is not offered at all: it sells no cream.
  await tile(page, MONDAY).click();
  await sheet(page, MONDAY).getByRole("button", { name: "Sahne verschieben", exact: true }).click();
  const cream = page.getByRole("dialog", { name: "Sahne verschieben" });
  await cream.getByLabel("Datum wählen").selectOption("2027-03-05");
  await expect(cream).toContainText("Sahne wird schon am Dienstagmittag gebraucht.");
  await expect(cream.getByRole("radio", { name: "Metzger" })).toHaveCount(0);
  // Saving asks first, and offers the last note still in time: Monday's, where it is. That
  // leaves it there (7 December 2026).
  await cream.getByRole("button", { name: "Sahne auf Fr 5." }).click();
  await expect(cream).toContainText(
    "Wird am Dienstagmittag gebraucht. Wirklich erst am Fr 5. kaufen?",
  );
  await expect(cream.getByRole("button", { name: "Ja, am Fr 5." })).toBeFocused();
  await cream.getByRole("button", { name: /^Am Mo 1\. kaufen · Zettel / }).click();
  await expect(cream).toHaveCount(0);
  await expect(sheet(page, MONDAY).getByText("300 ml Sahne")).toBeVisible();
  await all(page).click();

  // Ticking off, and the tick survives a change of the plan.
  await tile(page, BUTCHER).click();
  // The last tick on a note finishes its errand, just like the button.
  await page.getByRole("button", { name: "4x Rindersteaks: gekauft" }).click();
  await expect(sheet(page, BUTCHER)).toContainText("1 gekauft");
  await expect(sheet(page, BUTCHER).getByRole("status")).toContainText("Erledigt");
  await page.goto(`/woche?w=${WEEK}`);
  await (await openPen(page, "Dienstag Mittag")).getByRole("button", { name: "Entfernen" }).click();
  // The meal is open again. The soup may still show there as a pale idea, so that is what
  // is looked for, not the absence of its name.
  await expect(open(page, "Dienstag Mittag")).toBeVisible();
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, MARKET_ON_FRIDAY)).not.toContainText("2x Karotten");
  await expect(tile(page, MARKET_ON_FRIDAY)).toHaveAccessibleName(/: erledigt$/);
  await expect(tile(page, BUTCHER)).toHaveAccessibleName(/: erledigt$/);

  // All notes are one file, and every note is a file of its own from its page.
  await expect(page.getByRole("link", { name: "Alle Zettel als PDF" })).toHaveAttribute(
    "href",
    `/einkauf/pdf?w=${WEEK}`,
  );
  for (const address of [
    `/einkauf/pdf?w=${WEEK}`,
    `/einkauf/pdf?w=${WEEK}&zettel=${WEEK}.bakery`,
  ]) {
    const pdf = await page.request.get(address);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }
});

/**
 * A cold supper on Monday with a cucumber, bought at Saturday's market before the week, and
 * that market asked to be done on Tuesday instead: the cucumber would come a day late.
 */
async function marketOnTuesday(page: Page) {
  await page.goto(`/woche?w=${WEEK}`);
  await choose(page, "Montag Abend");
  await page.getByRole("button", { name: "Vesper" }).click();
  await page.getByRole("link", { name: "Montag Abend: Lebensmittel" }).click();
  await page.getByRole("button", { name: "Gurke hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Gurke entfernen" })).toBeVisible();
  await page.goto(`/einkauf?w=${WEEK}`);
  await tile(page, MARKET).click();
  await page.getByText("An einem anderen Tag einkaufen").click();
  await page.getByRole("button", { name: "Einkauf verlegen auf Dienstag, 2. März" }).click();
  const asked = page.getByRole("dialog", { name: "Einkauf am Di 2." });
  await expect(asked).toContainText(
    "Gurke wird am Montag gebraucht. Wirklich erst am Di 2. kaufen?",
  );
  return asked;
}

const MARKET_ON_TUESDAY = "Markt, Dienstag, 2. März";

test("a note moved past a meal with Ja buys that meal's things on the new day", async ({
  page,
}) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  const asked = await marketOnTuesday(page);
  await asked.getByRole("button", { name: "Ja, alles am Di 2." }).click();
  await expect(asked).toHaveCount(0);
  // Bought on Tuesday morning, as the household said: not on Monday's note.
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, MARKET)).toHaveCount(0);
  await expect(tile(page, MARKET_ON_TUESDAY)).toContainText("Gurke");
  await expect(tile(page, MONDAY).filter({ hasText: "Gurke" })).toHaveCount(0);
});

test("a note moved past a meal buys what that meal needs on the last note in time", async ({
  page,
}) => {
  test.skip(onPhone(page), "an iPad or a laptop");
  const asked = await marketOnTuesday(page);
  await asked.getByRole("button", { name: /^Diese am Mo 1\. · Zettel / }).click();
  await expect(asked).toHaveCount(0);
  // The cucumber on Monday's supermarket note, the rest of the market on Tuesday.
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, MARKET)).toHaveCount(0);
  await expect(tile(page, MONDAY)).toContainText("Gurke");
  await expect(tile(page, MARKET_ON_TUESDAY).filter({ hasText: "Gurke" })).toHaveCount(0);
});

test("a meal planned after the shopping leaves the errand done @webkit", async ({ page }) => {
  await planMeal("Kartoffelsuppe", "2027-03-01", "dinner");
  await page.goto(`/einkauf?w=${WEEK}`);
  await tile(page, MONDAY).click();
  await expect(sheet(page, MONDAY)).toContainText("Sahne");
  await page.getByRole("button", { name: "Einkauf erledigt" }).click();
  await allBought(page);
  // Beside it, the bar that takes "Einkauf erledigt" back.
  await expect(
    sheet(page, MONDAY).getByRole("status").filter({ hasText: "Erledigt" }),
  ).toBeVisible();
  // Back home, the soup is planned for Wednesday too. Monday's errand has not bought its
  // cream, and Monday stays done. The week lies ahead, so the Friday before it is still to
  // come and buys it.
  await planMeal("Kartoffelsuppe", "2027-03-03", "dinner");
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, MONDAY)).toHaveAccessibleName(/: erledigt$/);
  await expect(tile(page, "Supermarkt, Freitag, 26. Februar")).toContainText("Sahne");
});

test("what the plan adds after a line is bought is open beside it @webkit", async ({ page }) => {
  await planMeal("Kartoffelsuppe", "2027-03-01", "dinner");
  await page.goto(`/einkauf?w=${WEEK}`);
  await tile(page, MONDAY).click();
  const cream = sheet(page, MONDAY).locator("li.swipe-row").filter({ hasText: "Sahne" });
  // The note's first load may take longer than an expectation waits by itself.
  await expect(cream).toHaveCount(1, { timeout: 20_000 });
  const bought = (await cream.innerText()).match(/\d+ ml Sahne/)?.[0];
  expect(bought).toBeTruthy();
  await page.getByRole("button", { name: "Einkauf erledigt" }).click();
  await allBought(page);
  const done = sheet(page, MONDAY).getByRole("status").filter({ hasText: "Erledigt" });
  await expect(done).toBeVisible({ timeout: 20_000 });

  // Back home the soup is cooked for eight instead of four. The cream that was bought stays
  // what was bought, and as much again is open on the same note, which is no longer done: it
  // stood on no note, the ticked line had simply doubled (review of 29 November 2026).
  await cookFor(8);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await expect(cream).toHaveCount(2);
  await expect(cream.filter({ hasText: bought! })).toHaveCount(2);
  await expect(done).toHaveCount(0);
  await all(page).click();
  await expect(tile(page, MONDAY)).not.toHaveAccessibleName(/: erledigt$/);

  // Cooked for fewer than was bought for: nothing opens, the line says what was bought.
  await cookFor(2);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await expect(cream).toHaveCount(1);
  await expect(cream).toContainText(bought!);
  await expect(done).toBeVisible();
});

test("the drugstore's note is written by hand: what, how many, for whom @webkit", async ({
  page,
}) => {
  await page.goto(`/einkauf?w=${WEEK}`);
  await tile(page, DRUGSTORE).click();
  const dm = sheet(page, DRUGSTORE);
  await expect(dm).toContainText("Noch nichts notiert.");

  await page.getByLabel("Was").fill("Duschgel");
  await page.getByLabel("Menge").fill("2");
  await page.getByLabel("Für wen").fill("Lena");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(group(page, DRUGSTORE, "Körperpflege")).toContainText("2x Duschgel für Lena");

  await page.getByLabel("Was").fill("Klopapier");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(group(page, DRUGSTORE, "Haushalt")).toContainText("Klopapier");

  // Ticked like any line; moving it to a food note is not offered.
  await page.getByRole("button", { name: "2x Duschgel für Lena: gekauft" }).click();
  await expect(dm).toContainText("1 offen, 1 gekauft");
  await dm.getByText("Klopapier", { exact: true }).click();
  await expect(dm.getByText("Lieber woanders kaufen:")).toHaveCount(0);
  await dm.getByRole("button", { name: "Klopapier entfernen" }).click();
  // Not deleted: it is among what was not bought, to be put back on the note.
  await expect(group(page, DRUGSTORE, "Haushalt")).toHaveCount(0);
  await page.reload();
  await expect(dm.getByRole("region", { name: "Nicht gekaufte Einträge" })).toContainText(
    "Klopapier",
  );
});

/** A day as the app writes it, `days` from today in the household's time zone. */
function fromToday(days: (weekday: number) => number): { date: string; monday: string } {
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const today = new Date(`${now}T00:00:00Z`);
  const day = new Date(today.getTime() + days(today.getUTCDay()) * 86_400_000);
  const monday = new Date(day.getTime() - ((day.getUTCDay() || 7) - 1) * 86_400_000);
  return { date: day.toISOString().slice(0, 10), monday: monday.toISOString().slice(0, 10) };
}

test("a note for any place is opened on a day of choice, and put away while empty @webkit", async ({
  page,
}) => {
  const WEDNESDAY_DM = "dm, Mittwoch, 3. März";
  // A choice is a chip: tapped on its visible label, as a finger does.
  const choose = (name: string) =>
    page.locator("label", { has: page.getByRole("radio", { name, exact: true }) }).click();
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, WEDNESDAY_DM)).toHaveCount(0);
  await page.getByText("Neuer Zettel").click();
  await choose("Mittwoch, 3. März");
  await page.getByRole("button", { name: "Zettel anlegen" }).click();
  await expect(sheet(page, WEDNESDAY_DM)).toContainText("Noch nichts notiert.");

  // Empty, it can go again.
  await page.getByRole("button", { name: "Leeren Zettel wegwerfen" }).click();
  await expect(tile(page, DRUGSTORE)).toBeVisible();
  await expect(tile(page, WEDNESDAY_DM)).toHaveCount(0);

  // Written on, it stays among the notes of the week.
  await page.getByText("Neuer Zettel").click();
  await choose("Mittwoch, 3. März");
  await page.getByRole("button", { name: "Zettel anlegen" }).click();
  await page.getByLabel("Was").fill("Zahnpasta");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(sheet(page, WEDNESDAY_DM)).toContainText("Zahnpasta");
  await expect(page.getByRole("button", { name: "Leeren Zettel wegwerfen" })).toHaveCount(0);
  await all(page).click();
  await expect(tile(page, WEDNESDAY_DM)).toContainText("Zahnpasta");
  // The bakery on a Thursday, too.
  await page.getByText("Neuer Zettel").click();
  await choose("Bäcker");
  await choose("Donnerstag, 4. März");
  await page.getByRole("button", { name: "Zettel anlegen" }).click();
  await expect(sheet(page, "Bäcker, Donnerstag, 4. März")).toContainText("Nichts zu kaufen.");
});

test("an empty dm note is hidden, and Neuer Zettel opens that errand's note on its day @webkit", async ({
  page,
}) => {
  const choose = (name: string) =>
    page.locator("label", { has: page.getByRole("radio", { name, exact: true }) }).click();
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(tile(page, MONDAY)).toBeVisible();
  // Nothing on it while Monday's note has something: Saturday's dm takes no room.
  await expect(tile(page, DRUGSTORE)).toHaveCount(0);

  // "Neuer Zettel" still offers dm on its own Saturday, and opens that errand's note.
  await page.getByText("Neuer Zettel").click();
  await choose("dm");
  await choose("Samstag, 6. März");
  await page.getByRole("button", { name: "Zettel anlegen" }).click();
  await expect(page).toHaveURL(/zettel=2027-03-06\.drugstore/);
  await expect(sheet(page, DRUGSTORE)).toContainText("Noch nichts notiert.");
  await all(page).click();
  // One dm note on Saturday, not a second one beside the errand's.
  await expect(
    page.getByRole("list", { name: /Zettel$/ }).getByRole("link", { name: /^dm, / }),
  ).toHaveCount(1);
  await expect(tile(page, DRUGSTORE)).toHaveCount(1);

  // Put away while empty, it is hidden again.
  await tile(page, DRUGSTORE).click();
  await page.getByRole("button", { name: "Leeren Zettel wegwerfen" }).click();
  await expect(tile(page, MONDAY)).toBeVisible();
  await expect(tile(page, DRUGSTORE)).toHaveCount(0);
});

test("a note done is a small tile under Erledigt, with the stamp of who ticked last @webkit", async ({
  page,
}) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await sheet(page, MONDAY).getByRole("button", { name: "Einkauf erledigt" }).click();
  await allBought(page);
  await expect(
    sheet(page, MONDAY).getByRole("status").filter({ hasText: "Erledigt" }),
  ).toBeVisible();
  await all(page).click();
  const done = page
    .getByRole("list", { name: "Erledigte Zettel" })
    .getByRole("link", { name: new RegExp(`^${MONDAY}: erledigt$`) });
  // Its place, its day and the stamp, "✓ Lena": no lines, no counts.
  await expect(done).toContainText("Mo 1.");
  await expect(done.locator(".done-stamp")).toHaveText(/^✓ \S/);
  await expect(done).not.toContainText("Eier");
  await expect(done).not.toContainText("gekauft");
  // Small, as a meal of the week, not a whole note.
  expect((await done.boundingBox())!.height).toBeLessThan(110);
  // A tap opens it as any note.
  await done.click();
  await expect(sheet(page, MONDAY)).toBeVisible();
});

test("what was not bought at the drugstore comes along to its next note @webkit", async ({
  page,
}) => {
  // dm is on Saturdays: the last one is over, the next one is today or later.
  const last = fromToday((weekday) => -((weekday - 6 + 7) % 7 || 7));
  const next = fromToday((weekday) => (6 - weekday + 7) % 7);
  await page.goto(`/einkauf?w=${last.monday}&zettel=${last.date}.drugstore`);
  await page.getByLabel("Was").fill("Deo");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  // The field is emptied once the line is stored; typed into earlier, the next is lost.
  await expect(page.getByRole("button", { name: "Deo: gekauft" })).toBeVisible();
  await page.getByLabel("Was").fill("Shampoo");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await page.getByRole("button", { name: "Shampoo: gekauft" }).click();
  await expect(page.getByRole("region", { name: /^dm, / })).toContainText("1 offen, 1 gekauft");

  // Not bought that day, the deodorant is on the next dm note; the shampoo was bought.
  await page.goto(`/einkauf?w=${next.monday}&zettel=${next.date}.drugstore`);
  const dm = page.getByRole("region", { name: /^dm, / });
  await expect(dm).toContainText("Deo");
  await expect(dm).not.toContainText("Shampoo");
  await page.getByRole("button", { name: "Deo: gekauft" }).click();
  await expect(dm).toContainText("0 offen, 1 gekauft");
});

test("the page opens with the next errand's own note, a tap from the shop @webkit", async ({
  page,
}) => {
  // The next dm is today or later, the only note with something on it. On a Saturday it is
  // a note of the running week, while the page already shows the week ahead.
  const next = fromToday((weekday) => (6 - weekday + 7) % 7);
  await page.goto(`/einkauf?w=${next.monday}&zettel=${next.date}.drugstore`);
  await page.getByLabel("Was").fill("Zahnpasta");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(page.getByRole("button", { name: "Zahnpasta: gekauft" })).toBeVisible();

  await page.goto("/einkauf");
  // First among the notes, under "Nächster Einkauf": the note itself, by the name, the day,
  // the count and the lines a tile shows, with "Jetzt einkaufen" on it.
  const first = page.getByRole("list", { name: "Zettel" }).getByRole("listitem").first();
  const errand = first.getByRole("region", { name: "Nächster Einkauf" });
  const note = errand.getByRole("link", { name: /^dm, .+: 1 offen$/ });
  await expect(note).toContainText("Zahnpasta");
  await expect(note).toContainText("1 offen");
  await expect(errand.getByRole("link")).toHaveCount(2);
  // It stands there once, not again as a tile, and the page never says that nothing is on
  // the notes: from Saturday on the week ahead it shows can still be empty.
  await expect(
    page.getByRole("list", { name: "Zettel" }).getByRole("link", { name: /^dm, .+: 1 offen$/ }),
  ).toHaveCount(1);
  await expect(page.getByText(/nichts auf den Einkaufszetteln/)).toHaveCount(0);
  // A tap on the note opens it, to write on it.
  await note.click();
  await expect(page.getByRole("region", { name: /^dm, / })).toContainText("Zahnpasta");

  // "Jetzt einkaufen" goes straight into that note's view for the shop.
  await page.goto("/einkauf");
  await errand.getByRole("link", { name: "Jetzt einkaufen" }).click();
  await expect(page).toHaveURL(new RegExp(`zettel=${next.date}\\.drugstore`));
  await expect(page.getByRole("dialog", { name: /^Einkaufen: / })).toContainText("Zahnpasta");
});

test("a week with nothing planned has empty notes that say where they come from @webkit", async ({
  page,
}) => {
  await page.goto(`/einkauf?w=${WEEK}`);
  await expect(page.getByText("Noch nichts auf den Einkaufszetteln.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Alle Zettel als PDF" })).toHaveCount(0);
});

test("what ran out at home is noted on a note pulled down over any page @webkit", async ({
  page,
}) => {
  await page.goto("/rezepte");
  const note = page.getByRole("dialog", { name: "Merkzettel" });
  await expect(note).toBeHidden();
  await page.getByRole("link", { name: /^Merkzettel/ }).click();
  // The page stays where it is: the note lies on top of it.
  await expect(note).toBeVisible();
  await expect(page).toHaveURL(/\/rezepte$/);
  await expect(note.getByText("Nichts ist ausgegangen.")).toBeVisible();

  const write = note.getByLabel("Auf den Merkzettel schreiben");
  for (const text of ["Mehl", "Spülmittel"]) {
    await write.fill(text);
    await write.press("Enter");
    await expect(
      note.getByRole("button", { name: `${text} auf den Einkaufszettel` }),
    ).toBeVisible();
  }
  // Written a second time, it is still one entry.
  await write.fill("mehl");
  await write.press("Enter");
  await expect(page.getByRole("link", { name: "Merkzettel, 2 Einträge" })).toBeAttached();

  // One entry goes to the note of the next errand and leaves this one.
  await note.getByRole("button", { name: "Mehl auf den Einkaufszettel" }).click();
  const moved = note.getByRole("status");
  await expect(moved).toContainText("Steht auf dem Einkaufszettel:");
  await expect(note.getByRole("button", { name: "Mehl auf den Einkaufszettel" })).toHaveCount(0);
  // Its link leads to that note, and the yellow one goes back up.
  await moved.getByRole("link").click();
  await expect(page.getByRole("region", { name: /^Supermarkt, / })).toContainText("Mehl");
  await expect(note).toBeHidden();

  // What is left lies among the shopping notes, and a tap pulls the note down again.
  await page.getByRole("link", { name: "← Alle Zettel" }).click();
  await page
    .getByRole("list", { name: "Zettel" })
    .getByRole("link", { name: /Merkzettel/ })
    .click();
  await expect(note).toBeVisible();
  await note.getByRole("button", { name: "Spülmittel streichen" }).click();
  await expect(note.getByText("Nichts ist ausgegangen.")).toBeVisible();
  await note.getByRole("button", { name: "Zurückstecken" }).click();
  await expect(note).toBeHidden();
});

test("the Merkzettel comes down without the keyboard, and the page under it stays", async ({
  page,
}) => {
  await page.goto("/rezepte");
  const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
  // A page is often scrolled a little when the note is pulled down.
  await page.getByRole("heading", { name: "Alle Rezepte" }).scrollIntoViewIfNeeded();
  // Once the page has settled: what streams in above the heading moves it a while.
  let at = 0;
  await expect(async () => {
    const before = await scrolled();
    await page.waitForTimeout(500);
    at = await scrolled();
    expect(at).toBe(before);
  }).toPass();
  expect(at).toBeGreaterThan(0);

  const button = page.getByRole("link", { name: /^Merkzettel/ });
  // Tapped where it is: Playwright's click scrolls the page to the header's button first.
  const { x, y, width, height } = (await button.boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  const note = page.getByRole("dialog", { name: "Merkzettel" });
  await expect(note).toBeVisible();
  // A focused field raised an iPhone's keyboard over the note: the note has the focus.
  await expect(note).toBeFocused();
  await expect(note.getByLabel("Auf den Merkzettel schreiben")).not.toBeFocused();

  // Scrolled beside the note, the page under it does not move, and it did not jump either.
  await page.mouse.move(5, page.viewportSize()!.height - 10);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(300);
  expect(await scrolled()).toBe(at);

  // The escape key puts it back up, where the page still is, and the focus on its button.
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();
  expect(await scrolled()).toBe(at);
  await expect(button).toBeFocused();
  // Without the note the same wheel scrolls the page: the test can tell.
  await expect(async () => {
    await page.mouse.wheel(0, -400);
    expect(await scrolled()).toBeLessThan(at);
  }).toPass({ timeout: 5_000 });
});

test("what one device changes shows on another without reloading @webkit", async ({
  page,
  browser,
  baseURL,
}) => {
  // A second device of the same household, signed in by itself.
  const context = await browser.newContext({ baseURL });
  const other = await context.newPage();
  // One pane, as on this page: beside a note the Merkzettel's row says "1 Eintrag" only.
  await onePane(other);
  await signIn(other);
  await other.goto("/einkauf");
  await expect(other.getByRole("link", { name: "Merkzettel, 0 Einträge" })).toBeVisible();
  // Give the second device the moment it needs to start listening.
  await other.waitForTimeout(2000);

  await page.goto("/woche");
  await page.getByRole("link", { name: /^Merkzettel/ }).click();
  const write = page.getByLabel("Auf den Merkzettel schreiben");
  await write.fill("Hefe");
  await write.press("Enter");
  await expect(page.getByRole("button", { name: "Hefe streichen" })).toBeVisible();

  // The other device shows it without anyone touching it: in the header, and as a note
  // among its shopping notes.
  await expect(other.getByRole("link", { name: "Merkzettel, 1 Eintrag" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(other.getByRole("list", { name: "Zettel" })).toContainText("Hefe");
  await context.close();
});

test("a note written next to a line stays with it @webkit", async ({ page }) => {
  await planMeal("Pfeffersteak", "2027-03-02", "dinner");
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await sheet(page, MONDAY).getByText("200 ml Sahne").click();
  // What an opened line holds runs the width of the note, under the line's actions, not in a
  // narrow column beside them.
  const panel = await sheet(page, MONDAY).locator("details[open] > div").boundingBox();
  const note = await sheet(page, MONDAY).boundingBox();
  expect(panel!.width).toBeGreaterThan(note!.width * 0.7);
  // The note is written with the line's pen.
  await sheet(page, MONDAY).getByRole("button", { name: "Sahne: Menge oder Notiz ändern" }).click();
  const pen = page.getByRole("dialog", { name: "Sahne" });
  await pen.getByLabel("Notiz", { exact: true }).fill("Angebot 1,29");
  await pen.getByRole("button", { name: "Speichern" }).click();
  // The note's own field was called like the field naming the note, and the page broke.
  await expect(sheet(page, MONDAY)).toContainText("Angebot 1,29");
});

test("on a note the bin says what is still at home; only a typed line can be removed @webkit", async ({
  page,
}) => {
  await planMeal("Pfeffersteak", "2027-03-02", "dinner");
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  const row = (text: string) =>
    sheet(page, MONDAY).locator("li.swipe-row").filter({ hasText: text });
  await page.getByLabel("Auf den Zettel schreiben").fill("Lakritzschnecken");
  await page.getByLabel("Auf den Zettel schreiben").press("Enter");
  await expect(row("Lakritzschnecken")).toHaveCount(1);

  // The bin on the note removes nothing: what is not bought there is at home. Nor does its pen.
  await expect(row("200 ml Sahne").getByRole("button", { name: "Sahne entfernen" })).toHaveCount(0);
  await row("200 ml Sahne").getByRole("button", { name: "Sahne: Menge oder Notiz ändern" }).click();
  const cream = page.getByRole("dialog", { name: "Sahne" });
  await expect(cream.getByRole("button", { name: "Speichern" })).toBeVisible();
  await expect(cream.getByRole("button", { name: "Entfernen" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(cream).toHaveCount(0);
  // A line written by hand can still go, from its pen, for a slip of the pen. It was in the
  // menu of a held row until 29 November 2026.
  await row("Lakritzschnecken")
    .getByRole("button", { name: "Lakritzschnecken: Menge oder Notiz ändern" })
    .click();
  await page
    .getByRole("dialog", { name: "Lakritzschnecken" })
    .getByRole("button", { name: "Entfernen" })
    .click();
  await expect(page.getByRole("status")).toContainText("Lakritzschnecken entfernt");

  await row("200 ml Sahne")
    .getByRole("button", { name: "Sahne: haben wir noch, nur diese Woche" })
    .click();
  await expect(row("200 ml Sahne")).toHaveCount(0);
  await page.goto(`/einkauf?w=${WEEK}`);
  await page.getByText("Haben wir schon").click();
  await expect(page.getByRole("button", { name: "Sahne doch kaufen" })).toBeVisible();
});

test("a typed line goes under its kind of grocery @webkit", async ({ page }) => {
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  const write = page.getByLabel("Auf den Zettel schreiben");
  // Named after what describes it, the grapes are still fruit, and still green.
  await write.fill("grüne Trauben");
  await write.press("Enter");
  await expect(group(page, MONDAY, "Obst & Gemüse")).toContainText("grüne Weintrauben");

  // What the catalog does not know is put under a kind by hand, and stays there.
  await write.fill("Lakritzschnecken");
  await write.press("Enter");
  await expect(group(page, MONDAY, "Sonstiges")).toContainText("Lakritzschnecken");
  await sheet(page, MONDAY)
    .getByRole("button", { name: "Lakritzschnecken: Menge oder Notiz ändern" })
    .click();
  const pen = page.getByRole("dialog", { name: "Lakritzschnecken" });
  await pen.getByLabel("Gehört zu").selectOption({ label: "Süßes & Snacks" });
  await pen.getByRole("button", { name: "Speichern" }).click();
  await expect(group(page, MONDAY, "Süßes & Snacks")).toContainText("Lakritzschnecken");

  await page.goto(`/einkauf?w=${WEEK}&zettel=2027-03-05.supermarket`);
  await write.fill("Lakritzschnecken");
  await write.press("Enter");
  await expect(group(page, FRIDAY, "Süßes & Snacks")).toContainText("Lakritzschnecken");
});

test("writing on a note keeps it as it is: a line opened, the field ready @webkit", async ({
  page,
}) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  await sheet(page, MONDAY).locator("li.swipe-row summary").filter({ hasText: "Eier" }).click();
  const opened = sheet(page, MONDAY).locator("details[open]");
  await expect(opened).toHaveCount(1);
  const write = page.getByLabel("Auf den Zettel schreiben");
  // A word the catalog knows, offered while typing: in Safari, Return picked the offer and
  // wrote nothing (audit, 24 November 2026).
  for (const text of ["Kerzen", "Spülmittel"]) {
    await write.fill(text);
    await write.press("Enter");
    await expect(sheet(page, MONDAY).locator("li.swipe-row").filter({ hasText: text })).toHaveCount(
      1,
    );
    // The page was drawn anew: the opened line closed and the keyboard went down.
    await expect(opened).toHaveCount(1);
    await expect(write).toBeFocused();
    await expect(write).toHaveValue("");
  }
});

test("what is at home, and Einkauf erledigt, can be taken back from the bar @webkit", async ({
  page,
}) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  const row = (text: string) =>
    sheet(page, MONDAY).locator("li.swipe-row").filter({ hasText: text });
  const bar = (text: string) => page.getByRole("status").filter({ hasText: text });

  await row("Eier").getByRole("button", { name: "Eier: haben wir noch, nur diese Woche" }).click();
  await expect(row("Eier")).toHaveCount(0);
  await bar("Eier gestrichen").getByRole("button", { name: "Widerrufen" }).click();
  await expect(row("Eier")).toHaveCount(1);
  await page.reload();
  await expect(row("Eier")).toHaveCount(1);

  // A quiet button beside "Jetzt einkaufen", the one green button.
  const done = sheet(page, MONDAY).getByRole("button", { name: "Einkauf erledigt" });
  await expect(done).not.toHaveClass(/btn-primary/);
  const count = sheet(page, MONDAY).getByText(/^\d+ offen/);
  const open = Number((await count.textContent())!.match(/^(\d+)/)![1]);
  await done.click();
  await allBought(page);
  await expect(count).toHaveText(`0 offen, ${open} gekauft`);
  await bar(`${open} Einträge als gekauft`).getByRole("button", { name: "Widerrufen" }).click();
  await expect(count).toHaveText(`${open} offen`);
});

test("Doch kaufen keeps the page at what is at home @webkit", async ({ page }) => {
  await planAsExtra("Zitronen-Mohn-Kuchen", WEEK);
  await page.goto(`/einkauf?w=${WEEK}&zettel=${WEEK}.supermarket`);
  const write = page.getByLabel("Auf den Zettel schreiben");
  await write.fill("Kerzen");
  await write.press("Enter");
  for (const name of ["Eier", "Kerzen"]) {
    const bin = sheet(page, MONDAY).getByRole("button", {
      name: `${name}: haben wir noch, nur diese Woche`,
    });
    await bin.click();
    await expect(bin).toHaveCount(0);
  }
  await page.goto(`/einkauf?w=${WEEK}`);
  await page.getByText("Haben wir schon", { exact: true }).click();
  await page.getByRole("button", { name: "Eier doch kaufen" }).click();
  // It landed at the top of the page, far from the list it was tapped in.
  await expect(page).toHaveURL(/#haben-wir-schon$/);
  await expect(page.getByRole("button", { name: "Kerzen doch kaufen" })).toBeInViewport();
});

test("an entry struck from the Merkzettel can be taken back @webkit", async ({ page }) => {
  await page.goto("/einkauf");
  await page.getByRole("link", { name: /^Merkzettel, / }).click();
  const note = page.getByRole("dialog", { name: "Merkzettel" });
  const write = note.getByLabel("Auf den Merkzettel schreiben");
  await write.fill("Spülmaschinentabs");
  await write.press("Enter");
  const entry = note.getByRole("listitem").filter({ hasText: "Spülmaschinentabs" });
  await expect(entry).toHaveCount(1);
  // Where it goes stays together: "Sa / 28. dm" broke in the middle.
  const where = entry.locator(".muted");
  expect(await where.evaluate((element) => element.getClientRects().length)).toBe(1);

  // A cross tapped by mistake lost the entry for good.
  await note.getByRole("button", { name: "Spülmaschinentabs streichen" }).click();
  await expect(entry).toHaveCount(0);
  const struck = note.getByRole("status").filter({ hasText: "Spülmaschinentabs gestrichen" });
  await struck.getByRole("button", { name: "Widerrufen" }).click();
  await expect(entry).toHaveCount(1);

  // Without a connection the note says why nothing happens.
  await page.context().setOffline(true);
  await expect(note).toContainText("Offline: Das geht erst wieder mit Verbindung.");
  await page.context().setOffline(false);
});
