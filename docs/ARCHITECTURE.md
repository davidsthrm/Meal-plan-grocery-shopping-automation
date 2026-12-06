# Architecture

The stack, hosting limits, security, the installed app and offline behaviour, live updates, speed
decisions, code layout, routes, data access and tests of Essensplan.

## Stack

- Next.js 16 (App Router, TypeScript), Tailwind 4, installable as a PWA.
- Supabase in Frankfurt: Postgres, Auth, private Storage bucket, RLS on every table.
- Supabase no longer grants table privileges automatically. Every migration that creates a
  table must grant to `authenticated` and `service_role` explicitly and revoke from `anon`.
- Keys are the new Supabase ones: the publishable key for the browser, the secret key for the
  server only.
- Vitest for unit tests, Playwright for a few end-to-end flows.
- UI text is written in German directly in the components. There is no strings file.
- Cache Components are switched off (`next.config.ts`): every page is private and rendered
  per request. What the server keeps between requests is the household's library alone,
  under a counter of the database (see "Speed"). Read `node_modules/next/dist/docs/` before
  using a Next.js API; version 16 differs from older ones (`proxy.ts`, async `params`,
  `PageProps<"/route">`).

## Hosting and limits

- Hosting on Vercel Hobby, functions in `fra1` next to the database, Fluid compute
  (`vercel.json`): a function has 300 seconds. A model request gives up after 90 seconds
  and is retried once only when the service is busy (`sharedClient` in
  `anthropic-reader.ts`); the supermarket search has one deadline of 240 seconds for itself
  and its street lookups (`SEARCH_BUDGET_MS`). Setup, variables, rollback and backups are in
  `docs/DEPLOYMENT.md`.

## Login, accounts and security

- Login with email and password, accounts by invite only, sign-up disabled.
  An account is made in one place only: `acceptInvite`, with the secret key, for someone who
  holds the link of an invitation a member made.
- Passwords are Supabase Auth's. "Passwort ändern" on `/einstellungen` asks for the current
  one first. "Passwort vergessen?" on the login page (`/passwort-vergessen`) has Supabase
  send a link to `/auth/bestaetigen`, which signs in, and `/passwort-neu` takes the new
  password. The answer never says whether an address has an account. The proxy lets those
  two pages through without a login.
- `/passwort-neu` and its action take only a session that the e-mail's link signed in, within
  the hour; anyone else goes to `/einstellungen`, where the current password is asked for.
  Before, any open session (an unlocked phone) could set a new password there and take the
  account over for good (found by the review of 29 November 2026). The session is known by
  its token's `amr` claim, which Supabase signs and `getClaims()` verifies
  (`isRecoverySession` in `src/lib/recovery.ts`): `recovery` for a link with a code, `otp`
  for one with the hashed token (`verifyOtp` always issues `otp`), each with the time it was
  used. The session keeps those entries for weeks, hence the hour, as long as the link works.
