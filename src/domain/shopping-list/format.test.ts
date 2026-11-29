import { describe, expect, it } from "vitest";
import {
  formatAmount,
  formatBeside,
  formatLine,
  formatNumber,
  formatPurchase,
  labelFor,
} from "./format";

describe("formatNumber", () => {
  it("uses a decimal comma and at most two decimals", () => {
    expect(formatNumber(2)).toBe("2");
    expect(formatNumber(1.5)).toBe("1,5");
    expect(formatNumber(0.333333)).toBe("0,33");
  });
});

describe("formatAmount", () => {
  it("writes the unit out and pluralises counted units", () => {
    expect(formatAmount({ quantity: 150, unit: "ml" })).toBe("150 ml");
    expect(formatAmount({ quantity: 2, unit: "Stück" })).toBe("2 Stück");
    expect(formatAmount({ quantity: 1, unit: "Dose" })).toBe("1 Dose");
    expect(formatAmount({ quantity: 2, unit: "Dose" })).toBe("2 Dosen");
    expect(formatAmount({ quantity: 3, unit: "EL" })).toBe("3 EL");
  });

  it("switches to kg and l from 1000 up", () => {
    expect(formatAmount({ quantity: 1250, unit: "ml" })).toBe("1,25 l");
    expect(formatAmount({ quantity: 2000, unit: "g" })).toBe("2 kg");
    expect(formatAmount({ quantity: 999, unit: "g" })).toBe("999 g");
  });

  it("says g and ml below 1 kg and 1 l", () => {
    // A drink kept in litres read "0,15 l Haferdrink".
    expect(formatAmount({ quantity: 0.15, unit: "l" })).toBe("150 ml");
    expect(formatAmount({ quantity: 0.125, unit: "l" })).toBe("125 ml");
    expect(formatAmount({ quantity: 0.5, unit: "kg" })).toBe("500 g");
    expect(formatAmount({ quantity: 1, unit: "l" })).toBe("1 l");
    expect(formatAmount({ quantity: 1.25, unit: "kg" })).toBe("1,25 kg");
    expect(formatLine("Haferdrink", { quantity: 0.15, unit: "l" }, null)).toBe("150 ml Haferdrink");
  });
});

describe("formatBeside", () => {
  it("writes a number beside an amount in the amount's scale", () => {
    expect(formatBeside(3, " von ", { quantity: 6, unit: "Stück" })).toBe("3 von 6 Stück");
    expect(formatBeside(2, "–", { quantity: 3, unit: "Zehe" })).toBe("2–3 Zehen");
    // Not "0,1 von 150 ml" or "0,5–630 ml".
    expect(formatBeside(0.1, " von ", { quantity: 0.15, unit: "l" })).toBe("100 von 150 ml");
    expect(formatBeside(0.5, "–", { quantity: 0.63, unit: "l" })).toBe("500–630 ml");
    expect(formatBeside(800, "–", { quantity: 1200, unit: "ml" })).toBe("0,8–1,2 l");
  });
});

describe("formatPurchase", () => {
  it("writes what is counted as a multiplier, a weight or volume with its unit", () => {
    expect(formatPurchase({ quantity: 12, unit: "Stück" })).toBe("12x");
    expect(formatPurchase({ quantity: 200, unit: "ml" })).toBe("200 ml");
    expect(formatPurchase({ quantity: 2, unit: "Packung" })).toBe("2x");
    expect(formatPurchase({ quantity: 600, unit: "g" })).toBe("600 g");
    // It read "1 Bund", "2 Bund" and "6 Scheiben" beside "2x Avocados" (29 November 2026).
    expect(formatPurchase({ quantity: 1, unit: "Bund" })).toBe("1x Bund");
    expect(formatPurchase({ quantity: 2, unit: "Bund" })).toBe("2x Bund");
    expect(formatPurchase({ quantity: 6, unit: "Scheibe" })).toBe("6x Scheiben");
    expect(formatPurchase({ quantity: 2, unit: "Glas" })).toBe("2x Gläser");
    expect(formatPurchase({ quantity: 1, unit: "Becher" })).toBe("1x Becher");
    // A pinch is not bought.
    expect(formatPurchase({ quantity: 2, unit: "Prise" })).toBe("2 Prisen");
  });
});

