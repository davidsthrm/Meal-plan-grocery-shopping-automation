"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { answer, arrange, offered, QUESTIONS, WORDS } from "@/domain/library/filter-questions";
import {
  isOn,
  pendingHref,
  tap,
  type ChoiceGroup,
  type Tapped,
} from "@/domain/library/pending-choices";
import { ActionSheet, useCloseSheet } from "./action-sheet";
import { ChevronIcon, FilterIcon, TickIcon } from "./icons";
import type { PanelGroup } from "./recipe-filters";

interface Taps {
  /** The page as the server drew it: its path and search. */
  now: string;
  groups: readonly ChoiceGroup[];
  tapped: Tapped;
  record: (tapped: Tapped) => void;
}

const Pending = createContext<Taps | null>(null);

/** What is on in these groups, with the taps on their way: the labels, in their order. */
function onIn(taps: Taps, groups: readonly PanelGroup[]): string[] {
  return groups.flatMap((group) => {
    const of = taps.groups.find((entry) => entry.key === group.key)!;
    return group.options
      .filter((option) => isOn(taps.tapped, of, option.key))
      .map((option) => option.label);
  });
}

function useOn(...groups: PanelGroup[]): string[] {
  return onIn(useContext(Pending)!, groups);
}

/**
 * The filter of a list of recipes (`FilterBar`), both ways at once; the stylesheet shows one.
 * From the tablet width on, words in the search row ("Zeit", "Ernährung", "Zutat", "Mehr"),
 * each opening a short list at it; on a phone "Filter", which opens one sheet from the foot.
 * The choices tapped while the server has not answered yet are kept here: a choice is on
 * the moment it is tapped, and the next one leads where both lead.
 */
export function FilterChoices({
  groups,
  total,
  noun,
  reset,
  compact,
}: {
  groups: readonly PanelGroup[];
  total: number;
  noun: [string, string];
  reset: string | null;
  /** Beside a button of the page's own: "Filter" is its sign alone on a phone. */
  compact: boolean;
}) {
  const search = useSearchParams().toString();
  const now = `${usePathname()}${search ? `?${search}` : ""}`;
  const [taps, setTaps] = useState<{ now: string; tapped: Tapped }>({ now, tapped: [] });
  // Once the server has answered, what was tapped is in the page it drew.
  const tapped = taps.now === now ? taps.tapped : [];
  const value: Taps = {
    now,
    groups: groups.map((group) => ({
      key: group.key,
      single: group.single,
      choices: group.options.map(({ key, on, href }) => ({ key, on, href })),
    })),
    tapped,
    record: (next) => setTaps({ now, tapped: next }),
  };

  return (
    <Pending value={value}>
      <Words groups={groups} reset={reset} />
      <SheetButton
        groups={groups}
        total={total}
        noun={noun}
        reset={reset}
        on={onIn(value, groups).length}
        compact={compact}
      />
    </Pending>
  );
}

/**
 * A choice to tap, one line of a list: its box, its name and how many recipes it leaves. On
 * at once, and its link leads where the taps before it, still on their way, lead too.
 * Without a script it is a plain link from the page as it was drawn.
 */
function ChoiceLine({ group, option }: { group: string; option: PanelGroup["options"][number] }) {
  const pending = useContext(Pending)!;
  const of = pending.groups.find((entry) => entry.key === group)!;
  const next = tap(pending.tapped, of, option.key);
  const on = isOn(pending.tapped, of, option.key);
  return (
    <Link
      href={pendingHref(pending.now, pending.groups, next)}
      scroll={false}
      className="filter-line"
      aria-pressed={on}
      onClick={(event) => {
        // Opened elsewhere, it changes nothing here.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        pending.record(next);
      }}
    >
      <span className="tickbox" data-on={on} aria-hidden>
        <TickIcon />
      </span>
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
      <span className="filter-line-count">{option.count}</span>
    </Link>
  );
}

/** A group's choices as lines to tick, those with nothing behind them left out. */
function ChoiceLines({ group }: { group: PanelGroup }) {
  const lines = offered(group.options);
  return (
    <div role="group" aria-label={group.title} className="filter-lines">
      {lines.length === 0 ? (
        <p className="filter-none">Nichts passt dazu.</p>
      ) : (
        lines.map((option) => <ChoiceLine key={option.key} group={group.key} option={option} />)
      )}
    </div>
  );
}