- "Secure password change" is on (`secure_password_change` in `supabase/config.toml`; the
  hosted project's switch is set by hand, see [DEPLOYMENT.md](DEPLOYMENT.md#supabase-auth)):
  Supabase then takes a new password only from a session younger than a day.
  "Passwort ändern" therefore sets it with the session that checking the current password
  just signed in.
- An invitation names whoever made it and works seven days at most: the insert policy of
  `household_invite` requires `created_by = auth.uid()` and an `expires_at` within a week
  (and a minute for the clock). A member leaving or removed takes their open invitations
  along (`leave_household`, `remove_household_member`); used ones stay. Before, a member could
  write through the API an invitation in another's name or for years, and a removed member
  could come back in with a link made before (review of 29 November 2026).
- A preview deployment works on the real database. It lets only `PREVIEW_ONLY_EMAIL` (the
  test household) sign in, the proxy signs anyone else out, and invitations are not taken
  there (`src/lib/preview.ts`), so every invitation link is one of production. Vercel's
  Standard Protection keeps previews to the team as well.
- Every response carries security headers (`SECURITY_HEADERS` in `next.config.ts`): no
  frames, no sniffing, the origin only as referrer (an invitation's secret is in its path),
  HSTS, and a policy without frames, plugins or foreign form targets. Scripts are not
  limited by it: the pages need Next.js's inline scripts.
- `src/proxy.ts` (the Next.js 16 name for middleware) keeps the session fresh and sends anyone
  without one to `/login`. Pages get the household through `requireHousehold()`.
- Two Supabase clients on the server: `createSessionClient()` acts as the signed-in user and
  is bound by row level security; use it for all table access. `createAdminClient()` bypasses
  it and exists only for storage. Never use it for a table without checking access first.
- A policy compares the row's household with the member's households, looked up once per
  query: `household_id = any ((select private.my_household_ids())::uuid[])`. The first form,
  `private.is_household_member(household_id)`, ran once for every row scanned, because
  Postgres cannot inline a `security definer` function, and wrapping it in `(select ...)`
  changes nothing while it takes a column: the last page of the 15,982 ingredient lines
  took 249 ms in the database, 11 ms with the lookup done once (November 2026).
  `supabase/tests/schema.test.ts` fails for a policy written the first way.
  `is_household_member` stays for functions that ask about one household.
- Every photo path a row names lies in its household's folder of the bucket
  (`private.in_household_folder`): the server signs and removes whatever path a row says,
  with the secret key, and a member can write those rows.

## Installed app (PWA)

- How it behaves like an installed app (no zoom, no bounce, upright) and the loading shapes and
  progress line: see [DESIGN.md](DESIGN.md#app-feel-and-loading).
- Installable: `app/manifest.ts`, icons drawn from the logo (`scripts/build-icons.ts`: the
  logo as it is, green to the edges for Android's mask and the iPhone), `appleWebApp` in
  the root layout. `src/proxy.ts` lets the manifest, `sw.js` and `offline.html` through
  without a login: the phone fetches the manifest without cookies.
- The installed app opens on the plate on the green: Android draws it from the manifest, an
  iPhone and an iPad need a picture of exactly their screen (`STARTUP_SCREENS` in
  `src/lib/startup-screens.ts`, drawn into `public/startup/` by `npm run icons:build`,
  named in `appleWebApp.startupImage`): upright for a phone, both ways for an iPad. They
  show it only on a page that carries `apple-mobile-web-app-capable`, which the root layout
  adds by hand (`metadata.other`): Next.js writes `mobile-web-app-capable` alone, and
  without Apple's own tag the app opened on a black screen until the first page came, about
  three seconds on a cold start, also after the icon was put on the home screen anew (30
  November 2026). The picture is taken when the icon is put on the home screen: after a
  change here, the icon has to be removed and added again.
- The app starts at `/woche` (`start_url`); the proxy sends a signed-in "/" there before any
  page is rendered. The redirect through the page "/" cost 250 to 850 ms on every start
  (October 2026). The service worker enables navigation preload: the page is asked for
  while the worker is still waking up.
- Outside the installed app, every page carries a hint above its content how to put the
  app on the home screen (`InstallHintCard`, `installHint`): Safari, known by `navigator.standalone`,
  is told where Teilen and "Zum Home-Bildschirm" are, Android gets its install prompt, and
  both say that the installed app asks for the login once more. It goes once used or put
  away (`installieren-weg` in the device's storage).
- The PDFs (the plan's "Drucken", a note's "Als PDF" and "Drucken", "Alle Zettel als PDF")
  go to the share
  sheet in the installed app, where it can share files: printing, Dateien, AirDrop
  (`PdfLink`, `navigator.share` with the file). The installed app has no browser bar, so a
  PDF opened inside it could be neither printed nor saved (David, 24 November 2026).
  Everywhere else the link opens the PDF as before, and the browser's viewer prints and
  keeps it. Safari shares only during the tap's user activation, and the PDF is made on the
  server: it is fetched as the finger lands (`pointerdown`), never with the page. Should it
  still come too late (`NotAllowedError`), the link says "PDF teilen" and its next tap
  shares the PDF already there; a sheet closed without a choice (`AbortError`) is no error.
  A PDF kept for that tap goes once a form is sent, which may have changed the plan or the
  note. Where no PDF comes (weak signal, the login run out, a failure on the server), the
  link opens as in a browser, so the page the service worker shows without a connection, the
  login page or the server's answer stands there: shared silently, the login page went to
  the share sheet as the plan's PDF, and a failed fetch did nothing at all (review of
  24 November 2026).

## Offline

- The shopping list must work offline in the shop: cached list, queued check-offs.
- The service worker is plain JavaScript in `public/sw.js`, registered in the root layout
  (`ServiceWorker`). It touches only GET requests of the app: pages of `/einkauf` come from
  the network and are kept (in production a kept page is shown after 4 seconds without an
  answer: in a shop the connection hangs rather than fails), scripts, styles and the
  typeface's files (all under `/_next/static/`) are kept
  as they load, and any other page without a connection shows `/offline.html`. The page
  names what to keep (`pagesForTheShop`, `KeepForTheShop`): the notes of the running week,
  each note, and the next errand when it lies in the week after. From Saturday on, while
  the page shows the week ahead, it keeps the running week's notes from today on with it:
  the day's market and dm are on them. A note's own page of that week does so too, since
  the notes lie beside it on a wide screen. Every kept note's page holds both panes, so a
  note's address opens without a connection on any screen; the kept `/einkauf` is drawn as
  the device's `panes` cookie said when it was kept (see [Speed](#speed)). On Saturday and Sunday the running week's own page
  and each of its notes, once opened, are kept as on the other days (`week === running`):
  the next errand leads into its own week. A copy asked for earlier
  never replaces one asked for later. `experimental.useOffline` stays off: with it a soft
  navigation offline waits forever instead of loading the kept page.
- Under `next dev` a kept page does not come to life offline (the dev runtime needs its
  socket), so the offline browser test runs on a production build (`npm run e2e:offline`)
  and skips itself under `npm run e2e`.
- Ticks and decisions in the shop (the queue in IndexedDB, the server's rule, offline use): see
  [SHOPPING.md](SHOPPING.md#ticks-and-decisions).
- Without a connection every other form is stopped before it is sent and a bar says so
  (`ConnectionGuard`); only forms marked `data-offline-ok` go. A link marked
  `data-online-only` (the PDFs) is stopped the same way. Import and settings say at
  the top that they need a connection (`NeedsConnection`), and the batch page carries on by
  itself once the connection is back. Signing out (`data-sign-out`) makes the login page
  forget the kept pages and the waiting ticks of the device.

## Live updates

- Supabase Realtime tells an open page that the household changed something
  (`LiveRefresh`). A table that should do so is added to the publication `supabase_realtime`
  in a migration, guarded, because the embedded Postgres of the tests has no such publication,
  and to `DAILY_TABLES` or `LIBRARY_TABLES` in `src/lib/live-refresh.ts`:
  `supabase/tests/realtime.test.ts` holds the two to each other. The plan, the notes and the
  Merkzettel are read again half a second after a change; recipes, tags, the catalog, the
  shops and the members, which an import writes by the hundred, after three seconds of
  quiet and at least every ten seconds while it goes on (`refreshAt`). A change within three
  seconds of the device's own form or tick (`OWN_CHANGE`, sent once the server has the
  ticks) is taken for its own coming back and is not read at all (`isOwn`): the page that
  answered the tap has it, and Realtime cannot say whose change it was. In the shop, every
  tick read the whole notes again half a second later; then the read waited until three
  seconds after the tap, which was still one more render of the whole page for every burst
  of taps and emptied the pages fetched ahead (until November 2026). What someone else
  changed in those three seconds shows with the next change, or when the page comes back
  into view. The search index of the browser is fetched again after the device's own
  change of the library, without the page. The Realtime client is a quarter of a page's script and is
  loaded once the page is idle (October 2026).
- `LiveRefresh` in the layout listens for changes to the plan, the lists, the note, the goals
  and to recipes, and calls `router.refresh()`: the page is read again from the server, under
  the same rules as on a reload. It also does so when a page comes back into view after a
  change arrived meanwhile or after half a minute away (`readOnReturn`), not after a moment
  in another app. The pages under `/import` are left out. A message about a deleted row
  carries only its key and reaches every signed-in browser, whichever household: nothing but
  "something changed" is taken from it.

## Speed

- A tap answers from the browser's memory, not the server: a page took 0.4 to 1.3 seconds
  to come, and a week or a recipe opened in front of a guest took seconds (October 2026).
  The tabs, the week's arrows (plan and notes), every link to a recipe and the way back
  fetch their whole page as soon as they are on the screen (`prefetch` on the `Link`),
  kept for five minutes (`staleTimes.static`); a page seen is kept for two
  (`staleTimes.dynamic`). Measured on a production build: those taps went from 0.4 to 1.3
  seconds to 30 to 130ms. `router.refresh()` (LiveRefresh) and the answer to every form
  clear that memory, so a change of the household still shows at once. Prefetching runs in
  production only; the browser tests run on the dev server and do not see it.
- A link that changes only the search part of the address keeps the page's place in the
  router: Next.js keys a segment's state by its path, without its search params. The page is
  read again from the server and React keeps in the DOM whatever stays the same, with its
  scroll and what is opened in it, and the loading shape does not show (a change of the
  search part is a transition). Einkauf's two panes rely on it: a tap on a row at the left
  changes only the note at the right, which is drawn anew by its key
  ([SHOPPING.md](SHOPPING.md#the-page-on-a-wide-screen)).
- What the server cannot see, the device tells it in a cookie: `panes=1` (path `/`, a year)
  while `(min-width: 64rem)` matches, removed when it stops matching (`WideScreen`,
  `src/lib/wide-screen.ts`). Einkauf reads it (`cookies()`) to open a note beside the notes
  only on a wide screen, so that a phone's page stays light. A page drawn before the device
  had said so is read once more with `router.refresh()`, once.
- The loading shapes (`loading.tsx`) and the green progress line: see
  [DESIGN.md](DESIGN.md#app-feel-and-loading). Without a `loading.tsx` a dynamic route is not prefetched.
- What the layout and a page both need is read once per request (`cache` of React):
  the household (`requireHousehold`), the signed-in member (`loadSelf`) and the Merkzettel
  (`loadOwnRestock`). The layout awaits none of it: the Merkzettel's count and the initial
  stream in behind `Suspense` (a plain Merkzettel button and an empty circle until then),
  so the frame and the page's loading shape are the first bytes. Waiting for them, opening
  the app showed nothing until they were read (October 2026). A page starts what does not
  depend on its week before it finds the week (the library on `/woche`), and reads that do
  not depend on each other go side by side: a week's recipes and foods, the library's
  recipes, tags and links, and the earlier dm entries with everything else of the notes.
- A read that needs rows of a related table filters on it in the same request
  (`week_plan!inner(week_start)`, `plan_slot!inner(date)`, `ingredient(name, synonyms)`),
  instead of looking up ids first and asking again per hundred of them. Until November 2026
  every read of a week looked up the week's id first, the history of meals and a recipe's
  last day asked per hundred meals one request after the other, and a recipe's page read
  the whole catalog, 1,366 ingredients in five requests, to name its ten lines, for each
  of up to sixty recipes a list fetches ahead. "Auf den Einkaufszettel" reads the catalog
  once for all entries of the Merkzettel it moves, and only if a kind has to be guessed.
- The server keeps a household's library between requests and reads it again only when it
  changed (`kept` in `src/server/kept.ts`): the recipes with their tags, the catalog and
  its names, the foods with a season per recipe, and the part of the search index made
  from the 15,982 ingredient lines. With 1,427 recipes the week plan, the chooser of a
  meal, Entdecken and the favourites each read all of it for every render, about 32
  requests and 1.7 MB, and so did every page fetched ahead and every answer to a button
  (November 2026). Whether it changed says a counter per household, `library_version`,
  which triggers raise with every change of `recipe`, `recipe_tag`, `tag`,
  `recipe_ingredient`, `ingredient`, `shop`, `shop_aisle_order` and `aisle_group`, in the
  same transaction. `requireHousehold` reads the counter with the household, before any
  read of the library, so what is kept under a counter is never older than it: a favourite
  tapped shows on the page that answers the tap. Requests that arrive together share one
  read. What is kept is frozen, because requests share it: never change it in place. A
  loader given no household reads afresh (the import's steps and the scripts, which run
  outside a request). The history of meals changes with every meal planned and is read per
  request. The counter's table is not in the Realtime publication: it must not make open
  pages read themselves again. The memory is one per server instance; a new instance reads
  once. A read that has not come back after ten seconds is no longer waited for by those
  who come after it (`STUCK_MS`): a request to the database that hangs is given up only
  after five minutes, and shared it kept every page of the household waiting that long. Measured on the household's data from a laptop (12 November 2026): the library for
  a list took 31 requests and 766 KB the first time and one request, the history, every
  time after; the search index 18 requests and 1.2 MB, then one.
- A tap on the plan reads only its meal, the week and the meal in one request (`findSlot`),
  beside whatever else the action reads, and writes what does not depend on each other
  side by side. Until November 2026 every write went one after the other: "Gute Idee!" 6
  to 9 round trips and now 4, the stepper 7 and now 5, "Leeren" 3 and now 2, "Mehr
  kochen" with leftovers 7 and now 2. A wish is fulfilled once its recipe is stored, not
  beside it. A step of the persons changes the recipe's row in place, two round trips
  (`changeItem`): written anew, the meal read as empty on other devices for a moment, and an
  insert that failed took the whole meal with it (audit, 24 November 2026).
- The plan answers a tap before the server does (see
  [DESIGN.md](DESIGN.md#controls-and-sizes)): its forms stay plain forms, and styles on
  the pending button show what the tap did. The stepper shows the number of the tap on its
  way and sends each tap's own number, so quick taps add up; the extra portions' stepper
  too, since the audit of 24 November 2026 (a form per sign refused a quick second tap).
- A decision from the shop looks each note's list up once, and reads the lists and the
  week's notes together; what follows from it is written side by side, except writes to
  the same row of `shopping_line_state`. A line moved to another note waited for about 16
  requests one after the other and waits for about 9, most of them the week's notes; another
  shop on the same note 4 and now 2; a part bought with the rest moved 8 and now 3 (November
  2026). The week's notes are still built for a move, to find the notes a line's parts are
  from. The device knows them and could send them, but the server would lose its check
  that the line is still on that note: from a page out of date, a line someone else moved
  already would be moved again, and a part added since would stay behind. Decided against
  in November 2026; the move shows at once on the device anyway.
- The week plan and the filters are plain forms and links: a server action per button, the
  filter in the address. They work before any script has loaded and need no client state.
  The filter's words on an iPad and a laptop are `<details>` and open without a script too;
  the phone's filter sheet is an `ActionSheet` and needs one (30 November 2026: on the
  family's iPad a tap on "Filter" did nothing while it opened the browser's own popover,
  which needs iPadOS 17).
- Server actions of one browser tab run one after the other. Work that should run side by side
  (the import steps) goes through a route handler instead: `src/app/api/import/`.
- `/api/suche` hands the signed-in browser the library as a search index
  (`SearchIndex`: recipes, and per recipe which catalog ingredients it uses). The search
  field (`LiveSearch`) fetches it once per visit and searches it with the same pure
  `searchRecipes` the server uses, so a list unfolds with the first letter and changes with
  every further one. Sending the search still goes to the server and works without scripts.

## Phone, iPad and laptop

- The functions are split by device (decided on 25 November 2026): a phone shows the week at
  a glance and today's meals, shops, browses a little and photographs a recipe; the week is
  planned and the recipes are looked after on the iPad and the laptop; the view for the shop
  ("Jetzt einkaufen") is the phone's. It is the screen that decides, never a setting per
  person: the family found planning on a phone cramped, and the pages for it made the
  phone's screens long. What is built of the split so far is listed below; the rest is in
  [STATUS.md](STATUS.md#next-steps).
- One line divides the two, the stylesheet's `tablet`: 46rem wide and 30rem high at least,
  an iPad upright or across and a laptop, not a phone held across. `src/lib/tablet.ts` has
  the same line for scripts (`TABLET_MEDIA`), and `tests/tablet.test.ts` fails when the two
  differ.
- Where only the arrangement differs, the stylesheet decides (`tablet:`). Where a phone must
  not load something at all, the server decides, and it cannot see the screen: the device
  says what it is in a cookie (`tablet=1`, written by `TabletWatch` in the app's frame, taken
  away when the screen stops being one, such as an iPad's window made narrow beside another
  app), and a page asks `onTablet()` (`src/server/tablet.ts`) before it reads anything. No
  cookie means a phone: the lean page is the one that is never wrong to send. A large screen
  that opens the app for the first time therefore gets the phone's page once; `TabletWatch`
  writes the cookie and has the page read again, one hop. A page hidden with the stylesheet
  alone would still be read from the database and sent to the phone.
- The iPad's and the laptop's alone so far: the pages for looking after the recipes
  (planning the week was too from 29 to 30 November 2026). A phone's `/woche` is a page of its own
  (`PhoneWeek`, see [PLANNING.md](PLANNING.md#the-week-on-a-phone)) that reads nothing only
  the iPad's planning shows; a phone plans with pages of their own (`/woche/auswahl`,
  `/woche/lebensmittel`), when the iPad is out of reach (30 November 2026). On the iPad the
  chooser of a recipe is the meal's pane, and `/woche/auswahl` for a meal leads there. For looking after the recipes:
  checking what was read with doubts (`/import/pruefen` and the pages under it), the new
  ingredients (`/import/vorschlaege`), "Alle Rezepte" (`/import/rezepte`), the Stichworte
  (`/rezepte/stichworte`), and on the import's page (`/import`) the batches of many pages,
  the checks and the earlier batches. A phone gets the page's name and "Das geht am iPad
  oder Laptop." in their place (`TabletOnly`), and on `/import` the ways to add one recipe
  with one line naming the rest. Where a phone showed a link to the review (Entdecken, a
  batch's page, the note after a photo), it says how many recipes wait for it on the iPad or
  laptop.
- In the browser tests `signIn` gives a screen of that size the cookie, as a device has it
  that opened the app before; `onPhone(page)` skips what is not a phone's.
  `e2e/device-split.spec.ts` checks both sides and the one hop.

## Code layout

- `src/domain/`: pure TypeScript. No imports from Next.js, React, Supabase, the Anthropic SDK
  or Node built-ins. ESLint enforces this. Tests sit next to the code as `*.test.ts`.
- `src/server/`: everything that talks to the database, storage or a model. `src/app/`:
  routes and UI. `src/lib/`: small helpers shared by server and browser code.
- `src/domain/library/`: the recipe library as data (`RecipeSummary`), its filter and the
  shelves of the browse page. `src/domain/recommend/`: the balance of a week and the
  suggestions. `src/server/library.ts` and `src/server/planning/week.ts` load and store what
  they work on.
- `supabase/migrations/`: schema. `supabase/seed/*.ts` is the single source for the catalog
  and seed recipes; `supabase/seed.sql` is generated from it.

## Routes

| Route                                      | What it is                                                                                                                                                                                                                                                     |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/woche`                                   | The week plan, start page. `/woche/pdf?w=` the week as a note for the pinboard; `?t=extra` shows what the week needs outside its meals, `?frage=<date>.<meal>` the meal a suggestion was asked for, `?mehr=<date>.<meal>` the meal "Mehr kochen" is open under |
| `/woche/auswahl`                           | Choosing a recipe for a meal (a phone) or for the extras                                                                                                                                                                                                       |
| `/woche/lebensmittel`                      | What to buy for a meal without a recipe                                                                                                                                                                                                                        |
| `/woche/ziele`                             | The goals of a week                                                                                                                                                                                                                                            |
| `/woche/verlauf`                           | All weeks, month by month                                                                                                                                                                                                                                      |
| `/woche/statistik`                         | How the family eats and shops: `?zeit=woche\|monat\|jahr` with `&am=<monday\|yyyy-mm\|yyyy>`, `&bereich=einkauf` for the shopping                                                                                                                              |
| `/rezepte`                                 | Browse and search, called "Entdecken"; `?art=<category>` a category's tab                                                                                                                                                                                      |
| `/rezepte/regal`                           | The shelf of cookbooks; `?buch=` the open one, `&ausgabe=` an edition                                                                                                                                                                                          |
| `/rezepte/stapel`                          | The recipe stack; `?art=` one category                                                                                                                                                                                                                         |
| `/rezepte/zutaten`                         | "Was ist noch da?"; `?z=<food>` per food tapped                                                                                                                                                                                                                |
| `/rezepte/roulette`                        | `?k=<main>.<cuisine>.<effort>` the combination shown                                                                                                                                                                                                           |
| `/import/rezepte`                          | "Alle Rezepte", every recipe as a table to look after; it was the Regal under Rezepte until October 2026; `?stichworte=<id>` opens a row's tags, `?loeschen=<id>` asks before deleting                                                                         |
| `/rezepte/saison`                          | "Was hat gerade Saison?"; `?monat=1..12` another month, `?zutat=<key>` the recipes with one food                                                                                                                                                               |
| `/rezepte/stichworte`                      | The tags themselves; `?stichwort=<id>` opens one                                                                                                                                                                                                               |
| `/favoriten`                               | Favourites                                                                                                                                                                                                                                                     |
| `/rezepte/[id]`                            | A recipe; `?stichworte=bearbeiten` changes its tags in place, `?portionen=` how much is cooked                                                                                                                                                                 |
| `/rezepte/neu`                             | A recipe typed in, or with `?art=text` pasted as text                                                                                                                                                                                                          |
| `/rezepte/[id]/bearbeiten`                 | A recipe corrected by hand                                                                                                                                                                                                                                     |
| `/rezepte/hinzufuegen`                     | A recipe added: photo, pasted text or typed; `?d=<date>&m=<meal>` for a meal planned as text                                                                                                                                                                   |
| `/import/pruefen/angaben`                  | Assigned fields that do not fit; `?feld=` one of them                                                                                                                                                                                                          |
| `/import/pruefen/doppelt`                  | Duplicates; `?behalten=<id>&weg=<id>` asks before a merge                                                                                                                                                                                                      |
| `/import/pruefen/schritte`                 | Steps read with doubts                                                                                                                                                                                                                                         |
| `/einkauf`                                 | The shopping notes of a week as tiles; `?zettel=<date>.<place>` shows one of them picked up. From 64rem the notes are rows beside the open one, without `zettel` the next errand                                                                               |
| `/einkauf/pdf`                             | All notes, or with `zettel` one, as a PDF                                                                                                                                                                                                                      |
| `/merkzettel`                              | What ran out at home, as a page; the header pulls the same note down over any page                                                                                                                                                                             |
| `/einstellungen`                           | Settings                                                                                                                                                                                                                                                       |
| `/einstellungen/vorrat`                    | What is usually at home                                                                                                                                                                                                                                        |
| `/import`                                  | Import; `?d=<date>&m=<meal>` when it was opened from a meal planned as text                                                                                                                                                                                    |
| `/einladung/[token]`                       | Joining a household (outside the login)                                                                                                                                                                                                                        |
| `/passwort-vergessen`, `/auth/bestaetigen` | Outside the login; the latter is the link of its e-mail                                                                                                                                                                                                        |
| `/passwort-neu`, `/kein-haushalt`          | Need a login but no household                                                                                                                                                                                                                                  |

## Data access

- The API returns at most 1000 rows per request and cuts a longer answer off without saying
  so. Anything that can grow beyond that is read with `allRows` (`src/server/catalog.ts`):
  recipes, recipe tags, ingredient lines, import jobs, and the catalog itself. A table longer
  than a page is read four pages at a time (`readPages`), so its query needs a unique order:
  the ingredient lines of 880 recipes are eleven pages, and one after the other they kept
  the import page waiting for seconds. The catalog was read in one request until it had 1024
  ingredients; Zucker and Zwiebeln then did not exist for the app. `tests/paging.test.ts`
  scans the source for reads of growing tables that are neither narrowed nor paged.
- A change writes what comes before it deletes what was there, or does both in one
  transaction: a database function with the caller's rights (`security invoker`,
  `set search_path = ''`, row level security deciding whose rows it touches). Whatever can
  fail slowly or for outside reasons, a model, a proposal, building the rows, comes before
  anything is removed. Each request of the Data API is a transaction of its own, so a
  delete and an insert sent one after the other can stop half done. The review of 29
  November 2026 found two such places: "Ändern" on a recipe deleted its ingredient lines
  and then proposed unknown ingredients, which can ask a model, so a failure left an
  approved recipe empty and its meals without lines on the shopping notes; and a planned
  meal written again ("Etwas dazu", a side taken off, "Anderes Gericht") lost its recipes
  when they could not be written, and the cleanup then removed the whole meal, its foods,
  extra portions and the link of its leftovers. Both are one function now,
  `replace_recipe_lines` and `write_plan_slot`; a meal that the same call has just created
  is the only one removed again when its recipes cannot be written.

## Tests

- `e2e/`: Playwright tests. `e2e/fixtures.ts` puts the test household into a known state
  without calling a model: a made-up cookbook of twenty recipes ("E2E Kochbuch", "Zweites
  Buch"). It exists only while tests run: `e2e/teardown.ts` empties the test household after
  every run. The real household's recipes are never used for tests.
- `supabase/tests/`: applies migrations and seed to an embedded Postgres and tests schema
  constraints and RLS. A new table must have `household_id`, RLS and a policy, or these fail.
  `isolation.test.ts` has a member of a second household try to read, change, delete, add
  and move rows of the first in every table; a new table needs a row in its fixture, or it
  fails.
- `tests/fixtures/sample-week/`: the handwritten plan, list and recipes, transcribed, plus
  `inputs.json` with what else the list depends on (free entries, at-home ticks, what is
  bought later, which recipes are still pending).
- `tests/acceptance/`: builds the list for that week with the real catalog and compares it
  with the handwritten one. `npm run sample-week` prints both.
