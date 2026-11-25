import { describe, expect, it } from "vitest";
import { movedPast, placeAt, type PlaceBox } from "./board";

describe("placeAt", () => {
  // Two places side by side and one below, with a gap of 2 between them.
  const boxes: PlaceBox[] = [
    { key: "2027-05-17.lunch", left: 0, top: 0, right: 100, bottom: 50 },
    { key: "2027-05-18.lunch", left: 102, top: 0, right: 202, bottom: 50 },
    { key: "2027-05-17.dinner", left: 0, top: 52, right: 100, bottom: 120 },
  ];

  it("is the place the point lies over, edges included", () => {
    expect(placeAt(50, 25, boxes)).toBe("2027-05-17.lunch");
    expect(placeAt(102, 0, boxes)).toBe("2027-05-18.lunch");
    expect(placeAt(100, 120, boxes)).toBe("2027-05-17.dinner");
  });

  it("is none between the places and beside the board", () => {
    expect(placeAt(101, 25, boxes)).toBeNull();
    expect(placeAt(150, 90, boxes)).toBeNull();
    expect(placeAt(-1, 10, boxes)).toBeNull();
  });
});

describe("movedPast", () => {
  it("is a drag once the pointer is further than the distance from where it was pressed", () => {
    const from = { x: 10, y: 10 };
    expect(movedPast(from, { x: 13, y: 10 }, 4)).toBe(false);
    expect(movedPast(from, { x: 13, y: 13 }, 4)).toBe(true);
    expect(movedPast(from, { x: 10, y: 2 }, 8)).toBe(false);
    expect(movedPast(from, { x: 10, y: 1 }, 8)).toBe(true);
  });
});