/** The switches of "Auswahl" as lines, while any of them has recipes behind it or is on. */
function Switches({ group }: { group: PanelGroup | null }) {
  return group && offered(group.options).length > 0 ? <ChoiceLines group={group} /> : null;
}

/** A question as one line, its answer at the right, that unfolds to its choices in place. */
function Fold({ group }: { group: PanelGroup }) {
  const on = useOn(group);
  return (
    <details className="filter-fold">
      <summary>
        <span>{group.title}</span>
        <span className={`filter-answer ${on.length > 0 ? "filter-answer-on" : ""}`}>
          {answer(on)}
        </span>
        <span aria-hidden className="filter-chevron" />
      </summary>
      <ChoiceLines group={group} />
    </details>
  );
}

/** The folds of the groups that have something to choose. */
function Folds({ groups }: { groups: readonly PanelGroup[] }) {
  return groups
    .filter((group) => offered(group.options).length > 0)
    .map((group) => <Fold key={group.key} group={group} />);
}

/** Room kept to the screen's edges by a word's list. */
const EDGE = 12;

/**
 * From the tablet width on: the words in the search row, each a list at it. One list is open
 * at a time; a tap beside it, Escape, or another word closes it, and the tap beside it lands
 * on nothing. The lists are `<details>`, not the browser's popover: on the family's iPad a
 * tap on "Filter", which opened one, did nothing (November 2026).
 */
