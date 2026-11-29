"use client";

import { useRouter } from "next/navigation";
import type { KeyboardEvent, ReactNode } from "react";

/**
 * The notes of the week as rows beside the open one, on a wide screen. With a row in focus,
 * arrow up and down open the note above or below, as in a list of a native app. They replace
 * the address instead of adding to the history: Back goes to the note before the keys, as a
 * tap on a row adds one.
 */
export function NoteRows({ children }: { children: ReactNode }) {
  const router = useRouter();
  const openNeighbour = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>("a[data-row]")];
    const at = rows.indexOf(event.target as HTMLAnchorElement);
    const neighbour = at < 0 ? undefined : rows[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (!neighbour) return;
    event.preventDefault();
    neighbour.focus();
    router.replace(neighbour.getAttribute("href")!, { scroll: false });
  };
  return (
    <div className="max-lg:hidden" onKeyDown={openNeighbour}>
      {children}
    </div>
  );
}
