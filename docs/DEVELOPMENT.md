# Development

How changes are made, tested and merged, and the pitfalls of this machine and this project
that cost time before.

## Branches and pull requests

- `main` is production. Merging into it deploys the app to https://familyessensplan.vercel.app
  (Vercel). It does not apply migrations: those are pushed by hand before the merge (see
  "Migrations").
- Every change starts as a branch from an up-to-date `main`:
  `feat/<topic>` for something new, `fix/<topic>` for a bug, `docs/<topic>`, `chore/<topic>`
  for tooling and dependencies. One branch per change, not per phase or per area.
- The branch becomes a pull request. Vercel builds a preview of it, which only the test
  household can sign in to (`src/lib/preview.ts`). The pull request says what changed for
  the family and how to test it by hand.
- Merge with a merge commit, so the small commits stay in the history. GitHub deletes the
  branch on merge ("Automatically delete head branches" is on). Delete the local branch too
  (`git branch -d`, or `git fetch --prune` and `git branch -vv` to find gone ones).
- Rarely more than two branches are open. A branch that waits for another is rebased onto
  `main` once the other is merged; branches are not stacked.
- Until November 2026 the work went in phases, one long branch each, stacked on the one
  before ([HISTORY.md](HISTORY.md)). That left 44 branches behind; they were deleted after
  their content was found in `main`.

## Migrations

- A migration reaches the family's project by hand, before its pull request is merged:
  `npx supabase db push` (it lists what it would apply and asks; where the linked project
  cannot be reached, `--db-url` with `BACKUP_DB_URL` from `.env.local` does the same).
  Nothing applies it on a merge. The docs said until 30 November 2026 that Supabase's
  GitHub integration did; it applied none: after #87 and #88 were merged that day their
  migrations were missing from the database, an invitation rule was not in force, and only
  because #88 reads its new column tolerantly did Einkauf keep working.
- Keep a migration additive, so the code on `main` still works with it once it is pushed,
  and say at the top of the pull request that it has one and whether it is applied.
- The tests' project gets it with `npm run db:push:test`.
- After a migration, regenerate the types with `npm run db:types`.

## Testing

- Unit tests (`npm test`) run without a network: migrations, seed and RLS against an
  embedded Postgres (PGlite) in `supabase/tests/`.