function Words({ groups, reset }: { groups: readonly PanelGroup[]; reset: string | null }) {
  const row = useRef<HTMLDivElement>(null);
  const { switches, first, rest } = arrange(
    groups,
    WORDS.map((word) => word.key),
  );
  const more = [...(switches ? [switches] : []), ...rest];

  useEffect(() => {
    const element = row.current!;
    const words = () => [...element.querySelectorAll<HTMLDetailsElement>("details[data-word]")];
    // A list never leaves the screen at either side, nor past its foot: it scrolls inside.
    const place = (word: HTMLDetailsElement) => {
      const list = word.querySelector<HTMLElement>(".filter-menu");
      if (!list) return;
      list.style.left = "";
      list.style.maxHeight = "";
      const box = list.getBoundingClientRect();
      const shift = Math.max(Math.min(0, innerWidth - EDGE - box.right), EDGE - box.left);
      list.style.left = `${shift}px`;
      list.style.maxHeight = `min(26rem, ${Math.max(160, innerHeight - box.top - EDGE)}px)`;
    };
    const toggled = (event: Event) => {
      const word = event.target as HTMLDetailsElement;
      if (!word.matches("details[data-word]") || !word.open) return;
      for (const other of words()) if (other !== word) other.open = false;
      place(word);
    };
    const clicked = (event: MouseEvent) => {
      const open = words().find((word) => word.open);
      const target = event.target as Node;
      if (!open || open.contains(target)) return;
      open.open = false;
      // Another word or "Zurücksetzen" does what it does; anything else only closes the list.
      if (!element.contains(target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const pressed = (event: KeyboardEvent) => {
      const open = words().find((word) => word.open);
      if (event.key !== "Escape" || !open) return;
      // Only the list: in a meal's pane Escape closed the pane with it (6 December 2026).
      event.preventDefault();
      open.open = false;
      open.querySelector("summary")?.focus();
    };
    const resized = () => {
      const open = words().find((word) => word.open);
      if (open) place(open);
    };
    element.addEventListener("toggle", toggled, true);
    document.addEventListener("click", clicked, true);
    document.addEventListener("keydown", pressed);
    window.addEventListener("resize", resized);
    return () => {
      element.removeEventListener("toggle", toggled, true);
      document.removeEventListener("click", clicked, true);
      document.removeEventListener("keydown", pressed);
      window.removeEventListener("resize", resized);
    };
  }, []);

  return (
    <div ref={row} className="hidden tablet:contents">
      {first.map((group) => (
        <Word
          key={group.key}
          group={group}
          word={WORDS.find((word) => word.key === group.key)!.word}
        />
      ))}
      {more.length > 0 && <More switches={switches} rest={rest} />}
      {reset && (
        <Link
          href={reset}
          scroll={false}
          className="link link-quiet inline-flex min-h-11 flex-none items-center px-1 text-sm"
        >
          Zurücksetzen
        </Link>
      )}
    </div>
  );
}

/** A word that reads its answer once something is on, and looks on then; `word` for a screen reader. */
function WordHead({ word, shown, on }: { word?: string; shown: string; on: boolean }) {
  return (
    <summary className={`btn filter-word-head ${on ? "chip-on" : ""}`}>
      {on && word && <span className="sr-only">{word}: </span>}
      <span className="min-w-0 truncate">{shown}</span>
      <ChevronIcon />
    </summary>
  );
}

function Word({ group, word }: { group: PanelGroup; word: string }) {
  const on = useOn(group);
  return (
    <details className="filter-word" data-word={word}>
      <WordHead word={word} shown={on.length > 0 ? on.join(", ") : word} on={on.length > 0} />
      <div className="filter-menu">
        <ChoiceLines group={group} />
      </div>
    </details>
  );
}

/** "Mehr": the switches as lines, then every other group as a line that unfolds. */
function More({ switches, rest }: { switches: PanelGroup | null; rest: readonly PanelGroup[] }) {
  const on = useOn(...(switches ? [switches] : []), ...rest).length;
  return (
    <details className="filter-word" data-word="Mehr">
      <WordHead shown={on > 0 ? `Mehr · ${on}` : "Mehr"} on={on > 0} />
      <div className="filter-menu">
        <Switches group={switches} />
        <Folds groups={rest} />
      </div>
    </details>
  );
}

/** On a phone: "Filter" in the search row, with how many are on, and the sheet it opens. */
function SheetButton({
  groups,
  total,
  noun,
  reset,
  on,
  compact,
}: {
  groups: readonly PanelGroup[];
  total: number;
  noun: [string, string];
  reset: string | null;
  on: number;
  compact: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`btn filter-open tablet:hidden ${on > 0 ? "filter-open-on" : ""} ${compact ? "max-sm:px-3" : ""}`}
        aria-label={on > 0 ? `Filter, ${on} an` : "Filter"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <FilterIcon />
        <span className={compact ? "max-sm:sr-only" : "max-[22rem]:sr-only"}>Filter</span>
        {on > 0 && <span className="filter-on-count">{on}</span>}
      </button>
      {open && (
        <ActionSheet title="Filter" closeLabel="Fertig" onClose={() => setOpen(false)}>
          <Sheet groups={groups} total={total} noun={noun} reset={reset} />
        </ActionSheet>
      )}
    </>
  );
}

/**
 * The phone's sheet: the switches, the five questions each one line with its answer, and
 * "Weitere Filter" for the rest; folded, it fits one screen. At its foot, always in view,
 * the button that shows the list.
 */
function Sheet({
  groups,
  total,
  noun,
  reset,
}: {
  groups: readonly PanelGroup[];
  total: number;
  noun: [string, string];
  reset: string | null;
}) {
  const { switches, first, rest } = arrange(groups, QUESTIONS);
  return (
    <>
      <div className="filter-sheet">
        <Switches group={switches} />
        {first.map((group) => (
          <Fold key={group.key} group={group} />
        ))}
        <Further groups={rest.filter((group) => offered(group.options).length > 0)} />
      </div>
      <div className="filter-sheet-foot">
        {reset && (
          <Link
            href={reset}
            scroll={false}
            className="link link-quiet inline-flex min-h-11 flex-none items-center px-1 text-sm"
          >
            Zurücksetzen
          </Link>
        )}
        <ShowList>
          {total === 1 ? `1 ${noun[0]} anzeigen` : `${total} ${noun[1]} anzeigen`}
        </ShowList>
      </div>
    </>
  );
}

/** "Weitere Filter": what it holds by name, or what is on in there, unfolding to its groups. */
function Further({ groups }: { groups: readonly PanelGroup[] }) {
  const on = useOn(...groups);
  if (groups.length === 0) return null;
  return (
    <details className="filter-fold">
      <summary>
        <span className="flex-none">Weitere Filter</span>
        <span className={`filter-answer ${on.length > 0 ? "filter-answer-on" : ""}`}>
          {on.length > 0 ? on.join(", ") : groups.map((group) => group.title).join(", ")}
        </span>
        <span aria-hidden className="filter-chevron" />
      </summary>
      <div className="filter-further">
        <Folds groups={groups} />
      </div>
    </details>
  );
}

function ShowList({ children }: { children: ReactNode }) {
  const close = useCloseSheet();
  return (
    <button type="button" className="btn btn-primary min-w-0 flex-1" onClick={close}>
      {children}
    </button>
  );
}
