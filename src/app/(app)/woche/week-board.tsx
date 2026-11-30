"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { lessMotion } from "@/components/action-sheet";
import { UndoBar, type Toast } from "@/components/undo-bar";
import { movedPast, placeAt, type PlaceBox } from "@/domain/board";
import type { IsoDate } from "@/domain/dates";
import { moveMeal } from "@/domain/move-meal";
import type { Meal } from "@/domain/plan";
import { dropText } from "@/lib/plan-text";
import { moveSlot } from "./actions";
import type { GridMeal } from "./move-meal";

/** From this width the week is a board: Tailwind's `lg`, a laptop or an iPad held across. */
export const BOARD = "(width >= 64rem)";

/** How long a finger holds a meal before it is picked up: shorter, and a scroll lifted it. */
const HOLD_MS = 350;
/** How far a mouse moves before a press is a drag, and a finger before its hold is a scroll. */
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 8;
/** How long a meal takes to land or to go back: under the house's 300ms, on `--ease-out`. */
const SETTLE_MS = 200;

interface Press {
  id: number;
  x: number;
  y: number;
  cell: HTMLElement;
  /** A mouse picks a meal up once it moves; a finger once it has held still. */
  mouse: boolean;
  timer: number;
}

interface Drag {
  id: number;
  /** Where it was grabbed: the meal follows the pointer from there. */
  x: number;
  y: number;
  cell: HTMLElement;
  /** The meal's place before it was lifted, and the sheet the caption is placed in. */
  rect: DOMRect;
  sheet: DOMRect;
  boxes: PlaceBox[];
  moving: GridMeal;
  over: string | null;
}

/**
 * The days of the week, which from 64rem on stand as a board (`.week-board`), and while
 * planning a meal there is picked up and put on another place of its week: a mouse after a
 * few pixels, a finger after a short hold, so that scrolling and tapping keep working. It
 * follows the pointer from where it was grabbed (transform only), the places it can go to
 * are shown, and the one under the pointer says what a drop does. Dropped, it lands at once
 * and the server moves it (`moveSlot`); a refusal puts it back with the rule's sentence.
 * Escape, or a drop beside the places, puts it back. A click on a meal opens its pen, and so
 * does a right-click; the pen's "Auf einen anderen Tag" is the way by keyboard. Below 64rem
 * it is the list it was.
 */