describe("formatLine", () => {
  it("puts the amount in front of the name and the note behind it", () => {
    expect(formatLine("Karotten", { quantity: 2, unit: "Stück" }, null)).toBe("2x Karotten");
    expect(formatLine("Schalotte", { quantity: 1, unit: "Stück" }, null)).toBe("1x Schalotte");
    expect(formatLine("Crème fraîche", { quantity: 200, unit: "g" }, null)).toBe(
      "200 g Crème fraîche",
    );
    expect(formatLine("Leberkäse", { quantity: 600, unit: "g" }, null)).toBe("600 g Leberkäse");
    expect(formatLine("Garnelen", { quantity: 2, unit: "Packung" }, null)).toBe("2x Garnelen");
    expect(formatLine("Milch", null, "WS 1.29")).toBe("Milch WS 1.29");
    expect(formatLine("Feldsalat", null, null)).toBe("Feldsalat");
  });

  it("writes a tin as so many tins, and a name that says its unit without it", () => {
    // It read "2x Dose gehackte Tomaten" (29 November 2026).
    expect(formatPurchase({ quantity: 2, unit: "Dose" })).toBe("2x Dosen");
    expect(formatLine("Mais (Dose)", { quantity: 1, unit: "Dose" }, null)).toBe("1x Dose Mais");
    expect(formatLine("Kichererbsen", { quantity: 2, unit: "Dose" }, null)).toBe(
      "2x Dosen Kichererbsen",
    );
    // Bought by weight, the name keeps what it says.
    expect(formatLine("Mais (Dose)", { quantity: 140, unit: "g" }, null)).toBe("140 g Mais (Dose)");
    expect(formatLine("Spinat (TK)", { quantity: 600, unit: "g" }, null)).toBe("600 g Spinat (TK)");
  });

  it("does not say a unit word the name already says", () => {
    // It read "1 Blatt Lorbeerblätter" and "1 Knolle Fenchelknolle".
    expect(formatLine("Lorbeerblatt", { quantity: 1, unit: "Blatt" }, null)).toBe(
      "1x Lorbeerblatt",
    );
    expect(formatLine("Lorbeerblätter", { quantity: 2, unit: "Blatt" }, null)).toBe(
      "2x Lorbeerblätter",
    );
    expect(formatLine("Fenchelknolle", { quantity: 2, unit: "Knolle" }, null)).toBe(
      "2x Fenchelknolle",
    );
    expect(formatLine("Kopfsalat", { quantity: 1, unit: "Kopf" }, "groß")).toBe(
      "1x Kopfsalat groß",
    );
    expect(formatLine("Petersilie", { quantity: 1, unit: "Bund" }, null)).toBe(
      "1x Bund Petersilie",
    );
    expect(formatLine("Frühlingszwiebeln", { quantity: 2, unit: "Bund" }, null)).toBe(
      "2x Bund Frühlingszwiebeln",
    );
  });
});

describe("labelFor", () => {
  const forms = { one: "Schalotte", many: "Schalotten" };

  it("takes the singular for one piece only", () => {
    expect(labelFor(forms, "Schalotten", { quantity: 1, unit: "Stück" })).toBe("Schalotte");
    expect(labelFor(forms, "Schalotte", { quantity: 2, unit: "Stück" })).toBe("Schalotten");
    expect(labelFor(forms, "Schalotte", { quantity: 1, unit: "Packung" })).toBe("Schalotten");
    expect(labelFor(forms, "Schalotte", null)).toBe("Schalotten");
  });

  it("takes the singular for one of the unit the name says", () => {
    const leaves = { one: "Lorbeerblatt", many: "Lorbeerblätter" };
    expect(labelFor(leaves, "Lorbeerblätter", { quantity: 1, unit: "Blatt" })).toBe("Lorbeerblatt");
    expect(labelFor(leaves, "Lorbeerblätter", { quantity: 2, unit: "Blatt" })).toBe(
      "Lorbeerblätter",
    );
    expect(labelFor(forms, "Schalotten", { quantity: 1, unit: "Bund" })).toBe("Schalotten");
  });

  it("keeps the label of a line the catalog does not know", () => {
    expect(labelFor(null, "Geschenkpapier", { quantity: 1, unit: "Stück" })).toBe("Geschenkpapier");
  });
});