- Browser tests (`npm run e2e`) run against a Supabase project of their own, in an
  organization of its own, as its test household, on a dev server of their own (port 3100).
  Its settings are in `.env.e2e.local` (`e2e/test-project.ts` refuses to run without the
  file, or when it names the project of `.env.local`). Until 30 November 2026 the tests ran
  against the family's project as a separate household: every request of a test is a line in
  the project's logs, one day of tests made about 235,000 of them, and the organization
  went over the free plan's log quota, with the family's app about to be restricted. Quotas
  are counted per organization, so the tests moved out
  ([DEPLOYMENT.md](DEPLOYMENT.md#the-tests-project) has the setup). `e2e/fixtures.ts` puts
  the test household into a known state without calling a model; `e2e/teardown.ts` empties
  it after every run.
- A dev server that is already running is used only when its port is named, and it must show
  the tests' project: `npm run dev:test`, then `E2E_PORT=3000 npm run e2e`. `npm run dev`
  shows the family's project, where the tests' login does not exist.
- A new migration reaches the tests' project with `npm run db:push:test`; the family's
  project gets it on the merge into `main`.
- The family's project keeps a test household of its own ("E2E-Test (automatisch)"), with
  its login in `.env.local`: previews sign in as it, and so does the smoke test of
  production (`npm run e2e:production`), which makes a few dozen requests.
- The config of the browser tests is `e2e/playwright.config.ts`, of the unit tests
  `tests/vitest.config.mts`; the npm scripts name them.
- The browser tests run in Chromium, on a phone (`phone`) and a desktop (`desktop`). Tests
  with `@webkit` in their title run in WebKit too, on an iPhone 14 (`phone-webkit`, 390px)
  and an iPad (`tablet-webkit`, 810px): `npm run e2e` runs them, `npm run e2e:look` takes
  their pictures. Every device of the family draws with WebKit, and the audit of November
  2026 found bugs that only it shows (Enter on a word of a datalist, focus rings on sheets,
  the height of a select, the Vorrat's columns) while every Chromium test passed. Tag a test
  `@webkit` when it is about the shopping notes and their sheets, the keyboard, or the
  layout on a small screen. Each tagged test runs twice more, so not every test is tagged:
  the 24 tagged in November 2026 add about nine minutes to a run (32 runs took 8.6 minutes
  on 24 November 2026, before four more narrow-phone tests were tagged). The narrowest
  phone's tests run on the phone only: they set its 375px for their whole file, so
  `tablet-webkit` leaves them out. The tagged tests do not yet test
  Enter on a word of a datalist; later branches add those tests. One project alone:
  `npm run e2e -- --project phone-webkit`.
- The WebKit projects start with the hint to install the app put away (`storageState` in
  the config): the family opens the installed app, and in Safari the hint stood above every
  page and pushed the Rezept-Stapel's buttons under the strip of the sections.
- WebKit for Playwright lives in `~/Library/Caches/ms-playwright/webkit-*`. After an update
  of `@playwright/test` it may need `npx playwright install webkit`; the run says so.
- A test that fails at a step that passed before, or a run that takes far longer than its
  tests add up to, is often the Mac asleep, not the app: compare `date` before and after and
  look at `pmset -g log | grep -E "Entering Sleep|Wake from"`. On battery with the lid
  closed it sleeps whatever `caffeinate` says; with the lid open `caffeinate -i` helps (a
  full run took 45 minutes with 8 failures asleep and 15 minutes under it, October 2026).
- A failure that moves from step to step across runs is the environment; one that stays at
  the same assertion is real. Under load (an import running beside it) about four tests
  failed at different places each time: rerun a failure by name with `--repeat-each 3`
  before calling it real.
- Some tests depend on the day: two failed only because the run was on a Sunday, or because
  the test user's name made the plan greet them. Read the assertion before suspecting sleep.
- `npm run e2e:production` needs a network that leaves HTTPS alone. Behind a firewall that
  reads it (a Sophos certificate in front of `*.vercel.app`, November 2026) the test
  browser refuses the page at its first step: `net::ERR_CERT_AUTHORITY_INVALID`. That says
  nothing about the deployment; run it from another network.
- `next dev` shows its own notices (an "Insight" toast, the round "N") in the lower left
  corner of the screen, where a phone's page ends with its last button since the sections
  went to the top (24 November 2026): Playwright waited for them to move and the test timed
  out ("nextjs-portal intercepts pointer events"). `signIn` hides them for the tests;
  `devIndicators: false` in `next.config.ts` does not hide the toast.
- To wait for a background test run, wait for a file the run writes when it ends. A loop on
  `pgrep -f "playwright test"` matches its own command line and never ends.

## Changing code while an import runs

The household runs recipe imports for hours on `npm run dev` in the project folder. Editing
files there hot-reloads the server mid-batch, and a half-edited state makes import steps fail
("Das Einlesen wurde unterbrochen"; the batch then waits for a click).

- Build in a separate `git worktree` outside the project folder, on a new branch from
  `origin/main`.
- Symlink `.env.local`, `.env.e2e.local`, `samples` and `supabase/.temp` into it; add `samples` to
  `.git/info/exclude` (the `samples/` ignore rule does not match a symlink). Remove these
  links by hand before removing the worktree.
- `node_modules` must be a real install there (`npm ci`): unit tests and `tsc` work with a
  symlink, but Turbopack (`next dev`, so the browser tests) refuses it.
- Apply an additive migration with `npx supabase db push --yes` before switching.
- Switch the project folder to the new branch only when no batch is running (check the
  `import_job` statuses), then confirm with `npm run e2e` (the tests start a server of their
  own, on the tests' project).
- A change to how recipes are read is expected to reach the recipes already imported too,
  not only future imports (said for servings units, October 2026): plan a script for that.
