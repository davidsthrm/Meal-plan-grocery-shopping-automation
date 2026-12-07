# Planning

The household and its family, the week plan (meals, foods, extras, saved plans, how a week looks
and how it is left), the suggestions that help fill it, and the statistics that look back at it.
Shopping rules that follow from the plan, including the household's shopping days and places,
are in [SHOPPING.md](SHOPPING.md).

## Household and family

- Default servings: 4.
- How many the household cooks for (`household.default_servings`, 1 to 12) is asked on the
  first visit next to the goals and set under "Wochenplan" in the settings.
- A family shares one household, everyone with an account of their own
  (`household_member`, with the name the household calls them by). A member makes an
  invitation on `/einstellungen` (`household_invite`): a link that works once and for seven
  days, of which only a hash is stored. Whoever opens it is greeted ("Hallo!", "Einladung
  von David", "Du wurdest zur Essensplanung der Stührmanns eingeladen") and gives a name, an
  e-mail and a password on a sheet of the pad, gets an account and belongs to the household
  (`acceptInvite`). Then `/willkommen` shows what the household has set, persons, goals,
  shopping days and supermarkets, "Diese Einstellungen hat David festgelegt", the admin's
  first name: "So lassen" or "Speichern", and the plan opens. An account
  belongs to one household; someone who has one cannot use an invitation, unless the
  account belongs to none any more: it then joins with its own password.
- Whoever made a household is its admin (`household_member.role`). The admin removes a
  member, any other member can leave, both after being asked (`?entfernen=<id>`,
  `?verlassen=1`; `remove_household_member`, `leave_household`, which check who asks; the
  admin cannot leave). Only the membership goes, with the member's open invitations
  ([ARCHITECTURE.md](ARCHITECTURE.md#login-accounts-and-security)): the account stays and
  sees nothing (`/kein-haushalt`). Leaving signs out and forgets what the device kept for the shop.
- The settings put first what is changed most (October 2026): "Einkaufen" (shopping days,
  Vorrat, fresh places, supermarkets), then "Wochenplan" (goals, persons), and last
  "Familie & Konto", which is set once.
- The household's name (`household.name`, "Stührmann", set in the family card of
  `/einstellungen`) is spoken of as the family in two places, read from the data: the empty
  shopping notes ("Bei den Stührmanns …") and the invitation ("Die Stührmanns laden dich
  ein"), through `familyName`, which says nothing for a name that is no single family name
  ("Zuhause"). The week plan greets whoever opens it by the first word of their own name
  as a large title, the way an app's first screen does: the day small above it, "Guten
  Morgen, David" by the time of day (`salutation`, `firstName`; `.greeting`, the name in the
  accent green), and "Wochenplan · 12.–18. Oktober" below as the page's heading. A sentence
  under the greeting saying what there is to eat today was taken out again: the card of
  today says it. Without a name, the plain label and the week as the title. Nowhere else.
- A new household for another family is not made in the app: it needs its own catalog,
  tags and categories, as `npm run e2e:setup` makes them for the test household.
- Shopping days, butcher days, the bakery and the drugstore's weekday: see
  [SHOPPING.md](SHOPPING.md#shopping-days-and-places).
- Login, passwords and how an account is made: see [ARCHITECTURE.md](ARCHITECTURE.md#login-accounts-and-security).

## The week

- A week runs from Monday to Sunday and has two meals a day. A meal is one or more recipes
  (a main dish and its side), or something without a recipe: free text such as "Vesper",
  leftovers, away, or skipped. A meal that is not planned has no row.
- Sunday has a third meal, "Kaffee & Kuchen" (`meal` value `coffee`, `mealsOf`). It is
  optional: nothing is suggested on the plan, and choosing for it suggests cakes and desserts.
  Cakes and desserts are never suggested for lunch or dinner.
- A recipe for persons is planned for the household's servings, a recipe with a servings
  unit as written.
- The planner opens on the running week, and from Saturday on the coming one: the household
  plans on the weekend. From Thursday on it opens on the coming week already when nothing is
  planned for the rest of the running one (`openingWeek`); earlier an empty week is still the
  one to plan.
- In the running week the sheet starts with today, then the rest of the week, and the days
  that are over stand at its foot under "Vorbei", their names grey (`daysFromToday`): on a
  Tuesday Monday is no longer the first thing to read (October 2026). Any other week keeps
  its order from Monday. The note for the pinboard keeps it too. The board of a wide screen keeps Monday first as well, today marked in its
  column, as the paper plan on the fridge does: there the whole week is seen at once, and
  the days that are over are grey in their places (see "The week as a board").
- A household starts with the app in a week of its own (`household.first_week`, the
  family's is 19 October 2026, the week it went live). The plan, the shopping notes and
  "Alle Wochen" go back no further (`weekShown`, `hasWeekBefore`): an older week in the
  address shows the first one, and the arrow back is off. Null is no limit, as for the
  test household.
- "Außerdem" holds recipes a week needs outside its meals (`plan_extra`): two cakes for an
  invitation. They count for the shopping list, not for the balance. Each can name the day
  of the week it is needed (`plan_extra.needed_on`, `PlanExtra.date`): it is then bought
  for that day exactly like a meal on it. Without a day it is bought on the week's first
  supermarket day, or on the next one when it was added after that errand was done.
- Every recipe and food on a meal remembers the day it was planned (`planned_on`,
  `SlotItem.plannedOn`) and the moment (`planned_at`, `plannedAt`; an extra its
  `created_at`). A meal written again with other servings or another side keeps the day and
  the moment of what was there (`plannedWhen`). Null for what was planned before each was
  recorded.
- "Alle Wochen" (`/woche/verlauf`) lists every week with a plan, month by month and newest
  first, with its calendar week, its meals day by day and its count per kind, as the week's
  count says it: a dot, the number and the kind's name (`.balance-row`); bare dots with
  numbers said little, and a rule under each month's name was one line more (audit, 24
  November 2026). A week counts
  for the month most of its days are in. The week being planned is always listed. Its days
  stand in seven columns only from `lg` on; below, each day is a line: on an iPad upright a
  column cut nearly every dish to seven to nine letters, "Käsespät…" (audit, 24 November
  2026).

### The week's balance

- A week is counted by the heaviest protein of each cooked meal: red meat, poultry, fish,
  vegetarian (vegan counts as vegetarian). Only recipes that are a meal by themselves count
  (main dish, soup, salad, cold supper, or no category), so a cake is no vegetarian dinner.
- What the household aims for per week (`DEFAULT_TARGETS`): at least 3 vegetarian meals and
  1 fish meal, at most 2 with poultry and 2 with red meat. The household sets its own on
  `/woche/ziele` (`household.balance_targets`, read with `readTargets`). "höchstens" offers
  nothing below "mindestens" and rises with it (`TargetsFields`): a pair that did not fit was
  refused only after "Speichern", and the page came back without every other change (audit,
  24 November 2026). Every device is shown
  that page once before the plan, remembered in the cookie `ziele-gesehen`: each person
  should see the goals and be able to change them, but they belong to the household. The
  admin is asked on `/woche/ziele?start=1`; every other member is welcomed on `/willkommen`.
- The week's count stands above it as one quiet row: per kind its number, a dot in its
  colour, its name and its goal in small words ("mind. 3", "max. 2", "geschafft" once
  reached; a limit alone is never reached, `targetText`), the number in the warning colour
  once there are too many (`progress`). It wraps on a phone. The row is the way to the
  goals: "Ziele ändern" below it took a row of its own. Until 22 November 2026 it was four
  tiles in the kinds' pastels with a bar filling towards the goal (see
  [DESIGN.md](DESIGN.md#colours-of-kinds)).

## Meals and foods

- A typed meal whose text is the title of a recipe is planned as that recipe. Any other typed
  meal stays text and says "Achtung: Noch kein Rezept vorhanden", with "+ Rezept" (see "The
  plan on screen"; it still needs a recipe, `needsRecipe`). "Hochladen" opens the upload for that
  meal: the batch remembers it (`import_batch.for_date`, `for_meal`), and once every photo is
  read and the recipe approved, by itself or after review, the recipe stands on the meal
  instead of the text (`placeForMeal`). One recipe read is the one; of several on a page it
  is the one named like the meal (`recipeForMeal`), and if that does not decide it, nothing
  is planned. A meal that was emptied or planned otherwise meanwhile is left alone.
  "Eintippen" opens the recipe form with the title filled in and puts the saved recipe on
  that meal. The household plans with the cookbook next to it.
- Some meals never have a recipe and are one tap away (`MEALS_WITHOUT_RECIPE`): Vesper,
  Reste, Auswärts, Oma Heidrun, Keiner daheim. Typed in, such a name is that meal (`namedMeal`),
  and no upload is offered for it. "Braucht keins" on any other typed meal makes it a meal
  away from the kitchen that keeps its name ("Pizza bestellen").
- A meal without a recipe can carry foods to buy (`plan_slot_food`): bread, cold cuts and a
  cucumber for a "Vesper". A food is a name, and an amount only where one was said: a number
  typed in front ("8 Brötchen", `readFood`) or a tap on a side that is one of something
  (`plan_slot_food.quantity`; "1 Dinkelbaguette", "1x Dinkelbaguette" on the note). Such a
  side stored before foods had a number counts as one too (`asSide`, when a week is read). It may name where it is bought
  for that meal (`VESPER_FOODS`: bread from the Bäcker, cold cuts from the Metzger), whatever
  the catalog says for cooking. Foods are copied with the meal to the next week. Each of
  those foods is a chip that stays in its place, on once chosen and off again with a second
  tap; only what was typed is listed as chosen, with its amount and shop, also a chip's food
  typed with an amount or shop its chip would not add ("8 Brötchen" from the Metzger). A chosen chip
  went from its row, the rest moved up under the thumb, and a quick next tap added the
  wrong food (audit, 24 November 2026). The same holds for "Dazu, ohne Rezept".
- A meal with recipes can carry foods too, what goes with it and has no recipe: a spelt
  baguette with Sunday's soup (`PlanSlot.foods` on a "recipes" meal, the same
  `plan_slot_food`). The recipe chooser offers them under "Dazu, ohne Rezept" once the meal
  has a recipe (`SIDE_FOODS`, bread from the Bäcker; in the meal's pane under "Etwas
  dazu"), and "Etwas anderes" opens the meal's page of foods for anything typed. The meal shows "Dazu: 1 Dinkelbaguette", the note for the
  pinboard "Kürbissuppe + Dinkelbaguette", and on the shopping notes the line names the
  recipe it goes with. A meal's recipes written again (a side, a person more) keep its foods
  (`writeSlot`, `foods` left out); a meal planned as something else loses them.
- On a phone the chooser of one meal is a page of its own (`/woche/auswahl`), a stop: what
  is picked there is planned and the page stays, saying what the meal is now ("Geplant: …").
  "Nächste Mahlzeit" leads to the next lunch or dinner that has nothing planned yet, into
  the next week too (`nextOpenMeal`); coffee on Sunday is passed over. "← Wochenplan" leads
  back. Picked anywhere else (a suggestion, a recipe being placed), the week is shown again.
  On an iPad and a laptop the chooser is the meal's pane (see "The meal's pane"), and the
  page leads there (`?waehlen=`); it stays a page for "Außerdem" (`ziel=extra`). Until
  6 December 2026 the iPad had the page too, with the week drawn a second time beside it as
  a column (`WeekStrip`): two views of the week at once, which read as confusing. Both show
  the same recipes for a meal (`loadChoice`, `src/server/planning/choice.ts`).
- A recipe opened from the chooser's page, a suggestion or a row found, leads back to it
  ("← Mittagessen planen", `fromChooser`), with its filter and place on the page; before
  6 December 2026 it led to "Entdecken", out of the planning. Opened from the pane, it leads
  back to the week ("← Wochenplan"), where the address still names the meal and the pane is
  open again, with its filter.
- A recipe in the chooser is a row (`RecipeRow`, also in the search as one types): its name
  on two lines at most, breaking where a compound joins (`.dish-name`); time, servings and
  kind of dish on one line, where a fact that does not fit is left out whole, the kind
  first, then the servings; the reasons quiet, as on the plan. Cut to one line,
  "Spinat-Cannell…" said less than the three lines of facts and the four green lines of
  reasons under it, green read as a link, and a line of facts cut at its edge read
  "4 Portion" (audit, 24 November 2026).

## Moving a meal

- "Auf einen anderen Tag" in a meal's pen shows the open week as a small grid, a row per day
  with its lunch and dinner, each place with its dish cut to one line or "frei", the meal's
  own place marked and not to be picked (`MoveMeal`). A tap on a place says what would
  happen, "Frei." or "Tauscht mit Putengeschnetzeltes.", and "Verschieben" or "Tauschen"
  does it. Each place is a radio button, so arrows choose on a laptop. Decided on 25
  November 2026 from drawn drafts: plans change, and a meal moved by hand was emptied and
  planned anew, persons, side and all.
- A free place takes the meal, a planned one swaps with it (`moveMeal`,
  `src/domain/move-meal.ts`). The meal's row moves, not what it holds, so everything that
  belongs to it goes along: its recipes with their persons, what goes with them, its foods,
  a typed text, "braucht kein Rezept", its extra portions, and when each was planned. The
  two meals of a swap change places in one write (`move_plan_slot`, a function of the
  database): a place is unique in its week, which Postgres checks row by row, so the moving
  meal waits on a date no meal has while the other takes its place, in one transaction.
- Leftovers never come before the meal they are cooked with, nor at its place: such a move
  is refused before it is made, with the reason ("Die Reste am Di Abend sind von Di Mittag
  und müssen danach kommen."), and its button stays off; the server asks again. Only the
  links of the two meals that move are asked, so an older mix-up does not block every move.
  Leftovers of a meal in the week before can go anywhere in theirs. The three days of "Mehr
  kochen" (`LEFTOVER_DAYS`) are for picking where leftovers go and are not asked here.
- Any lunch or dinner of the open week is a place, also on a day that is over, as any meal
  of it can be changed. Sunday's coffee does not move and is no place to go to. A saved
  plan's meals are not dragged on the board; its pane moves them as any other's (since 30
  November 2026: before, a saved meal's pen opened it without the sheet).
- On the board of a wide screen a meal is also dragged onto its new place (see "The week as
  a board").
- The shopping notes are worked out from the plan, so they follow by themselves: see
  [SHOPPING.md](SHOPPING.md#lines-and-amounts) for a line already ticked or bought when its
  meal moves to a day another errand buys for.

## Saved plans

- A plan the household is done with is saved (`week_plan.saved_at`, "Plan speichern"). A
  saved plan is read: the meals stand there without the controls for planning and without
  suggestions, and a meal's pen opens the same sheet or pane as while planning (30 November
  2026). A step of the persons leaves it open until "Fertig": one step closed the saved
  meal's pen once, and the next tap landed on a meal to read (audit, 24 November 2026). From
  24 to 30 November 2026 the saved meal's pen opened the meal in place as a meal was planned
  before 25 November, its stepper beside the dish and its signs under it (`?stift=`).
  "Plan bearbeiten" opens the whole plan again. Saving is a decision, not a date: a week
  that has begun is not locked by itself. A saved meal shows beside its dish for how many it
  is cooked, as a planned one does ("4 Pers."); a recipe's own unit stands below it. A line
  under the dish went unseen (23 November 2026); until 30 November 2026 it was a person's
  sign and the number. "Plan bearbeiten" says that the plan is saved: the line "Gespeichert.
  Der Stift …" stood between the buttons and broke their row.
- The stepper counts persons up to 99 and a recipe's own unit up to 9999 (`MOST_PERSONS`,
  `MOST_SERVINGS` in `src/domain/servings-step.ts`), one at a time, and never cuts an amount
  down: with one cap of 99 for both, a single tap turned 120 Plätzchen or 2250 ml of syrup
  into 99, the shopping notes then bought a twentieth, and "Widerrufen" on such a meal
  failed (found by the review of 29 November 2026). The review of a recipe allows the same
  9999 for what it yields.
- "Woche leeren" empties a week after asking: every meal and the extras (`resetWeek`).
  The rubber makes the sheet invisible with a class that `ResetWeek` takes off again as
  soon as the empty week is drawn; left on, the page stayed blank. Playwright calls an
  element with opacity 0 visible, so the test asks for the opacity.

## Suggestions

- A suggestion has points and reasons (`scoreRecipe`): +8 when someone wants to cook it, +3
  when its group is still below the least the week should have, -4 when its group is used
  up, +2 when it fits the season of the month the week counts for ("Passt zur Saison:
  Kürbis, Lauch", `seasonFit` with `monthOfWeek`), -3 when it needs something of a short
  season outside it ("Außerhalb der Saison: Erdbeeren"), +2 for a favourite, -3 when it was
  on a plan in the last 4 weeks, +1 when it was last cooked 8 weeks ago or longer or never
  ("Noch nie gekocht"), and -2 for each main ingredient or kind of dish the week has already
  ("Schon Hackfleisch diese Woche": the tags of "Hauptzutat" and "Gericht", `varietyTags`,
  `tagsOfWeek`; a cuisine may come twice). A suggestion names its two strongest reasons,
  what speaks for it first (`whyText`); more made a box of small print. A reason against
  after one for follows an "aber", "Auf der Wunschliste, aber erst vor einer Woche gekocht":
  joined by the same dot as two reasons for, it read as one more reason to cook it, and a
  wish said "Möchtest du kochen" to whoever looked, though someone else may have marked it
  (audit, 24 November 2026). Favourites are no
  more than a third of any list of suggestions (`mixFavorites`, `FAVORITE_SHARE`): with +2
  they won every tie, and the household was offered its favourites over and over. A
  favourite someone wants to cook counts as a wish. Equal recipes are ordered by a seed (week, meal), so the
  order is stable between two looks. The best one is found in one pass, not by sorting the
  library, and a recipe's dish and effort are read once per recipe: a week's suggestions
  took 190 ms of the server for the family's 1,146 recipes on every look at the plan, and
  take 60 (October 2026). The suggestions themselves are the same. What suits each meal is
  found once per look, and a wish is looked for only in meals that still have one: an empty
  week over 1,427 recipes took about 40 ms on a laptop and takes 7 (November 2026).
- The plan does not fill itself. An open meal's pane is the chooser, which lists
  "Vorschläge" with their reasons (see "The meal's pane"). A suggestion standing in a meal
  has in its pane the reasons, "Übernehmen", "Was anderes" for the next best, "Rezept
  ansehen" and "Selbst wählen"; after twelve they come round again. Until 30 November 2026
  they were buttons in the meal ("Gute Idee!" and "Was anderes" in one row); until
  6 December 2026 an open meal's pane asked first ("Rezept wählen", "Was könnten wir
  kochen?"). The household found a plan that arrives full of suggestions too pushy.
- Up to five open meals offer a suggestion without being asked: those with the most to say
  for them (a wish, a favourite, a gap in the week, the season; `HINT_SCORE`; "never
  cooked" alone is not enough), at most two of them favourites (`hintedMeals`), spread
  over the week. It
  is the same line as a suggestion asked for (`?frage=`), with a dashed rule under it
  (a group named "Vorschlag" for a screen reader), so that it does not read as planned:
  its pane takes it or shows the next best. Until 22 November 2026 it was a
  box with a dashed edge and "Vorschlag" on it, a box inside the sheet. More wishes and favourites mean more such meals, up to
  five. The household took the pale ideas shown before for planned meals.
- "Plan vervollständigen" plans every open meal that is still to come at once. Those
  suggestions are chosen one after the other as if the earlier ones were accepted
  (`suggestWeek`), so that the completed week meets the targets. A kind at its limit
  ("max. 2") is passed over while anything else suits the meal: weighed only as minus four
  points, a meat favourite in season (plus five) won, and a completed week read "Fleisch 3,
  max. 2" (1 December 2026, found by a browser test that failed now and then). Nothing is suggested twice
  in a week. A wish goes to the first meal it suits. A meal that could run out, with fewer
  suitable recipes left than meals still open, is chosen for before the others: filled from
  Monday on, the lunches took the salad and the fish of a small cookbook, and Thursday
  evening, which takes only what is light and quick, got a third meat dish. With the
  household's library no meal is that tight, and the week is filled in its order.
  Favourites fill no more than a third of the week, those on the plan already counted, and
  a favourite only where nothing else suits a meal past that; each pick's main ingredient
  and kind of dish count as the week's for the next. What a pick says for itself is said of
  the week as planned, not of the order it was chosen in.
- Suggested are main dishes and soups, in the evening also salads and cold suppers: lunch is
  the cooked meal in this household. Anything can still be planned by hand for any meal.
- The evening is light, on any day (`suitsDay`): nothing heavy is suggested for it, that is
  pasta, rice, potatoes or a casserole (`dishOf`: category, then the "Gericht" tag, then any
  dish word of the title, a side included), so a pasta salad is a salad and a steak with
  Spätzle is heavy, though its pictogram is the steak. A soup, a wrap or
  toast from the oven is fine. The household had Avocado Spaghetti suggested for a dinner.
- From Monday to Friday nobody cooks for hours (`suitsDay`): lunch is suggested from what
  is quick or fits a normal day, the evening only from what is quick or cold. A recipe whose
  effort is not known is kept for the weekend. The household had many warm main dishes
  suggested for workday evenings that it could never cook then.

## Wishes

- "Möchte ich kochen" marks a recipe someone wants to cook soon (`recipe.wanted_at`). It is
  suggested before everything else, shown below the plan to be placed with one tap, and the
  mark goes as soon as the recipe is on a plan (`fulfilWishes`), as a meal or as an extra.
  There can be dozens, so they are grouped by kind in the kind's pastel (`groupRecipes`
  with `BY_KIND`), eight per kind until "weitere" shows all (`?wuensche=alle`). "Nach"
  above them sorts them by Aufwand, Gericht, Küche or Saison instead (`?wuensche-nach=`,
  `wishGrouping`: the effort as the week goes by it, `BY_EFFORT`; a group of tags by the
  first of a recipe's tags in it, `byTag`), each without a colour of its own.

## Leftovers ("Mehr kochen")

- "Mehr kochen" on a planned meal cooks extra portions for leftovers. They are the meal's own
  number (`plan_slot.extra_servings`, `PlanSlot.extra`), apart from its persons: the meal
  shows "4 Personen" and below "2 Extra-Portionen" with minus and plus, so a third person at
  the leftovers makes it 3; zero cooks the meal as planned again. They stand over a dashed
  rule with the meal they are for beside them, and "Mehr kochen" opens under a dashed rule
  with its two fields in one row: a dashed box and a tinted card were boxes in the sheet,
  and the card's fields stacked and pushed "Übernehmen" under the strip (audit, 24 November
  2026). The list buys them with
  every recipe of the meal that is cooked for persons (`cookedServings`); a cake for one tin
  is not baked twice. The later meal picked for the leftovers, an open lunch or dinner of the
  next three days (`openMealsAfter`, `LEFTOVER_DAYS`), becomes "Reste" with the meal it is
  from (`plan_slot.leftovers_of_slot_id`), and the extra portions say for which meal they
  are. A meal planned meanwhile is left alone. A meal written again keeps its id
  (`writeSlot` updates in place), so the link holds. A meal moved keeps it too, and does not
  move behind its leftovers (see "Moving a meal").

## The plan on screen

This is the week the iPad and the laptop plan on; a phone has a week of its own (see "The
week on a phone" below).

- Above the sheet stands one row: the views "Mahlzeiten" and "Außerdem" as a segmented
  control on the left, what is done with the whole plan on the right ("Plan vervollständigen",
  "Woche leeren", "Plan speichern" last). On a phone the control is as wide as the screen and
  the actions wrap below it. The week is changed with one capsule (back, "Aktuelle",
  forward), with "Alle Wochen" and "Statistik" next to it, on a phone as signs (a month's
  calendar, a chart), so that the row is one line on every week (22 November 2026).
- Above the plan of the running week stands what there is to eat today and what the weekend
  holds (`Today`), and above the week the planner opens on, which from Saturday on (from
  Thursday with nothing more planned) is the coming week. Not on another week: a tap
  forward to next week on a Tuesday showed the card again (audit, 24 November 2026). Once
  something is planned for those days, it stands next to the greeting like a widget on a
  large screen, and under it on a phone; otherwise the header is the greeting alone.
  Saturday and Sunday stand in two plain columns with a hairline between them, each meal on
  a line of its own with its kind's dot: the weekend was one grey sentence (October 2026).
  They were two small tinted cards until the audit of 24 November 2026: a box inside a box,
  and beside a longer Saturday an empty tinted block. On the board the weekend is left out
  of the card: it stands in its own columns.
- On that card the meal that comes next today has "Kochen" beside its dish, on the iPad and
  on a phone (green words on the green's pastel: the screen's one green button stays
  "Speichern"; under the dish where the card is too narrow for both): it opens the recipe's
  page with its cooking view open (`#kochen`), for as many as the meal cooks, its extra
  portions included (`fromPlan`, `cookedServings`), and "← Wochenplan" leads back. The meal
  that comes next is lunch until two in the afternoon, then dinner, and none from nine in
  the evening (`nextMealToday`): the app knows no times of meals, lunch is the cooked meal
  and is on the table by two. Only for a meal of one recipe with steps (`soleRecipe`,
  `mealToCook`): a meal of several recipes has no one view to cook from, a meal without a
  recipe ("Vesper", "Reste", a meal away) none, and a recipe without steps has nothing to go
  through. Sunday's coffee is passed over. Since 1 December 2026 (picked on 25 November):
  from the card of today, cooking took a tap on the dish and another on "Kochen" further
  down its page.
- Every planned meal on the plan carries the kind of its first dish as a coloured edge, a
  stronger shade of the kind's pastel (`.meal-cell`), and a grey one where its dish has no
  kind or it has no recipe. A meal without a recipe ("Vesper", leftovers, a meal away) has
  the grey dot of no kind in front, no picture. An open meal has no edge and says "noch
  offen".
- The week reads planned and open at a glance, on every device (the board, the iPad's
  upright list and the phone's list): a planned meal that is complete is filled with the
  green's pastel, its recipes there or none needed (Vesper, Reste, Auswärts, Oma Heidrun,
  Keiner daheim, leftovers, a typed meal marked "Braucht kein Rezept"); a typed dish that
  still needs a recipe (`needsRecipe`, `src/domain/plan.ts`) is filled with the amber's and
  says so in the amber: "Achtung: Noch kein Rezept vorhanden" on the lists, "⚠ Kein Rezept"
  on the board (the sentence for a screen reader), with "+ Rezept" beside it, which opens
  the meal's "Rezept hinzufügen", so that the recipe added replaces the typed words. An open
  meal stays paper with its "+", a suggestion not taken its dashed rule. The kind's edge
  stays on the fill (`mealFill`, [DESIGN.md](DESIGN.md#layout-and-screens)). Not while a
  recipe is placed. Decided on 7 December 2026: it was not visible which meals were still
  open, and a typed meal's ingredients are missing from the list; Einkauf says so too
  ([SHOPPING.md](SHOPPING.md#extras-and-foods-of-meals-without-a-recipe)).
- While planning, a planned meal is one line: its kind's edge and name ("Mittag" beside the
  dish on a phone, above it from `sm` on, as on an open meal), the dot and the dish's name
  (`.dish-name`, two lines at most), how many it is for as a quiet word ("4 Pers.", "4
  Personen" for a screen reader; only for a recipe cooked for persons, a recipe with a unit
  of its own says that below the dish), and on a phone one pen of 44px (`MealPen`). On an
  iPad and a laptop the meal itself is its pen (see "The meal's pane"). Below the line
  stands only what else the meal holds, as words: "Dazu: 1 Dinkelbaguette", "+ 4
  Extra-Portionen für Reste am Di Abend", a typed meal's foods, and that it has no recipe yet
  with "+ Rezept" (above), its two ways also in the pane. Until 30 November 2026 the persons were a stepper on the
  line from the tablet width on, and the two ways stood under the line. Decided on 25
  November 2026 from drawn drafts: with its stepper and a row of five signs a planned meal
  was about 150 points tall on a phone, the page held about 80 controls, and a week was four
  screens long.
- The pen opens what the row of signs under the meal held, each a row with its sign and its
  words: Personen (the stepper, on a phone only), "Anderes Gericht", "Etwas dazu" (with
  recipes), "Lebensmittel" (a typed meal, or recipes with foods), the extra portions or
  "Mehr kochen für Reste" (its form folds out in the row), "Auf einen anderen Tag" (see
  "Moving a meal") and "Entfernen". On a phone it is a sheet from the foot of the screen,
  from the tablet width on the meal's pane ([DESIGN.md](DESIGN.md#controls-and-sizes)). A
  step of the persons or of the extra portions leaves it open, also when the page comes back
  from the server and draws the meal afresh: it opens again as it was, without its entrance.
  Every other row is done with it. The server actions are the same as before the pen.
- "Entfernen" empties the meal at once, with "Mo Abend geleert · Widerrufen" at the foot for
  five seconds (`MealSection`, `restoreSlot`), also when its last recipe is stepped to
  nothing. The way back writes the meal again, persons, foods and extra portions, unless it
  was planned meanwhile, and the leftovers planned from it are its again. One tap beside the
  plus had erased all of it for good, while the whole week asks first (audit, 24 November
  2026).
- Until 25 November 2026 the meal was its dish with the stepper beside it and a row of signs
  under it (pen, plus, Lebensmittel, bin), "Mehr kochen" a quiet grey word among them that
  opened its form under the row (`?mehr=<date>.<meal>`); a saved meal's pen opened it that
  way until 30 November 2026. Before that the household found a row of words, and "Mehr
  kochen" on a line of its own, took too much room; with the persons on a line of their own,
  a planned week was 3,800 points tall on a phone.
- A week ahead planned to its last lunch and dinner (`weekPlanned`) is celebrated once per
  device (`WeekDone`): a stamp, "Woche steht!", is pressed onto the screen and the colours
  of the kinds of meals fly off it, 1.8 seconds, meant to be seen. Only a week the device
  saw still open: weeks planned before are not celebrated out of the blue. It is put into
  the body, as the page's transform would pin a fixed overlay to the page.

## The week on a phone

- On a phone (`onTablet()`, see [ARCHITECTURE.md](ARCHITECTURE.md#phone-ipad-and-laptop))
  `/woche` reads first (`PhoneWeek`, `src/app/(app)/woche/phone-week.tsx`), the screen
  picked from drafts on 29 November 2026. The week is mostly planned on the iPad, but a
  phone plans too, when the iPad is out of reach (30 November 2026; from 25 to 30 November
  a phone only read the week and changed today's meals). It reads the week, the week after
  it (for leftovers), the week's extras and the library's titles, nothing that only the
  iPad's planning shows: no suggestions, wishes, history or season. The planning's
  parameters in the address (`?frage=`, `?rezept=`, `?t=extra`) do
  nothing there; the page of a meal's foods (`/woche/lebensmittel`) is the same as on the
  iPad, and the chooser of a recipe is a page of its own (`/woche/auswahl`), where the iPad
  has the meal's pane.
- "Heute" comes first, by the same rule as on the iPad (`Today`, with `phone`): the date
  small beside it, each meal by its short name (Mittag, Kaffee, Abend) and today's dishes
  large (26px, bold), the weekend under them as on the iPad. No greeting and no stamp. It
  changes nothing: "Ändern" stood beside today's meals until 30 November 2026, two large
  buttons on the first screen; the meals change in the week's list below. Its one button is
  "Kochen" for the meal that comes next (see "The plan on screen").
- Then the week's head: "Wochenplan" small with the week's range as the page's heading, and
  "Mehr" at its right end. "Mehr zur Woche" holds the week's count, "Ziele der Woche",
  "Statistik", "Alle Wochen", "Drucken" (the plan's PDF, shared from the installed app as on
  the iPad), and one line naming what is under "Außerdem", to read
  ([DESIGN.md](DESIGN.md#controls-and-sizes)).
- The week is a plain list on the pad: a day's short name and date beside its meals, each
  meal a line with its name small and its dishes bold with their kind's dot, a dish with a
  recipe a link to it, 44px tall, a meal without one its words, an open one "offen";
  Sunday's coffee only when something is planned for it (`weekStrip`). At the end of its
  line a planned meal has its pen, an open one a quiet "+" that opens the chooser. A planned
  meal is filled green, a typed one without a recipe amber with "Achtung: Noch kein Rezept
  vorhanden" and "+ Rezept" under its words (see "The plan on screen"). In the
  running week it starts with today, as the iPad's sheet does. Under the pad "← Vorige
  Woche" and "Nächste Woche →".
- A meal's pen opens the same sheet as on the iPad, from the foot of the screen (`MealRows`,
  `src/app/(app)/woche/meal-rows.tsx`, shared with the iPad and the laptop): the persons,
  "Rezept ansehen", "Kochen" (the cooking view for as many as the meal cooks), "Anderes
  Gericht", "Etwas dazu", "Lebensmittel", the extra portions or "Mehr kochen für Reste",
  "Auf einen anderen Tag" and "Entfernen" with its "Widerrufen". What a meal is instead of a
  recipe (Vesper, Reste and the others) is chosen under "Anderes Gericht", as on the iPad.
  "Rezept ansehen" and "Kochen" keep the meal open: back from the recipe ("← Wochenplan" or
  the browser's back), the week opens with the same sheet again, not Rezepte
  (`data-keep-open`, 30 November 2026).

## The week as a board

- From 64rem on (1024 px: a laptop, an iPad held across) the week is a board
  (`WeekBoard`, `.week-board`): the sheet of the pad with its holes, seven columns from
  Monday to Sunday with a hairline between them, today's name under the highlighter, and a
  row for lunch and one for dinner, ruled across; Sunday's coffee is a short row of its own
  under dinner, so that lunch and dinner stay level on every day. Below 64rem nothing
  changed: an iPad upright (810 px) has the list. Decided on 25 November 2026 from drawn
  drafts: on a laptop and an iPad held across the week was a long page, the plan started far
  down and took three screens, while the paper plan on the fridge shows the whole week at
  once; the household wants it to feel like a native app, not a website.
- The whole week fits the screen below the header at 1024 by 768 and at 1280 by 800. For
  that the parts above it are compacted on the board: the greeting without the day above it
  (today's column says it), the week's count under it and "Heute" beside both, without the
  weekend; then one row: the views, the week's capsule, "Statistik" as its sign,
  "Vervollständigen", "Mehr" (a panel at its button with "Alle Wochen" and "Drucken"),
  "Woche leeren" as its eraser and "Speichern". On a phone "Statistik" stays in "Mehr". Seven pills stood in it, the busiest line of the
  screen, and at 1024 px "Speichern" broke onto a row of its own (29 and 30 November 2026).
  "Woche leeren" is not in "Mehr": it rubs the sheet out before it sends, and a sheet closes
  on a form sent from it. A narrow column for "Heute" beside
  the board from 80rem was weighed and left: inside the page's 64rem it left seven columns
  of about 110 px, and the board needs the width more.
- The board is where the week is planned: on the iPad held across, or a laptop. A phone
  plans only when nothing else is at hand, and an iPad upright keeps the list (29 November
  2026).
- A meal's place is quiet (29 November 2026: the cells were too tight, with too much text).
  Lunch and dinner are named once, in Monday's column at the board's left edge; elsewhere
  the line keeps its place, so that a row's dishes stand level. A planned meal shows its
  dish in three lines at most (`.dish-name`), its kind as its edge (no dot beside the dish:
  the same colour twice) and what goes with it ("Dazu: …"); the persons only where they
  are not the household's ("5 Pers."; `.usual-servings`). A suggestion is its name in
  lighter ink above its dashed rule; its reasons are in its pane and said to a screen
  reader. An open place is a faint "+" at its foot, and nothing else.
- A cell holds no buttons (30 November 2026: the signs at the foot of every cell, a planned
  meal's pen, a suggestion's tick, dice and pen, an open place's dice and "+", were too many
  and too small, from 30 November for a day; before that the pen stood in a cell's top
  corner). A tap anywhere on a meal opens its pane, and so does a right-click; see "The
  meal's pane". Its dish's name is no link on the board: the recipe is a row of the pane.
  The one exception, decided on 7 December 2026: a typed meal without a recipe shows
  "⚠ Kein Rezept" and "+ Rezept" under its dish (see "The plan on screen"). The link lies
  above the meal's button, beside it in the cell and not inside it: a tap on "+ Rezept"
  adds the recipe, a tap elsewhere on the meal opens its pane, and a press on it drags
  nothing.
- While planning a meal is dragged to another place of its week: pressed and moved a few
  pixels with a mouse, or held for a moment with a finger, so that a finger still scrolls
  and taps. A drop does what "Auf einen anderen Tag" does (`moveMeal`, the same server action
  with `brett`, which draws the page again without jumping to the day): a free place takes
  it, a planned one swaps with it, and leftovers before their meal are refused with the
  rule's sentence. The board says it while the meal is over the place ("Hierher
  verschieben", "Tauscht mit Tomatensalat", or the refusal), the meal lands at once, and
  the server's answer follows. Escape, or a drop beside the places, puts it back. Sunday's
  coffee is not dragged, as it does not move. The keyboard and a screen reader move a meal
  with the pane's "Auf einen anderen Tag" (see "Moving a meal"); how the drag looks and moves:
  [DESIGN.md](DESIGN.md#layout-and-screens).

## The meal's pane

- On an iPad, either way, and on a laptop everything that changes a meal is in its pane, a
  panel down the right edge of the screen (`MealPen` with `whole`, `ActionSheet` as a
  `pane`), on the board and on the iPad's upright list alike (30 November 2026: the
  buttons in the board's cells were too many and too small). The meal itself is the pen: a
  tap anywhere on it opens the pane, and the week makes room for it, so that the meal stays
  in sight beside it, marked; on the board a day keeps a readable width and the week scrolls
  sideways where seven do not fit. Another meal tapped takes the pane, without its entrance;
  "Fertig" or Escape closes it, and the week has its width back. The page beside it stays
  in use: nothing is dimmed, the week scrolls and a meal is still dragged.
- A planned meal's pane holds the rows of its pen on a phone (`MealRows`, see "The week on
  a phone"), with the persons first; a typed meal without a recipe has "Rezept hinzufügen"
  and "Braucht kein Rezept" above them. A suggestion's pane says "Vorschlag", its dish and
  its reasons, then "Übernehmen", "Was anderes", "Rezept ansehen" and "Selbst wählen", which
  makes the pane the chooser. "Was anderes", "Rezept ansehen" and "Kochen" keep it open;
  back from a recipe the week opens with it again.
- An open meal's pane is the chooser of a recipe (`ChooserPane`,
  `src/app/(app)/woche/chooser-pane.tsx`; the address names the meal,
  `?waehlen=<date>.<meal>`): "Ohne Rezept" first, one short row (Vesper, Reste, Auswärts, Oma
  Heidrun, Keiner daheim; none for Sunday's coffee), then the cookbook's search and filter,
  "Vorschläge" with their reasons, "Favoriten" and "Ähnliche Rezepte". A pick plans the meal
  at once, and the pane goes on to the next open lunch or dinner (`?weiter=`,
  `nextOpenMeal`), with a line on top saying what was just planned ("✓ Montag Mittag: Forelle
  Müllerin"), and "Lebensmittel" beside it for a meal without a recipe such as a Vesper, as
  the chooser's page offers it. A dish the cookbook does not have is written down as typed:
  the last row under the search, "„Pestonudeln“ eintragen · Rezept später hinzufügen", plans
  it as words (`TypedEntry`), and its recipe is added later with the pane's "Rezept
  hinzufügen"; typed as a recipe's title, it is that recipe. "Anderes Gericht" and "Etwas
  dazu" of a planned meal open the same chooser in its pane, saying "Statt: …" or "Dazu zu:
  …", the latter with "Dazu, ohne Rezept"; the pane closes after the pick. Closed with
  "Fertig" or Escape, the page is the week again (`leave`), so that the meal's pane holds its
  rows when opened again and a reload opens no chooser. Escape with a filter's list open
  closes the list only. The pane keeps its width. Decided on 6 December 2026: the chooser was
  a page of its own, and the week was left to plan a meal; now the week stays in sight and
  what is picked fills its cell.
- A form sent from it ("Übernehmen", "Entfernen") closes it at once, and the meal answers
  the tap until the page comes back: a suggestion taken reads as planned, a meal removed
  pales and is struck out (`data-doing` on the pen, [DESIGN.md](DESIGN.md#controls-and-sizes)).
- While a recipe is placed ("Einplanen" on a recipe), a meal has no pane: it is a place,
  with "Hier einplanen", "Ersetzen" or "Dazu einplanen".

## Pinboard note

- "Drucken" (a printer, in the row of the plan's actions once anything is planned) makes the
  week a PDF the size of a postcard (A6) to pin up (`planNote` in `src/lib/plan-note.ts`,
  `planNotePdf`): every day a row with its lunch and dinner, Sunday's coffee only when
  planned, leftovers as "Reste vom Di", a meal with several recipes joined by "+", at most
  two lines a meal, an open meal a faint line to write on, and the extras at the foot.
  Black on white like the shopping notes. In a browser it opens in a tab of its own
  (`inline`), to print or keep from there; in the installed app it goes to the share sheet
  (`PdfLink`, see [ARCHITECTURE.md](ARCHITECTURE.md#installed-app-pwa)). Until
  24 November 2026 it was a pushpin, "Für die Pinnwand": David found it confusing, it did
  not say what it does. When it shows its word on a phone: see
  [DESIGN.md](DESIGN.md#controls-and-sizes).

## Ways back from a recipe

- A recipe opened from the week plan or from the favourites leads back there
  (`lib/origin.ts`: the link carries `?von=woche&w=<week>` or `?von=favoriten`), and so does
  one opened from any other list of recipes: the open book of the Regal
  (`?von=regal&buch=`), a category's tab (`?von=entdecken&art=`), "Alle Rezepte"
  (`?von=alle`), the stack, the fridge and the roulette. The household landed on Entdecken
  from the Regal (October 2026). From anywhere else it leads to "Entdecken". Nothing but a
  week, its day, a book, an edition and a category is taken from the
  address. Opened from a list or the week plan, the link back is a step back in the history
  (`BackToList`, `canStepBack`), so the filter and the place on the page are kept, and each
  shelf is scrolled sideways as it was (`ListMemory`, `cameBack`). The link opened the list
  afresh before, unfiltered and at the top, and the week at Monday while the household was
  planning Sunday. Whether the step before the recipe is that list is measured once the
  recipe is shown (`withRecipeShown`), not as the list is left: a list that was itself
  stepped back to still counts the pages after it in the history's length, so the way back
  from the second recipe opened from a list lost the filter (found on 30 November 2026).
  The entries that a view or a sheet over the page adds
  ([DESIGN.md](DESIGN.md#app-feel-and-loading)) are not counted, and the list is put back
  when it was reached by a step in the history. Where it cannot step back, the link from
  the week carries the day (`&tag=<date>`) and lands on it (`#tag-<date>`); `ListMemory` goes to the anchor itself,
  as the router looked for it while `loading.tsx` was shown.

## Statistics

- "Statistik" (`/woche/statistik`) stands next to "Alle Wochen" on the week plan and on that
  page, not among the sections: the phone's row held five when this was decided, and looking
  back is part of the week. Two views as a segmented control, "Essen" and "Einkauf", and a
  week, a month (the default) or a year with the capsule to go back and forward.
- A month and a year are whole weeks, each counted for the month most of its days are in, as
  "Alle Wochen" counts them (`src/domain/stats/period.ts`): the weekly goals stay whole weeks.
  Nothing before the household's first week, or without one before its first plan or note
  (`countingFrom`), and nothing after today.
- A meal planned for a day that has come counts as cooked: nothing records whether it was.
  The counting is pure (`mealStats`, `shoppingStats` in `src/domain/stats/`); the server
  reads every plan from the first week on and the period's notes (`src/server/stats.ts`).
- Essen: meals cooked and entered, different dishes, days without meat and their longest run,
  meals without a recipe; the weekly goals per kind, with a dot per week to open it (a week
  still running counts once it is decided); the kinds over time as stacked columns, each a
  link to its week or month; most cooked, first cooked, "Mal wieder kochen?" (eight weeks
  without, favourites first), cookbooks with how much of each was ever cooked, main
  ingredients, cuisines, effort on working days and at the weekend, the season, leftovers,
  coffee and cake, recipes added.
- Einkauf counts what was done in the app (`shopping_line_state`, `shopping_manual_entry`):
  an errand is a note with something bought on it, and whoever made its last tick finished
  it. A calendar of the days shopped, errands over time and per weekday, per place and per
  supermarket (the kind of grocery decides, as on the note), what was bought on most errands,
  what was left out or bought otherwise, who shops, lines written by hand, dm. An errand done
  from the paper note leaves nothing to count, and the page says so.
- A statistic with too little behind it says what it needs (`Stat`: have and need) instead
  of drawing an empty chart: a trend two weeks or months, a ranking a dish cooked twice,
  "Zum ersten Mal" four weeks of plans before the period, "Mal wieder" eight weeks of plans.
- Charts are HTML drawn on the server in the kinds' pastels (`stats-charts.tsx`), the
  supermarket a warm grey beside the market's green. Nothing grows or counts up: the
  figures are read. A figure is its number on the paper with what it is muted below
  (`Figure`), a weekly goal a row as the week's count is, with a 44px dot per week, and a
  statistic with too little behind it one muted line, without the kinds' pastels (why:
  [DESIGN.md](DESIGN.md#colours-of-kinds)). The arrows of the period stand beside its
  name, as the week's beside its range: on a phone they took a third row of controls. A new period or view fades in where the old one stood (`.stats-in`).
  Not counted yet: wishes fulfilled (the mark goes when a recipe is planned), amounts bought,
  spending, and what ran out at home.
- "Entdeckt", as wide as the large cards (`discoveryStats`, `src/domain/stats/discovery.ts`):
  dishes cooked for the first time in the period, how much of the library was ever cooked,
  the cuisines cooked of those the library has, and five badges for trying something new,
  each saying how far it is (five new dishes in a calendar month, every cuisine once, four
  weeks in a row each with something new, fifty different dishes, half of a cookbook of at
  least ten recipes). It belongs to looking back, not to Entdecken (October 2026).
