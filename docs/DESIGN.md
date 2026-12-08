# Design

How Essensplan looks and moves, and why: the household's decisions, with the incidents behind
them, and how to work on the look. UI text is German; this document is English.

## Principles

- Calm and structured: warm paper, dark ink, one green accent, generous spacing, no pictures
  needed. One sans-serif family for everything. No serif typeface: the household does not
  want the look of an AI product (twice: the user asked for no serif font on 2026-10-12, and
  the system typeface was left out of the proposals taken over on 19 October 2026).
- The typeface is Figtree, served by the app itself (`next/font/google` in the root layout,
  `--font-sans`), in two weights: 500 for the text, 700 for what stands out (Tailwind's
  `font-normal` is the 500, `font-semibold` the 700). The household picked it on 22 November
  2026: the app should not "look like any other app", and the system's own typeface, or
  Avenir Next before it, is what every other app has. The service worker keeps its files
  for the shop with the scripts and styles (`/_next/static/`).
- Five sizes and no others (`--text-*` in `@theme`): 26px a title and the greeting, set a
  little tight (`-0.015em`); 19px the name of a dish or a note; 16px the text (at 500);
  15px what is said beside it; 13px a small label. Tailwind's sizes in use fall onto them
  (`text-xl` is 19, `text-2xl` and `text-3xl` are 26), and `tracking-tight` is a hair
  (`-0.01em`): tight tracking on every heading reads as machine-made. A dish's name on the
  week is 16px on a phone and 19px from `sm` on: beside the stepper, at 19px it broke into
  syllables ("Cur-rysahne"). The card "Heute" is the exception: no stepper stands beside
  its dishes, so they are 19px on a phone too (`.today-card`). A dish's name breaks only
  where a compound joins, "Kartoffel-suppe", with four letters at least on either side
  (`.dish-name`), never "Lasa-gne". Text in a field stays 16px at least (see "Controls and
  sizes").
  The only sizes outside the scale are the greeting on the week plan, 30px (`.greeting`:
  at 26px it did not read easily on the phone or the iPad, 23 November 2026; the day above
  it went from 15 to 16px and the week's range below it from 16 to 19px), what is drawn
  inside a chart (the donut's figure, in the units of its SVG) and the root of 17px that the
  spacing is measured in.
- On an iPhone and an iPad the writing is as large as the device's text size says (Settings,
  "Anzeige & Helligkeit", "Textgröße"). The root takes the system's size for text
  (`font: -apple-system-body` on `html`), 17px as shipped, and the sizes above and every
  distance are shares of the root (`--text-lg` is `calc(1rem * 19 / 17)`), so a page grows
  or shrinks as a whole and the px named in this doc are the ones at 17px. Decided on 25
  November 2026: the app does not zoom, so the device's setting is the one way to larger
  writing. The rule asks for one of Apple's touch devices (`-webkit-touch-callout`), because
  a Mac's size for text is 13px; a laptop and an Android phone keep 17px. A size is
  therefore never written in px, the greeting's 30 neither. Paper does not follow: print
  sets its own root and the server draws the PDFs. In the header's line on an iPad the room
  beside each word is capped by the screen's width (`min(0.85rem, 1.8vw)`): at the largest
  size the line was 27px wider than an iPad upright. What does not hold yet at the largest
  sizes stands in [STATUS.md](STATUS.md#known-bugs-and-risks).
- No headings in capitals with wide letter spacing: the household reads them as machine-made.
  A small label (`.eyebrow`) is written as it is spelled.
- Words on the screen say something concrete or are left out. No filler such as "for
  variety" or "just for you"; a suggestion without a reason shows none. (The incident: page
  and recipe titles were set in a system serif, and "Zur Abwechslung" was shown under every
  suggestion that had no specific reason. The user wrote: "please dont use the serif claude
  font. use anouther modern one instead. also please no generic statements from ai!")
- Keep the palette pastel: the household asked for that. The page is the paper, and the
  colours of the kinds are small marks on it (see "Section colours" and "Colours of kinds").
- What the household wants: clean, easy to use, structured, not too fancy but still premium.

## Paper and notes

A few things are borrowed from the handwritten notes the app replaces, and only these:

- The week plan and every shopping list are a sheet of a pad (`.sheet`: holes along the top,
  two more sheets underneath). A hole that does not fit whole is left out, with the same
  margin on both sides: at most widths the last one was cut in half at the right edge
  (audit, 24 November 2026).
- A list has ruled lines and a margin (`.ruled`) with a tick made by a pen (`.tickbox`).
- What ran out at home is written on a yellow note stuck on with tape (`.note`), as narrow
  as a real sticky note (`RestockNote`, 18rem, about 300px). "+" writes on it; each entry
  is one line: its name, where it will go in small muted words, the sign of the shopping
  notes (`ListIcon`) for "Auf den Einkaufszettel" and the cross, each sign 44px. One
  link at its foot, "Alle auf den Einkaufszettel". Chosen on 22 November 2026: with a pill
  under every entry, a caption and a green button, the note was a page of buttons.
- A typed meal still without a recipe is filled amber and says so, with "+ Rezept"; a
  planned meal is filled pale green, an open one is the paper (7 December 2026).
- Today is marked with a highlighter (`.marked`), "Heute" beside it in the green, far enough
  away for the mark to reach past the name. A drawn stroke of the same highlighter marks the
  open section in the header.
- No handwriting typeface. On real paper only a note's ruled lines are printed, faint, as in
  its PDF.
- The pad's two sheets under a `.sheet` are a shade darker than the top one, with a soft
  shadow beneath, and the ruled lines (`--color-rule`) a step stronger. Chosen on 23
  November 2026: the household found the white app without life ("add a little bit more
  life and detail"), and drafts of it injected on the real app were too faint to see on a
  phone.
- The paper has no grain. A fine noise of darker and lighter specks (`--paper-grain`) came
  with the sheets on 23 November 2026; on 24 November David found the grain together with
  the sections' colours too much, even fainter, and it went.
- An empty place shows the pictogram of what would be there, large and pale
  (`.empty-picture`), above what it says: an empty note its place's picture, the shopping
  page with nothing on it the cart, an empty Merkzettel a basket, no favourites a pot,
  nothing found a book. Same day, same reason: an empty page read as broken. An empty week
  has none: a plate behind the sheet's first day ran into the suggestion's text, and an
  empty week shows its suggestions anyway (David, 24 November 2026).
- Beside such a pictogram stands only what a person needs, and a way on: "Nichts ist
  ausgegangen.", "Noch nichts notiert.", "Kein Rezept passt dazu.", a link "Rezepte
  entdecken" under the pot. No sentence that says the obvious, repeats the heading or the
  picture, or describes the screen's buttons (David, 24 November 2026: the Merkzettel page
  explained its buttons in two sentences under the note).
- The week's "Heute" stands a little above the page, the one strong element there
  (`.today-card`: a little shadow, today's dishes at 19px with their kind's dot; on a phone
  one under the other, each on a whole line and breaking between words only, side by side
  from `sm` on).
- Einkauf opens with the next errand's own note, first, as the other notes look (holes,
  its supermarkets or place, its day, how much is open, its first lines), under a small
  "Nächster Einkauf" and with "Jetzt einkaufen" on the note (`NoteTile` with the button as
  its child, beside its link as the heart beside a recipe card's; `.next-errand`). It lies
  straight, in a row of its own, as wide as one of the notes. On 23 November 2026 the next
  errand was a large block of its own above the notes; David (24 November) could not see
  which note it meant. The rule is in
  [SHOPPING.md](SHOPPING.md#when-an-errand-is-done-and-the-order-of-the-notes).

The shopping notes of a week:

- They lie next to each other as small notes, a little askew (`.tiles`), each with the
  pictogram of its place on that place's pastel (`PLACE_LOOK`). One is picked up to work
  through it and comes closer (`.zoom-in`). The household found one long page of lists
  unstructured.
- Each tile is turned as one layer (`will-change`), at rest as under the finger, and the
  holes of a sheet are elements (`SheetHoles`), not a repeated background: either way round,
  the holes lay askew to the note and jumped when it was lifted.
- A note is as tall as what is on it, and one with nothing on it is a slim strip with its
  place, its day and "Nichts zu kaufen": a full sheet for every note, empty or with one line,
  made the shopping page twice as long as it needed to be (October 2026). Such a strip is
  shown only where it was opened by hand to be written on or in a week with nothing on any
  note (`arrangeNotes`). The empty dm note is no exception since 7 December 2026: it took a
  whole note's room on most days, and "Neuer Zettel" opens it
  ([SHOPPING.md](SHOPPING.md#when-an-errand-is-done-and-the-order-of-the-notes)).
- A note done lies under "Erledigt" as a small tile (`DoneTile`), as a meal of the week is:
  a soft fill of the green's pastel with a small radius, no edge, no holes, no shadow, not
  askew; the supermarkets' logos (24px) or the place's pictogram, the name, the day in few
  letters ("Mo 1.", "Heute") pale, and the stamp of who made the last tick at full strength,
  "✓ Lena" ("✓ Erledigt" where nobody is named), in the green with a thin edge and a slight
  slant (`.done-stamp`). No lines and no counts. Two in a row on a phone, three, four or five
  where there is room. Beside the open note from 64rem the same three things are one compact
  row (`.done-row`), the stamp where the count stands on the other rows. Chosen on 7
  December 2026: as full notes with a large stamp the errands done took as much room as
  those still to shop.
- On a note for several supermarkets each shop's head is set apart from the kinds of
  grocery (`Sections` in `ticked-last.tsx`), on the note, in the view for the shop and on
  paper: a gap of 2rem before every shop after the first, a heavy rule of 2px in the text's
  colour above the head (`border-current`, black on paper) in place of a thin line of the
  paper's under it, the name at `text-lg` and the logo at 36px, and at the right how many of
  the shop's lines are open in muted figures. Chosen on 7 December 2026: with a thin line
  under a name of the text's size and the gap of a kind of grocery, the ruled line looked
  like one of the note's own and a new shop read as one more kind of grocery. The PDF of the
  notes draws the same: a 24pt gap, a 2pt rule above the name, the open count at the right
  (`shoppingListPdf`).
- A screen reader names a note's tile, the next errand's too, by what it shows: "Aldi &
  Rewe, Montag, 23. November", not "Supermarkt", which is nowhere on it (`shownName`;
  audit, 24 November 2026).
- Beside the open note on a wide screen the notes are rows on the paper, without an edge or a
  card (`.note-row`): the head a tile has, its pictogram or logos, its place and its day, and
  how much is open at the end. The open one lies on the tint of a button, as a selected row
  of a native list; a press deepens it, nothing shrinks. The open note beside them is the
  pad's sheet. Another one chosen is there at once, fading in over 100ms, not picked up from
  95% as on a phone: scaling in on every tap read as a web page's effect (25 November 2026).
  Beside the notes the week is the page's heading and the note's title one under it (`h2`);
  a note's own page below 64rem keeps it as the page's heading.
- "Neuer Zettel" and "Haben wir schon" under the notes are rows to open, 44px tall under a
  hairline, not white cards with an edge: boxes among the notes (audit, 24 November 2026).
- In the view for the shop the tick sits inside its box (`.tickbox-large`); on the note it
  runs past the box like a pen's. The view shows the supermarkets' logos as the note does,
  and the service worker keeps them for the shop: its own Content-Security-Policy (in
  `next.config.ts`) allows `https://*.wikimedia.org` and nothing else from outside.

The paper metaphors in motion:

- The Merkzettel does not open a page: it is pulled down over the open one on a string
  (`NoteDrawer`, a `<dialog>` that holds the note only while it is down), and pushed back up.
  A link to `#merkzettel` pulls it down too. "Zurückstecken" under it is a button of paper
  (`.note-drawer-close`): as white words floating over the dimmed page it did not read as
  something to tap (22 November 2026). From `sm` on it hangs under its button in the
  header, its string from the button's middle (`--note-right`, `--string-x`): from the
  middle of an iPad it hung about 265px from the button, its top over "Favoriten" (audit,
  24 November 2026).
- The Merkzettel comes down with the focus on itself, not on its field (`autofocus` on the
  dialog, and focused by hand after `showModal`, as Chromium focused nothing): the focused
  field raised an iPhone's keyboard over the note before anything was to be written; the
  keyboard comes when the field is tapped. While it is down the page under it does not
  scroll (`html:has(.note-drawer[open])`, `overflow: hidden`), and it stays where it was: on
  an iPhone it scrolled behind the dimming (both 30 November 2026). Escape puts it up and
  gives the focus back to its button.
- Emptying a week sends a rubber over the sheet first (`ResetWeek`, `.erasing`).
- Going on to the next meal tears the meal's page off like a sheet of a pad (a React
  `<ViewTransition>` keyed by the meal, `.note-off` and `.note-on`, started only by that
  link's `transitionTypes`), 240ms on `--ease-out`, the next page settling in at once: on
  curves of its own it took 460ms, on the step a week is planned with up to fourteen times
  in a row (D20, audit, 24 November 2026).
- Asked for less motion, the Merkzettel fades in and out in 160ms without its swing, and
  goes once it has faded: less motion is not none (David, 24 November 2026; it was off, and
  still waited 220ms for a swing it did not make). The rubber is off. The next meal's page
  fades in, 160ms, without travel, where the tear-off was a cut (D18, audit, 24 November
  2026).

## Controls and sizes

- The shared classes (`.btn`, `.field`, `.card`, `.chip`, `.title`, `.eyebrow`) are in the
  `components` layer of `src/app/globals.css`, so a utility class on the same element wins.
- A button or a chip is a soft tint of the ink over whatever it lies on, not a white box with
  an edge, and a pill; only `.btn-primary` is solid, so the one green button on a screen is
  what stands out.
- Pills are for buttons and filter chips only. A way back (`BackLink`, "← Wochenplan") or to
  another page, and every standalone link the size of a finger (`.link.min-h-11`, "Zum
  Wochenplan"), is a plain link: its words in the green, underlined, still 44px tall; the
  arrow of the way back stands without the line. In October 2026 these links became pills on
  the green's pastel so that they read as tappable; on 22 November 2026 the household found
  that with every way somewhere a pill, nothing on a screen said which was a button. A word
  inside a row of signs ("Mehr kochen") stays a word without a line (`.link-quiet`).
- Buttons that belong together stand in one row, also on a phone: where words would break it,
  the lesser ones are a sign with their words as label and title (the plan's Leeren, the
  statistics, the week's arrows, all weeks as a month's calendar), and "Plan speichern" is
  "Speichern" (October 2026). The week's row of arrows is one line on every week at 375px
  too: "Alle Wochen" in words broke it (22 November 2026). The plan's actions too:
  "Vervollständigen", the printer, the rubber and "Speichern" while planning, "Drucken" and
  "Plan bearbeiten" once saved. The printer says "Drucken" in words wherever the row has
  room for it and is its sign alone on a phone only beside "Vervollständigen": with the word
  that row was 400px wide, at 375px a phone has 343 (24 November 2026). The signs are round
  and 2.6rem wide, the words hug theirs closer on a phone, and no line stands between them:
  the household saw them stacked on 23 November 2026. Since 29 November 2026 a phone does
  not plan, and these rows stand on the iPad and the laptop only. While "Woche leeren?" is asked, the question and its two answers stand in place of
  the other actions: beside them they broke the row onto four (audit, 24 November 2026). A
  suggestion's choices are rows of the meal's pane since 30 November 2026, "Übernehmen" in
  the green's words: as a solid green button it stood up to five times on an empty week,
  and "Speichern" was no longer the one green button (D9, audit, 24 November 2026).
- A meal's pen on the week opens a sheet of rows (`ActionSheet` in
  `src/components/action-sheet.tsx`, the same as a note's pen): on a phone from the foot of
  the screen, from the `tablet` variant on a panel 21rem wide that hangs at the pen, below
  it where it fits, else above, its right edge at the pen's, never past the screen's
  edges, placed again when a row unfolds, the page scrolls or the screen turns, as the Merkzettel
  places itself. The panel dims nothing; a tap beside it or
  Escape closes it, and the tap lands on nothing under it. Tab stays inside it, Enter on the
  pen opens it, and the focus goes back to the pen. Its rows are 44px, a sign in front of
  the words, with a tint for a mouse (`.pen-row`). Decided on 25 November 2026: the household
  plans on the iPad and wanted the app thought out for an iPad and a laptop, where a sheet
  across the whole width stood far from the pen it came from. Asked for less motion, it
  fades.
- A meal's pane on an iPad and a laptop (`ActionSheet` as a `pane`, `.action-sheet[data-pane]`,
  [PLANNING.md](PLANNING.md#the-meals-pane)) stands at the right edge, `--pane-width` (21rem)
  wide, from the screen's top to its foot, whatever it holds; a hairline and a rounded corner at its top left, a soft shadow
  towards the page. It comes in from the right in 260ms on `--ease-drawer` and goes back
  there in 200ms; asked for less motion, it fades. It is a dialog that is not modal: nothing
  is dimmed and the page stays in use. Only the week makes room for it (`.week-sheet` ends
  where the pane begins); the header, the greeting and the row of the plan's actions keep
  their width, as a document beside its inspector on an iPad. On the board a day keeps
  7.5rem and the week scrolls sideways where seven do not fit beside the pane: with the
  whole page narrowed, dishes broke into syllables at 1180px, the row of actions wrapped and
  the pane lay over the Merkzettel. The meal is scrolled into sight. The meal is a button over its whole place (`.pen-whole`): under a
  mouse a quiet tint of the ink, pressed or open the green's pastel with a ring of the
  green, both multiplied so that the meal's words stay as dark, so that the week shows which meal the pane is about; an open meal shows a "+" in
  the muted ink at its foot, nothing more; a typed meal without a recipe its "+ Rezept"
  above the button (see "Layout and screens"). Another meal tapped takes the pane without its
  entrance. Escape or "Fertig" closes it, and the focus goes back to the meal. Picked on 30
  November 2026 over signs in the cells, which were too many and too small, and over the
  panel at the meal, which lay over the week.
- A phone's screen has one "Mehr" for what it does not show, at the right end of its head
  beside the heading (`SheetButton`, `btn btn-small`). It opens the pen's sheet
  (`ActionSheet`, its rows `.pen-row`, each a sign and its words). Picked from drafts on 29
  November 2026: the phone's pages were long with what
  only the iPad and the laptop need, and a row of signs without words said little on a
  phone.
- Every control gives a little the moment a finger lands on it (`:active`, a scale of 0.96),
  not only when it lifts, also for whoever asked for less motion: nothing travels. Hover is
  for a mouse or trackpad only, and a press answers on every screen (`:active`).
- While its form is on its way to the server (`SubmitButton`, `data-pending`), a button stays
  pressed and after 150ms shows a small ring instead of its words, and the line of a note it
  belongs to pales: the household tapped again when nothing showed (October 2026).
- The household took over these from previews based on Apple's guidance (October 2026), with
  the parts below:
  - `.capsule`: back, the current one and forward as one control (the week on the plan and on
    the shopping notes, with the next step a word beside it).
  - `.segmented` and `.segment`: two views of one page, the open one raised on the track
    (Mahlzeiten and Außerdem, Entdecken and Regal, Eintippen and Text einfügen).
  - `.stepper`: every stepper of the app, a meal's persons and its extra portions, a recipe's
    persons and an amount on a note, "− 4 +": the two signs in thin rings of 2rem on the
    paper, each button 44px tall, the number between them. Until 30 November 2026 it was a
    grey capsule with large signs, which read as chubby.
- Every control is at least 44px both ways (`min-h-11`, `size-11`, `2.6rem` at the root of
  17px; `min-h-10` is 42.5px). A tag's word on a recipe's page is taller than it looks: its
  link reaches into the line of 44px around it. The seven weekdays of the shopping days share a row and reach into the card's
  edge on a phone, so that each is still 44px wide.
- Text in a field is never under 16px, or Safari zooms into it: `input`, `textarea` and
  `select` take the larger of 16px and the writing around them, also where that writing is
  smaller and on a device set to a smaller text size. The rule stands outside the layers, so
  a size class on a field does nothing.
- A tap shows no grey flash, waits for no second tap (`touch-action: manipulation`), and
  holding a control does not select its words.
- A card that explains itself does so behind a round "?" beside its heading (`HelpHeading`):
  the settings explained every card at length and their controls stood a screen further down
  (October 2026).
- The week plan answers a tap before the server does: a tap showed only a busy button until
  the whole page came back, and planning felt slow (November 2026). A form says what it
  does (`data-does`: `plan`, `clear`, `place`, `add`), its button carries `data-pending`
  while it is on its way (`SubmitButton`), and styles alone show the result: a recipe placed
  stands where its button was. A form of a meal's pane goes with the pane at once, so the
  pen keeps what it does until the page comes back with the meal changed (`data-doing`,
  `MealPen`): a suggestion taken reads as planned, a meal emptied pales and is struck out and
  nothing else in it can be tapped. Nothing is stored in the browser,
  and it ends by itself when the form is answered, also when the server refuses. The
  servings stepper (`ServingsStepper`) shows the number of the tap on its way. Nothing
  travels, so less motion changes nothing.
- A word in running text that does something is a button of its own, in the green and bold
  with a small sign before it, as tall as a finger beyond its line (`::after`), and never
  broken over two lines: the times in a step of the cooking view (`.cook-time`), which start a
  timer. A row that is itself a button and holds such words is no button around them (a
  button inside a button is none, and Tab could not reach the inner one): its own button
  reaches over the whole row (`.cook-step-pick`) and the words lie above it (25 November
  2026).
- A running timer is a pill as wide as its content, the step's number, the time left in
  figures of one width and a cross (`.cook-timer`). The cooking view's timers stand at its
  foot, above "Zurück" and "Weiter", by the thumb; in the header, where they stood first,
  each new one pushed the steps down (1 December 2026). An ended one is the amber, solid,
  with "Aus" in place of the cross and the whole pill one button.
- The cooking view's foot (`.cook-foot`) keeps the iPhone's home bar's room itself and lies
  above the steps' times (`.cook-step` isolates them): with the view's own padding there as
  well, the buttons stood 80 points above the screen's edge, the steps scrolled on beneath
  them, and a time in a step was drawn over "Weiter" (1 December 2026). It is solid paper:
  the steps showing through a frosted foot read as lying on the buttons.
- What is done with the recipes ticked in "Alle Rezepte" is a bar at the foot of the screen
  that opens upwards (`.selection-bar`, `SelectionBar`), out of sight while nothing is
  ticked. It is put directly into the body: every page comes in with a transform (`page-in`),
  and inside a transformed element "fixed" is fixed to that element, not to the screen. The
  recipe form's "Speichern" bar (`.save-bar`) is put there too: inside the page it stood
  narrower and off the screen's foot while the page came in, and jumped into place (24 November
  2026).

## Layout and screens

- One layout for all sizes: a single column on a phone, more columns from `sm` on. The iPad
  is for planning, the iPhone for shopping and cooking (October 2026).
- What a screen can do is asked of the screen, never read from the name of the device:
  widths, and `(hover: hover) and (pointer: fine)` for hover. Nothing may depend on hover or
  a mouse.
- From 64rem (1024px, an iPad held across, a laptop) Einkauf is two panes, the notes as rows
  beside the open note (the rule is in [SHOPPING.md](SHOPPING.md#the-page-on-a-wide-screen)).
  Each pane scrolls on its own under the header, and the page itself stands still from the
  header down to the screen's foot (`.panes`, unlayered in `globals.css` over the frame's
  own sizes); a pane's end clears the iPad's home bar as a page's foot does. With a mouse and
  a keyboard it works as a native list: a row is a link, tinted lighter under the pointer and
  ringed in the green under the keyboard, and with a row in focus arrow up and down open the
  note above or below (`NoteRows`). Escape closes a sheet, as on every screen; a line has no
  menu, its three signs do what it did (29 November 2026).
- The `tablet` variant (`@custom-variant` in `globals.css`) is at least 46rem wide and 30rem
  tall: an iPad either way and an iPad mini upright, not a phone held across. On it the
  recipe chooser is the meal's pane beside the week, a recipe's ingredients and steps stand side by side,
  the cooking view puts its ingredients beside the steps, and the filter of a list is words
  in its search row instead of a sheet ([RECIPES.md](RECIPES.md#filters)).
- The week plan stands each day above its lunch and dinner from `sm` to `lg` (an iPad
  upright); in a third of the width beside the day a long dish ran into its stepper. From
  `lg` on (64rem) it is a board, the whole week on the screen
  ([PLANNING.md](PLANNING.md#the-week-as-a-board)): the sheet with its holes, seven
  columns, the rows ruled across, a hairline between the days, no box in a cell and no new
  colour. The parts above it stand in three rows beside "Heute" (`.week-page`, a grid of
  the page's own parts). Outside the layers, as it has to win over the list's utilities.
- A planned meal is filled, on the board, the iPad's upright list and the phone's list
  (`mealFill`): complete in the green's pastel (`--color-accent-soft`), a typed dish without
  a recipe in the amber's (`--color-warn-soft`), its warning in the amber
  (`--color-warn`, bold, small) with "+ Rezept" beside it, a small pill of the ink's tint
  (`.recipe-missing`, `.recipe-add`). An open meal stays paper, a suggestion its dashed
  rule; a suggestion taken is filled at once, a meal emptied pales with its fill. A soft
  fill with a radius of 0.6rem, no edge and no shadow, the kind's edge on it; on the board
  it lies where the meal's button does (`.pen-whole`), on the lists a little round the
  meal. It is multiplied over the meal (`mix-blend-mode`), as the button's tint is: a fill
  under the words would have made the meal a stacking context and shut the pane, a dialog
  inside it, under the meals after it. The words keep their colours; on both fills the
  muted ink has 4.7:1, the amber 4.9:1. "+ Rezept" is 28px tall and as tall as a finger
  beyond it (`::after`), as a time in a step is, so that the board's rows stay as short;
  it lies above the meal's button. Decided on 7 December 2026
  ([PLANNING.md](PLANNING.md#the-plan-on-screen)).
- On the board a planned meal says it can be picked up when a mouse points at it (the hand
  of grabbing, a quiet tint of the ink), and nothing moves on hover. Picked up, it lifts off
  the sheet, 3% larger with a soft shadow, and follows the pointer from where it was grabbed
  with a transform only, under pointer capture, its origin at the grab; a finger picks it up
  after holding still for 350ms (one that moves first scrolls), a mouse after 4px. The
  places it can go to are dashed in the green, the one under the pointer is tinted, in the
  warning colour where leftovers would come before their meal, and a dark caption above the
  meal says what a drop does. Dropped, it travels to its place in 200ms on `--ease-out`, the
  meal it swaps with to the other one, before the server answers; put back, it travels back
  the same way. Asked for less motion, it still follows the pointer, which is the hand's own
  movement, and the landing and the way back are not drawn: it simply stands there. No
  library: the repo has none for dragging, and pointer events do it in one component.
- The sections are Woche, Einkauf, Rezepte and Favoriten. "Rezepte" has two views at its
  top, as the week has (`RecipeViews`, a segmented control): "Entdecken" to find something
  to cook and "Regal" to leaf through the cookbooks. Bringing recipes in is the import's
  page (`/import`), which "+ Rezept" on both views opens and which belongs to Rezepte (see
  "Sections and header"). Looking after the library ("Alle Rezepte") is there, beside
  bringing recipes in, where the earlier batches were; those are folded below it.

## Pictograms and logo

- A recipe has a pictogram (`pictogramFor`: pasta, soup, fish, cake, 21 in all, drawn as
  lines in `pictogram-paths.ts`). It stands large and pale behind a card's text
  (`.watermark`) and small on its pastel on a recipe card (`.badge`). It is drawn sharp:
  the household did not want it out of focus. Never a photo.
- A recipe's Stichworte, wherever they are listed (its page, Entdecken, the Rezept-Stapel,
  the import's list), are one line of grey words with dots between them, cut with "…"
  where it is longer than its place (`TagLine`, `.tag-line`): as pills they broke onto two
  or three rows (30 November 2026). The coloured label of a kind ("Fleisch", "Vegan") stays
  a small pill (`.tag`): it is the kind's colour, not a Stichwort.
- Pictograms on a tinted square are for the recipe cards and the tiles of the shopping notes;
  a recipe's own page has none beside its title since 30 November 2026.
  On the week (its meals, today, a suggestion) a dish's
  kind is a small dot in its colour in front of its name (`.dot`, `.dot-first` on the
  middle of the name's first line). Chosen on
  22 November 2026: with a square in front of every meal, every row of the week was a row of
  tiles. A grey dot marks a meal without a recipe or a dish without a kind: every meal has its
  mark (hiding the grey ones was tried on 30 November 2026 and taken back). A planned meal
  on the week, whose edge says its kind, has no dot beside its dish, the same colour twice
  side by side. Elsewhere the squares are still to go
  (see [STATUS.md](STATUS.md)).
- Which picture a recipe gets: the kind of dish decides before what is in it (a salmon pasta
  is pasta). The dish a title names first decides before its sides ("Steak mit
  Pfefferrahmsoße, Pilzen und Spätzle" is meat). A meatless dish named after a vegetable with
  a picture of its own shows that one ("Pilze in Knoblauchsauce" a mushroom), and only the
  rest the carrot.
- Every way to narrow the library down has a pictogram too (`pictogramForFilter`, 24 more):
  each category, effort, kind of dish, cuisine, season, occasion, diet, and a book for a
  cookbook. A tag the household made itself is a label. They show on the tiles under
  "Stöbern"; the choices of the filter are plain lines to tick and have none since 30
  November 2026 ([RECIPES.md](RECIPES.md#filters)). A new tag with a key needs an entry in `TAG_PICTURE`, or
  it is shown as a label. To look at a new drawing, render the paths with sharp: at the size
  of a badge a line is about a pixel wide.
- The logo is a plate with its cutlery on the app's green, and "Essensplan" with the plan in
  green (`logo.tsx`, `app/icon.svg`).

## Sections and header

- The four sections are words, no signs, no box, no pill (`AppNav`, `.sections`): the open
  one in ink at 700 with a drawn stroke of the green highlighter under it, the others in the
  muted ink. Every word is at least 44px tall. Chosen on 24 November 2026 from drafts
  injected into the real app, over register tabs and three sections.
- On a phone (below `sm`, 40rem) they are a strip of paper across the foot of the screen,
  where the thumb is: each word in the middle of a quarter of it, all of which takes the tap
  (80px wide even at 320px), 48px tall. The strip fades in at its top as the header fades out
  at its foot, without a line, and its words reach half a rem into the home bar's inset. The
  header above is one line: the logo, the Merkzettel and the account. From `sm` on, an iPad
  and a laptop, the words stand in the header's line. On 24 November 2026 the phone's words
  were put at the top, a row under the logo; tried on the phone on 29 November 2026, they
  were a reach for the thumb there, and went back to the foot. What stands at the foot of a
  phone's screen (the Regal's selection bar, "Speichern", "Fertig" of a photo, "Widerrufen",
  the offline notice) stands on the strip (`--screen-foot`, `--tabbar-height`); a sheet and
  "Jetzt einkaufen" lie over it.
- Four sections since 25 November 2026: Woche, Einkauf, Rezepte and Favoriten are places
  gone to every week; Import, bringing recipes in, is a task done now and then. It is a
  button on Rezepte, "+ Rezept" ([RECIPES.md](RECIPES.md#entdecken)), and every page under
  `/import` belongs to Rezepte: the header marks Rezepte there (`also` in `AppNav`), so the
  colour at the top is Rezepte's, and the import's page leads back to Rezepte. With five
  words the phone's row shared out what was left between them, as a fifth of it would not
  have held "Favoriten"; four have a quarter each.
- History: from 22 November 2026 the sections were a strip of paper across the foot of a
  phone's screen (`.tabbar`), a sign above each name, then from 24 to 29 November words at
  the top; before that, from October 2026, a round bar of liquid glass floating above the
  screen's foot (`GlassSurface`), which the household found made the app "look like any
  other app". The strip's signs reached half a rem into the home bar's inset: right at the
  edge, a tap on a section brought up the phone's gestures; above the whole of it, the strip
  stood too high (October 2026).
- Every entrance of a page lets go of its transform when it ends (`backwards`, not `both`):
  on the iPhone, content left on a layer by its animation was drawn over the bar of the
  sections, then at the foot (October 2026).
- That entrance (`page-in`) is never switched off or renamed, only where it starts
  (`--page-in-*`): switched off while a page moved, it started again the moment the move
  ended, and the page flickered once after every tap on a section (October 2026).
- A tapped section is the current one the moment the finger lands, before its page has come
  (`AppNav`).
- A section tapped right after a whole page has loaded, while the page shows but its scripts
  have not run yet, is kept and followed once the sections have started (`EARLY_TAP` in the
  root layout, `AppNav`); should the scripts not come within three seconds, the browser
  follows it as a plain link. Until 24 November 2026 such a tap was a plain link: Safari
  loaded the whole page again, and so did every quick tap after it ("when changing tabs
  fast it reloads the whole page sometimes"). In WebKit on a production build, quick taps
  right after a page had loaded made 20 whole loads in 8 tries; in an app already running,
  205 rounds of quick taps, with a slow network, a slowed processor and live refreshes in
  between, made none. `e2e/fast-tabs.spec.ts` holds the scripts back to tap in that moment.
- A page's foot, and what stands at the foot of the screen (the offline bar, the bar of
  ticked recipes, "Widerrufen", "Fertig" of a photographed recipe, "Speichern" of the recipe
  form, the button under the import's proposals), keep clear of the iPhone's home bar
  (`env(safe-area-inset-bottom)`, which needs `viewport-fit=cover`). Until 24 November 2026
  they stood on the strip of the sections. In "Jetzt einkaufen" "Widerrufen" stands higher,
  above the view's own button at its foot ("Einkauf erledigt", "Fertig"): at the screen's
  foot it covered that button for five seconds after each decision (25 November 2026,
  `e2e/shop-deviations.spec.ts`). The Rezept-Stapel's deck takes what the screen
  has left between the header and its three buttons, both insets taken off: at its old
  height they lay under the strip of the sections, then at the foot, on a 375px phone
  (November 2026); its "Zurück" stands
  above the card for the same reason, all of its 44px: its foot lay over the card, and a
  tap there opened the recipe. `e2e/small-phone.spec.ts` checks them, and that nothing of a
  page stays under the header.
- The header stays at the top of every page on a strip of the page's paper as wide as the
  screen (`.app-header`), in the section's colour (see "Section colours"), solid, fading out
  at its foot instead of ending in a line, so that the sections, the Merkzettel and the
  settings are one tap away halfway down a long list (`e2e/sections.spec.ts`); anchors land
  below it (`scroll-padding-top`: 7rem on a phone, for its row, 4.5rem from `sm`), and
  `body` clips sideways so that the strip does not widen the page. On an iPhone its paper
  reaches up under the status bar (`env(safe-area-inset-top)`). It was frosted glass until
  22 November 2026.
- Next to the Merkzettel stands the first letter of whoever is signed in on the green
  (`.account`, `initialOf`), the way to the settings, on every screen size.
- Between a phone and a large screen (`sm` to `lg`, an iPad upright) the header holds the
  sections in its line: the logo stands without its name there. With the logo's name and a sign-out
  button in the header the page was 983 pixels wide on an 810 pixel iPad, which zoomed it out
  and pushed fixed bars off the screen. "Abmelden" is only in the settings, under "Dein
  Konto": the family wanted it off every main section (October 2026).

## Section colours

- Each section has its pastel as a wash at the top of its pages, fading into the paper over
  22rem (`.app-shell`, `--section`: Woche sage #dbf1e3, Einkauf blue #daecfa, Rezepte
  peach #ffdfc7, also on the import's pages, which belong to Rezepte, Favoriten blush
  #ffd8e2), and the header's strip in the same colour. Import's lavender (#ebe1ff) went
  with its section on 25 November 2026. It is read from the section the header marks as
  current, so it is there from the first paint, and on a tap it fades over to the next
  section's in 300ms while the page loads (David, 24 November 2026). Only the two layers
  that draw it fade: each fades its own `--section-tint`, registered with `@property` and
  not inherited, towards `--section`. Fading an inherited value would recalculate every
  element of the page in every frame.
- History: from October 2026 the sections had such a pastel and a breath of green lay
  behind the header; on 22 November 2026 the household chose the paper alone (palette C1),
  and on 23 November 2026 asked for the colours back, softly, to give the app more life.
  On 24 November David chose the clearer of the drafts shot on the real app (each pastel's
  chroma doubled, reaching 22rem instead of 16rem), on paper without grain. No yellow: the
  household did not like it (October 2026).

## Colours of kinds

- Every kind of meal has a pastel of its own (vegetarian, fish, poultry, meat: `--color-veg`
  and so on). Cakes and desserts have one too (`kind-sweet`), so a cake is not shown as a
  vegetarian meal. A parent with the class `kind-<group>` sets it; `.tag` and `.dot` inside
  use it. The same colour marks the kind on a recipe card, next to a planned meal, in the
  week's count and in the goals.
- The colours of the kinds are small marks only: a dot, a tag, the edge of a planned meal,
  the square behind a recipe card's pictogram, the thin band along a recipe card's top, a
  part of a chart. The band stays thin: its pastel fading down into the card was tried on 23
  November 2026, and David kept the cards as they were (24 November). No card or tile is filled with one (22 November 2026): the week's count is one row
  of numbers, each with a dot, its name and its goal in small words, a count over its goal
  in the warning colour (`.balance-row`); it was four pastel tiles with bars, the loudest
  thing on the page. The recipe of the day, the tiles beside it and the Rezept-Stapel's
  cards are paper with the pictogram on its pastel. The statistics' figures and weekly goals
  followed on 24 November 2026 (audit): their tiles and boxes in the kinds' pastels marked
  things that are no kind, the blue of fish on "Verschiedene Gerichte" and the red of meat
  on "Nicht gekauft"; the pastels stay inside the charts.

## App feel and loading

- It behaves like an installed app (`AppFeel`, root layout): no zoom (the viewport says so,
  and Safari's pinch is stopped by its gesture events; the map of the supermarkets still
  zooms), no bounce past the header or the foot (`overscroll-behavior: none` on `html` and
  `body`), and upright on a phone: the manifest and `screen.orientation.lock` hold Android
  upright; an iPhone cannot be held, so a phone held across (low, touched: `TurnUpright`)
  sees only "Bitte das Handy hochkant halten." until it is upright again. An iPad turns.
- Every main section has a `loading.tsx` (`PageLoading`: its name and the pale shape of a
  sheet or of cards, there at once and breathing after 250ms: after a delay of 150ms
  nothing answered a tap, and the household tapped again; a shape that stood still read as
  an empty page). So do the pages opened most from inside one: a recipe, the Regal, the
  meal chooser, all weeks and the settings. Without one a dynamic route is not prefetched,
  and a tap on a tab waited half a second for the whole page with nothing to show for it.
  A change of the search part of the address and the redirect after a form do not show
  it; a full load streams it first, so it carries no status role.
- A loading shape shows only once the browser has fetched it ahead, which Safari does for
  the links on the screen a moment after they appear: a recipe tapped right after
  scrolling showed an empty page for half a second (October 2026). So every tap on a link
  of the app also starts a thin green line at the top (`NavigationProgress`,
  `data-navigating` on `html`), from 60ms on until the address is the link's and the page
  shows something other than its loading shape; ten seconds at most.
- A step back closes what lies over the page, on every device: the view for the shop, the
  cooking view, the Merkzettel, a sheet or its panel (`useBackCloses` in
  `src/components/back-closes.ts`, the rule in `src/lib/back-closes.ts`). The browser's button and the swipe from the screen's edge left
  the page under them instead, in the shop of all places (review of 29 November 2026). The
  first of them opened on a page adds one entry to the history; closed by its own button
  it leaves that entry there, the next one uses it again, and a step back that finds
  nothing to close goes on to the page before by itself. The entry is not taken away by
  script: the router answers every step back by dropping the change it is still saving,
  and a meal's sheet closes while its change is on the way. For this the history's
  `pushState` and `replaceState` are wrapped, as the router wraps them: an entry the router
  adds is known, and the entry of a view keeps its mark when the router writes it again
  after a tick. The filter's sheet on a phone is among them, an `ActionSheet` since 30
  November 2026; a word's list of the filter on an iPad and a laptop closes by a tap beside
  it or Escape, as a menu does, not by a step back.

Prefetching, `staleTimes` and what is read when: see [ARCHITECTURE.md](ARCHITECTURE.md#speed).

## Page transitions

- A page follows the one before it as its link says (`transitionTypes`,
  `src/lib/transitions.ts`, the `<ViewTransition>` around the page in the layout): from the
  right going in, to a section further right or to the next week; from the left going back;
  cross-faded for another view of the same page (Mahlzeiten and Außerdem, Entdecken and
  Regal).
- Going in or back takes 240ms; another section, changed dozens of times a day,
  200ms over a shorter way. A blur at the start stuttered on the iPhone and was taken out.
- The old page is not drawn at all: Safari draws the picture of an old page over everything,
  the header included, whatever its z-index (in October 2026 the bar of the sections at the
  foot), and one picture less is what the
  iPhone needed to move smoothly.
- While a page moves, the header with the sections is a view of its own above it
  (`app-header`), shown at once in its new state. Only then: a named element is a backdrop
  root, and named for good, the glass bar of October 2026 saw nothing behind it to blur and
  stood clear as glass. The paper kept it so; it costs nothing.
- A value that many elements inherit is never faded: the section pastels of October 2026,
  faded, recalculated every element of the page in every frame while the tap loaded the
  next page.
- The raised pill of a segmented control is an element of its own (`SegmentPill`, named per
  control) that slides to the other view, under the words; a pill whose page goes without one
  on the next goes with it (`:only-child`).
- Only a link that names one moves the page: a live refresh and the answer to a form change
  it in place, or every tick in the shop would make the note flicker. A step back in the
  history (`BackToList`) names none and marks the page (`data-going`) instead.
- Asked for less motion, pages only fade.

## Motion

- What moves, moves a little: a card lifts under the finger (`.lift`), a page comes in
  softly, and both are off for whoever asked for less motion. Nothing depends on it.
- Every animation takes one of three curves (`--ease-out`, `--ease-in-out`, `--ease-drawer`
  in `@theme`) and stays under 300ms, except the Merkzettel's swing, the rubber and the way
  from the welcome into the app, which are meant to be seen, and a timer that has ended,
  which flashes between the amber and its pastel every 0.6s until tapped (`timer-ring`), an
  alarm. Asked for less motion it stands still in the amber.
- The welcome lifts off on the tap (`.welcome-leaving`: React runs no exit transition for a
  page Next.js leaves), and the app comes in under it in two parts 60ms apart, the header
  with the sections and the page (the transition type `willkommen`,
  `:active-view-transition-type`).
- A tick on a note is drawn like a pen stroke in 200ms and goes at once when taken back (a
  transition on `stroke-dashoffset`, the path's length 1).
- What a fold holds comes out with a short fade and drop (`unfold`).
- A line ticked off folds out of its place 450ms after the last tick, as a removed line does
  (`data-gone`, 160ms), and comes out under "Gekauft" at the end with `unfold`
  (`data-arrived`), so that quick ticks go together and nothing moves under the thumb. What
  is bought lies paler there. Asked for less motion, it simply moves.
- The views for the shop and for cooking rise like a sheet (`sheet-up`) and go back down the
  way they came (`leaveSheet`, `sheet-down`, 200ms, as the Merkzettel goes up on its string).
- The bar of "Alle Rezepte" for ticked recipes rises from the foot and goes back down
  (`@starting-style` and `display` with `allow-discrete`).
- The offline bar comes up a little and goes at once.
- A heart swells while the favourite is saved.
- The stamp of an errand finished moments ago is pressed on (`justFinished`: its last tick
  less than two minutes ago), and simply there on every later visit.
- A market's card on the map comes up from its lower edge.
- A note picked up comes from 95%, not from 80%. Beside the notes on a wide screen it fades in
  over 100ms instead, and with less motion it is simply there.
- Asked for less motion, what comes and goes still fades but does not travel, and nothing is
  drawn. A meal dragged on the board still follows the pointer, but lands and goes back
  without travelling.

## Tailwind and checking the look

- Tailwind runs as a PostCSS plugin (the `postcss` key in `package.json`),
  as the Next.js guide sets it up. The Turbopack loader `@tailwindcss/turbopack` used before
  never picked up a change to `globals.css` in a running dev server: the household saw a
  day's worth of new pages without their styles.
- After a change of the look, check it in the running app itself (fetch the stylesheet or
  take a screenshot); passing tests do not show a missing style.

## How we work on design

- Check the look in the running app (2026-10-12). The user sent screenshots of new pages and
  wrote: "that looks cheap. you can do better ... seems random placed, no structure, no clear
  design. very poor". The pages were missing their stylesheet: his dev server had been running
  since the morning and, with the Tailwind Turbopack loader, never picked up changes to
  `globals.css`. All browser tests had passed, and the one check ("title font is
  sans-serif") passed trivially without the new rules. A stale stylesheet seen once in the
  test server had been written off as a cache hiccup.
  - Tests assert text and behaviour, not styling. He judges the app by what he sees in his
    browser.
  - After switching his project folder to new UI code, fetch the stylesheet from
    `localhost:3000` and grep for a class added in that change, or take screenshots from port
    3000 with the test household (`E2E_PORT=3000`) and look at them.
  - An odd rendering seen once is a finding to chase, not to wave through.
  - Tailwind now runs through PostCSS, which does pick up stylesheet changes; the check still
    applies.
- Broad look-and-feel changes go as previews first. For work like "improve the whole design"
  the user wants previews and picks what to take over; only the picked proposals get built.
  On 19 October 2026 he took over five of six proposals (the system typeface was left out);
  building everything first would have wasted work. Inject each proposal's CSS/JS into the
  real app with a throwaway Playwright spec (`page.addStyleTag`, `page.evaluate`) against the
  test household, photograph before and after on phone and desktop, and publish a comparison
  page with a tick per proposal. Remove the spec afterwards.
- Interaction and UI work follows the `apple-design` skill (gestures, sheets, menus, motion,
  feedback). The user asked for it in the shopping deviations task (October 2026) and checked
  afterwards whether it had been followed; he wants the app to feel native and calm. Respond
  on press, track drags 1:1, decide a release by projected momentum, keep origins and exits
  symmetric, keep controls quiet. Say in the summary which principles were applied, and name
  where the house rules deviate (see "Skills to use"). Check the result in screenshots.
- Reproduce iPhone motion and layering bugs in WebKit. Only the e2e tests tagged `@webkit`
  run in it ([DEVELOPMENT.md](DEVELOPMENT.md#testing)); the others run in Chromium, which
  misses iPhone bugs.
  - Build for production (`npx next build && npx next start --port 3100`): dev timing
    differs.
  - Probe scripts use `webkit` + `devices["iPhone 14"]`, kept in `node_modules/.probe/` (the
    build type-checks `scripts/`). Use `npx tsx --env-file=.env.local` when importing
    `e2e/fixtures`. Use string `page.evaluate` (tsx injects `__name` into functions).
  - Slow view transitions to see them: inject
    `::view-transition-old(*), ::view-transition-new(*) { animation-duration: 3s !important }`,
    screenshot about 700ms after the tap, compare WebKit and Chromium side by side.
  - Headless browsers do not draw `backdrop-filter`: text crisp behind a frosted surface (the
    cooking view's foot) is not a layering bug. Check whether its icons are on
    top instead.
  - Check every new layout trick in WebKit too, not only Chromium: on 2026-10-28 the user
    found the Regal's spine names upside down and overlapping on the iPad, while every
    Chromium screenshot looked right (`-webkit-line-clamp` is not drawn in vertical writing in
    WebKit). `node_modules/.probe/shot-region-webkit.mts` screenshots one element.
  - Found this way (October 2026): Safari draws `::view-transition-old` of the page over
    everything regardless of z-index; prefetch of off-screen links is late, so `loading.tsx`
    may not show.
- UI copy rule applies to chat too: keep status updates concrete and skip boilerplate.

## Skills to use

Skills are committed under `.claude/skills/`. Load the one that fits the task:

- Building a new animation or transition: `animate`
- Reviewing existing motion code or a diff: `review-animations`
- Auditing the whole codebase's motion and planning fixes: `improve-animations`
- Finding places that should animate but do not: `find-animation-opportunities`
- Janky or choppy animation, choosing which property to animate, `will-change`:
  `animation-performance`
- Naming an effect described vaguely ("the bouncy thing when a popover opens"):
  `animation-vocabulary`
- Gestures, springs, drag/swipe/sheets, translucent materials, typography, reduced motion,
  interruptible transitions: `apple-design`
- UI polish, component design, the invisible details: `emil-design-eng`
- Phone feel, PWA, tap highlights, `100vh`, notch, touch interactions: `mobile-native`
- Stress-testing a screen with worst-case data: `break-ui`
- Several genuinely different versions of a UI piece behind a picker (explicit invocation
  only): `prototype`
- Choosing a frontend library (explicit invocation only): `pick-ui-library`

Where this project's rules override a skill:

- `/apple-design` is to be followed for UI interactions, but where this document is stricter,
  follow this document and name the deviation: the three house curves (`--ease-out`,
  `--ease-in-out`, `--ease-drawer`) under 300ms instead of springs (exceptions listed under
  "Motion"), and no haptics on iPhone.
- No serif typeface and no filler copy, whatever a skill suggests as typography or wording.
  `/apple-design` would start from the system's typeface: here it is Figtree on the scale
  under "Principles" (22 November 2026).
- `/apple-design` builds bars of translucent material with the page scrolling under them:
  here the header with the sections is solid paper (22 November 2026).
- Pastel marks on the paper, the paper metaphors above, and pills for buttons and filter
  chips (only) stay as they are.
- Controls are at least 44px and text in a field at least 16px; "reduced motion" means
  fading without travel here, as described under "Motion".
- Skills that propose a broad redesign (`prototype`, `emil-design-eng`) are used the way
  "How we work on design" says: previews first, the household picks, then build.
- Motion advice from `mobile-native` and `animation-performance` is checked in WebKit as
  well (see "How we work on design").