export function WeekBoard({
  id,
  className,
  week,
  meals,
  planning,
  children,
}: {
  id: string;
  className: string;
  week: IsoDate;
  /** Every meal of the week, as `moveMeal` asks for them. */
  meals: GridMeal[];
  /** Meals can be moved: the plan is not saved and no recipe is being placed. */
  planning: boolean;
  children: ReactNode;
}) {
  const board = useRef<HTMLOListElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const latest = useRef(meals);
  const settle = useRef<() => void>(() => {});
  const [toast, setToast] = useState<Toast | null>(null);
  const done = useCallback(() => setToast(null), []);

  // Whatever the server sends is the week as it is now: a meal that landed ahead of the
  // answer gives its place back to the page, before anything is drawn. Refused by the
  // server, the week comes back as it was, and the meal stands where it stood.
  useLayoutEffect(() => {
    latest.current = meals;
    settle.current();
  }, [meals]);

  useEffect(() => {
    const list = board.current;
    const label = caption.current;
    if (!list || !label || !planning) return;
    const wide = window.matchMedia(BOARD);
    let press: Press | null = null;
    let drag: Drag | null = null;
    let pending = false;
    let cancelled = false;
    // Until when a click is the end of a drag, not a tap on the meal.
    let swallow = 0;

    const motion = (element: HTMLElement, transform: string) => {
      element.style.transition = lessMotion()
        ? "none"
        : `transform ${SETTLE_MS}ms var(--ease-out), box-shadow ${SETTLE_MS}ms ease`;
      element.style.transform = transform;
    };
    const release = (element: HTMLElement) => {
      element.style.transform = element.style.transition = element.style.transformOrigin = "";
      delete element.dataset.lifted;
      delete element.dataset.landing;
    };
    const unmark = () => {
      for (const place of list.querySelectorAll<HTMLElement>("[data-over]")) {
        delete place.dataset.over;
        delete place.dataset.refused;
      }
      label.hidden = true;
    };
    const stop = (from: Drag) => {
      delete list.dataset.dragging;
      unmark();
      if (list.hasPointerCapture(from.id)) list.releasePointerCapture(from.id);
    };
    // Back to its place: it travels there, or simply is there for less motion.
    const back = (cell: HTMLElement) => {
      delete cell.dataset.lifted;
      cell.dataset.landing = "";
      motion(cell, "");
      window.setTimeout(() => release(cell), lessMotion() ? 0 : SETTLE_MS);
    };
    const at = (key: string) => {
      const [date, meal] = key.split(".") as [IsoDate, Meal];
      return { date, meal };
    };

    settle.current = () => {
      if (drag) {
        stop(drag);
        release(drag.cell);
        drag = null;
      }
      pending = false;
      for (const cell of list.querySelectorAll<HTMLElement>("[data-lifted], [data-landing]")) {
        release(cell);
      }
    };

    const mark = (from: Drag, over: string | null) => {
      unmark();
      if (!over) return;
      const result = moveMeal(latest.current, from.moving, at(over));
      const place = list.querySelector<HTMLElement>(`[data-place="${over}"]`);
      if (place) {
        place.dataset.over = "";
        if (result.kind === "refused") place.dataset.refused = "";
      }
      label.textContent = dropText(result);
      label.toggleAttribute("data-refused", result.kind === "refused");
      label.hidden = false;
    };

    const follow = (x: number, y: number) => {
      if (!drag) return;
      const dx = x - drag.x;
      const dy = y - drag.y;
      drag.cell.style.transform = `translate(${dx}px, ${dy}px) scale(1.03)`;
      const key = placeAt(x, y, drag.boxes);
      const over = key === `${drag.moving.date}.${drag.moving.meal}` ? null : key;
      if (over !== drag.over) {
        drag.over = over;
        mark(drag, over);
      }
      // Above the meal, where the pointer does not cover it.
      label.style.transform = `translate(${drag.rect.left + dx - drag.sheet.left}px, ${drag.rect.top + dy - drag.sheet.top}px) translateY(-100%)`;
    };

    const lift = (from: Press, x: number, y: number) => {
      window.clearTimeout(from.timer);
      press = null;
      const moving = latest.current.find((meal) => meal.id === from.cell.dataset.slot);
      if (!moving) return;
      // A pointer that is gone already, lifted the moment the hold ran out, picks up nothing.
      try {
        list.setPointerCapture(from.id);
      } catch {
        return;
      }
      const rect = from.cell.getBoundingClientRect();
      const boxes = [...list.querySelectorAll<HTMLElement>("[data-place]")].map((place) => {
        const box = place.getBoundingClientRect();
        return {
          key: place.dataset.place ?? "",
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        };
      });
      // The caption stands in the sheet, beside the days.
      const sheet = (label.parentElement ?? list).getBoundingClientRect();
      drag = {
        id: from.id,
        x: from.x,
        y: from.y,
        cell: from.cell,
        rect,
        sheet,
        boxes,
        moving,
        over: null,
      };
      list.dataset.dragging = "";
      from.cell.dataset.lifted = "";
      from.cell.style.transformOrigin = `${from.x - rect.left}px ${from.y - rect.top}px`;
      from.cell.style.transition = "none";
      label.style.width = `${rect.width}px`;
      follow(x, y);
    };

    const land = (from: Drag, over: string) => {
      const result = moveMeal(latest.current, from.moving, at(over));
      if (result.kind === "refused") {
        back(from.cell);
        setToast({ id: Date.now(), text: dropText(result), undo: null });
        return;
      }
      const place = list.querySelector<HTMLElement>(`[data-place="${over}"]`);
      if (result.kind === "stay" || !place) return back(from.cell);
      // It lands at once, and the meal there takes its place: the server's answer follows.
      const to = place.getBoundingClientRect();
      delete from.cell.dataset.lifted;
      from.cell.dataset.landing = "";
      motion(from.cell, `translate(${to.left - from.rect.left}px, ${to.top - from.rect.top}px)`);
      if (result.kind === "swap") {
        place.dataset.landing = "";
        motion(place, `translate(${from.rect.left - to.left}px, ${from.rect.top - to.top}px)`);
      }
      pending = true;
      const form = new FormData();
      form.set("week", week);
      form.set("date", from.moving.date);
      form.set("meal", from.moving.meal);
      form.set("to", over);
      form.set("brett", "1");
      startTransition(async () => {
        try {
          await moveSlot(form);
        } catch {
          settle.current();
          setToast({ id: Date.now(), text: "Nicht verschoben. Bitte noch einmal.", undo: null });
        }
      });
    };

    const down = (event: PointerEvent) => {
      if (!wide.matches || pending || drag || !event.isPrimary || event.button !== 0) return;
      const target = event.target as Element;
      // Inside the pen's panel, or on a control of the meal other than its pen: theirs.
      if (target.closest("dialog, button:not(.pen-button), input, select, textarea, label, form")) {
        return;
      }
      const cell = target.closest<HTMLElement>("[data-slot][data-place]");
      if (!cell) return;
      const pressed: Press = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        cell,
        mouse: event.pointerType === "mouse",
        timer: 0,
      };
      if (!pressed.mouse) {
        pressed.timer = window.setTimeout(() => {
          if (press === pressed) lift(pressed, pressed.x, pressed.y);
        }, HOLD_MS);
      }
      press = pressed;
    };
    const move = (event: PointerEvent) => {
      if (drag && event.pointerId === drag.id) return follow(event.clientX, event.clientY);
      if (!press || event.pointerId !== press.id) return;
      const to = { x: event.clientX, y: event.clientY };
      if (!movedPast(press, to, press.mouse ? MOUSE_SLOP : TOUCH_SLOP)) return;
      if (press.mouse) return lift(press, to.x, to.y);
      // A finger that moves before its hold scrolls the page.
      window.clearTimeout(press.timer);
      press = null;
    };
    const up = (event: PointerEvent) => {
      if (press && event.pointerId === press.id) {
        window.clearTimeout(press.timer);
        press = null;
        return;
      }
      if (cancelled) {
        cancelled = false;
        swallow = performance.now() + 400;
        return;
      }
      if (!drag || event.pointerId !== drag.id) return;
      const from = drag;
      drag = null;
      swallow = performance.now() + 400;
      stop(from);
      if (from.over) land(from, from.over);
      else back(from.cell);
    };
    const cancel = (event: PointerEvent) => {
      if (press && event.pointerId === press.id) {
        window.clearTimeout(press.timer);
        press = null;
      }
      if (drag && event.pointerId === drag.id) {
        const from = drag;
        drag = null;
        stop(from);
        back(from.cell);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag) return;
      event.preventDefault();
      const from = drag;
      drag = null;
      cancelled = true;
      stop(from);
      back(from.cell);
    };
    // A finger that holds a meal moves it, not the page.
    const hold = (event: TouchEvent) => {
      if (drag) event.preventDefault();
    };
    // The end of a drag is no tap. A tap on a meal, not on its dish or a control, opens its pen.
    const click = (event: MouseEvent) => {
      if (performance.now() < swallow) {
        event.preventDefault();
        event.stopPropagation();
        swallow = 0;
        return;
      }
      if (!wide.matches) return;
      const target = event.target as Element;
      if (target.closest("a, button, input, label, select, textarea, form, dialog")) return;
      // A planned meal's pen, or a suggestion's.
      target.closest(".meal-cell")?.querySelector<HTMLButtonElement>(".pen-button")?.click();
    };
    // A right-click on a meal opens its pen; a finger held on it shows no menu.
    const menu = (event: MouseEvent) => {
      if (press || drag) return event.preventDefault();
      if (!wide.matches) return;
      const target = event.target as Element;
      if (target.closest("dialog")) return;
      const pen = target.closest(".meal-cell")?.querySelector<HTMLButtonElement>(".pen-button");
      if (!pen) return;
      event.preventDefault();
      pen.click();
    };
    // A link or a word is not dragged away by the browser itself.
    const native = (event: DragEvent) => {
      if (wide.matches) event.preventDefault();
    };

    list.addEventListener("pointerdown", down);
    list.addEventListener("pointermove", move);
    list.addEventListener("pointerup", up);
    list.addEventListener("pointercancel", cancel);
    list.addEventListener("touchmove", hold, { passive: false });
    list.addEventListener("click", click, true);
    list.addEventListener("contextmenu", menu);
    list.addEventListener("dragstart", native);
    window.addEventListener("keydown", key);
    return () => {
      if (press) window.clearTimeout(press.timer);
      settle.current();
      settle.current = () => {};
      list.removeEventListener("pointerdown", down);
      list.removeEventListener("pointermove", move);
      list.removeEventListener("pointerup", up);
      list.removeEventListener("pointercancel", cancel);
      list.removeEventListener("touchmove", hold);
      list.removeEventListener("click", click, true);
      list.removeEventListener("contextmenu", menu);
      list.removeEventListener("dragstart", native);
      window.removeEventListener("keydown", key);
    };
  }, [planning, week]);

  return (
    <>
      <ol ref={board} id={id} className={className} data-planning={planning || undefined}>
        {children}
      </ol>
      <p ref={caption} className="board-caption" aria-hidden hidden />
      <UndoBar toast={toast} onDone={done} />
    </>
  );
}
