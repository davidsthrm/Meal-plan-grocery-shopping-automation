/**
 * The week as a board on a wide screen, where a meal is picked up and put on another place
 * of its week. What a drop does is `moveMeal` (`move-meal.ts`); this is where it lands.
 */

/** A place of the board as it lies on the screen, in pixels: "<date>.<meal>". */
export interface PlaceBox {
  key: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The place a point lies over, or none between the places or beside the board. */
export function placeAt(x: number, y: number, boxes: readonly PlaceBox[]): string | null {
  const box = boxes.find(
    (place) => x >= place.left && x <= place.right && y >= place.top && y <= place.bottom,
  );
  return box?.key ?? null;
}

/**
 * Whether a pointer has gone further than `distance` from where it was pressed: a mouse
 * picks a meal up after a few pixels, and a finger that moves before its hold scrolls.
 */
export function movedPast(
  from: { x: number; y: number },
  to: { x: number; y: number },
  distance: number,
): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > distance;
}
