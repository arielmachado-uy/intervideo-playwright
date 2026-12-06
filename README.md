# Intervideo Playwright

<img width="1042" height="754" alt="image" src="https://github.com/user-attachments/assets/1109f1b4-b8ce-4129-aef0-abfa28fab9e7" />

How to test **video and interactive live tools** with Playwright + TypeScript.

The repo has two parts:

1. **`app/`**: a miniature live-video platform with a player, a countdown to the live event, polls pushed over WebSocket, shopping ads synced to playback, and an admin panel. It is the system under test.
2. **`tests/`**: the Playwright framework that tests it: UI, API, real time, fake clock, `<video>` state and visual regression.

What sets it apart from a TodoMVC example is that the hard part here is **time**: an overlay that depends on `currentTime`, a countdown you don't want to wait for, WebSocket messages that arrive while the page is still loading. Each section says what was chosen, which alternative was discarded and why, and ends with a short summary quote.

- Playwright best practices (portable baseline of 15 short rules): [.claude/rules/playwright.md](.claude/rules/playwright.md)
- Conventions specific to this repo: [CLAUDE.md](CLAUDE.md)
- App technical reference (API, WS events, bugs): [app/README.md](app/README.md)

---

## Quick start

```bash
npm install
cp .env.example .env          # test user credentials
npx playwright install chromium firefox webkit   # stable Google Chrome must already be installed

npm run app                   # app on http://localhost:3000, opens it in the browser
npm run app:serve             # same app, server only (what Playwright and CI use)
npm test                      # full suite (starts the app if it is not running)
npm run test:smoke            # @smoke only
npm run test:ui               # UI mode
npm run report                # last HTML report
npm run typecheck             # type check with tsc
```

Users (defined in `.env`):

| Email | Password | Role |
|---|---|---|
| `viewer@intervideo.test` | `viewer-pass-123` | viewer: watches the stream and votes |
| `admin@intervideo.test` | `admin-pass-123` | admin: can also open `/admin` to create, start and close polls and to manage shopping ads |

There is no sign-up: only these two work. Anything else returns "Invalid email or password".

---

## Structure

```
.
├── .claude/rules/playwright.md ← general best practices, loaded automatically by Claude Code
├── .github/workflows/playwright.yml ← CI: type check + suite
├── app/                      ← system under test
│   ├── server.js             ← Express: pages, API, cookie session
│   ├── src/config.js         ← env: users, BUGS, LIVE_AT, PORT
│   ├── src/store.js          ← in-memory data + validation
│   ├── src/realtime.js       ← WebSocket /ws with "rooms" (eventId)
│   ├── public/               ← HTML + vanilla JS + video
│   └── scripts/make-sample-video.mjs
├── tests/
│   ├── auth.setup.ts         ← writes .auth/viewer.json and .auth/admin.json
│   ├── support/env.ts        ← loads .env, users, storageState paths
│   ├── support/pollsApi.ts   ← typed API client + zod schemas for the contract
│   ├── support/adsApi.ts     ← the same for shopping ads
│   ├── support/paywallApi.ts ← the same for the paywall of an event
│   ├── support/checkout.ts   ← data for the fake checkout (valid test card and billing address)
│   ├── support/appConfig.ts  ← schema for GET /api/config (liveAt)
│   ├── pages/                ← page objects (WatchPage, AdminPage): locators and actions, no assertions
│   ├── fixtures/index.ts     ← test.extend: page objects, unique eventId (with cleanup), polls, pollsApi, ads, adsApi, paywalls, liveAt
│   ├── ui/                   ← watch.spec.ts (@smoke), admin-polls.spec.ts, admin-ads.spec.ts, poll-overlay-network.spec.ts, paywall.spec.ts, admin-paywall.spec.ts
│   ├── api/                  ← polls.spec.ts, ads.spec.ts (@api): own project, no browser
│   ├── realtime/             ← poll-overlay-ws.spec.ts (@realtime): routeWebSocket
│   └── video/                ← countdown (page.clock), playback, shop-this-look (seek), watch-visual (screenshot)
├── playwright.config.ts
├── tsconfig.json
├── .env.example              ← committed; .env is not
└── .vscode/extensions.json   ← recommends the Playwright extension
```

---

## Phase 0: environment

### Verified versions

| Tool | Version | Status |
|---|---|---|
| Node | 24.20.0 | OK (≥ 20 required) |
| npm | 11.21.1 | OK |
| git | 2.46.1 | OK |
| Google Chrome | 158 | OK, used by the `chrome` channel |
| Playwright | 1.65.1 | chromium-1255, firefox-1572, webkit-2388 |
| ffmpeg | — | Not installed (see "Test video without ffmpeg" in Phase 1) |

Nothing is installed globally.

### Git and `.gitignore`

Ignored: `node_modules/`, `.auth/`, `test-results/`, `playwright-report/`, `.env`. Also:
- `blob-report/`, produced by sharding (`--shard`), and `playwright/.cache/`, produced by component testing.
- `.vscode/*` with the exception `!.vscode/extensions.json`. Editor settings are personal, but the extension recommendation is shared with the team.

### Set up by hand, without `npm init playwright@latest`

`npm init playwright` is interactive and generates things you then have to delete: `tests/example.spec.ts`, `tests-examples/` (a TodoMVC demo), a GitHub Actions workflow and a config full of comments. Setting it up by hand means every file is there for a known reason:

- `package.json` with `@playwright/test`, `typescript` and `@types/node`.
- `tsconfig.json` with `strict` and `noEmit`. Playwright transpiles TypeScript on its own, so `tsc` is only used to check types (`npm run typecheck`). It uses `module: preserve` + `moduleResolution: bundler`, because TypeScript 7 removed `moduleResolution: node`.
- `playwright.config.ts` was written in Phase 2, tailored to this app, instead of starting from a generic config.

### VS Code extension: "Playwright Test for VSCode" (`ms-playwright.playwright`)

| What it gives | What it's used for |
|---|---|
| ▶ next to each test, debugging with breakpoints | Running and debugging a single test |
| **Pick locator** | Click an element and get a suggested locator. A good way to discuss why it suggests `getByRole` and not CSS |
| **Record new / Record at cursor** | Codegen inside the editor (always reviewed afterwards: it generates fragile locators) |
| Show browser, project selector, trace viewer | Watching the run and choosing `setup` / `chromium` |

It only works once `playwright.config.ts` exists. Everything has a CLI equivalent, which is what runs in CI or on a machine without the editor: `npx playwright test --ui`, `npx playwright codegen`, `npx playwright show-trace`.

---

## Phase 1: the app

Node + Express 5 + `ws`, vanilla HTML and JS with no frameworks, in-memory data. Small and easy to read, but it has the typical problems of an interactive-video platform: media, time, real time and roles.

### Pages

| Path | Who | What it has |
|---|---|---|
| `/login` | anyone | Email and Password with `<label>`, "Sign in" button, error with `role="alert"` |
| `/watch/:eventId` | public page, signed in to watch | Video, countdown, poll, "Shop this look", viewer count. `/watch/demo` is the default, and it is behind a paywall |
| `/admin` | admin | Create a poll (question + dynamic options), list with Start / Close / Delete. Create a shopping ad (product, price, link, second), list with Delete. Set the paywall of an event (product name, price) with a "Paywall saved" message, list with Delete |

Without a session, `/admin` redirects to `/login?next=...`. `/watch/:eventId` is public: a visitor sees the paywall of the event (and "Buy access" sends them to sign in), or goes to `/login?next=...` if the event is free. A viewer on `/admin` gets a 403.

### What is on `/watch/:eventId` and what each piece is for

| Element | How it is built | Testing technique it exercises |
|---|---|---|
| `<video>` with controls | `app/media/sample.webm` served at `/media/:eventId/video.webm`, VP8 + Opus, 20 s, 640×360 | `expect.poll` on `readyState` / `currentTime`, seeking |
| "Live event starts in mm:ss" banner | `role="timer"`, `Date.now()` + `setInterval` towards `LIVE_AT`; at zero it says "We're live!" | `page.clock` |
| Poll overlay | `<section aria-label="Poll">`. States: loading, empty ("No active polls"), error ("Something went wrong" with `role="alert"` and "Try again"), question with buttons, results | `page.route`, empty and error states |
| "Shop this look" overlay | `<aside aria-label="Shop this look">` with the ads the admin created (`GET /api/ads`). Shows the latest ad whose `showAt` the video has reached (`timeupdate` event) | Seek vs clock, data through the API |
| Viewer count | `data-testid="viewer-count"`, **deliberately without an accessible name** | When `getByTestId` is the right choice |
| Paywall + fake checkout | `<section aria-label="Paywall">` with the product name, the price and "Buy access", then `<form aria-label="Checkout">` (card, name, billing address). Only on events with a paywall, for a viewer who has not bought them | Entitlements per user state: signed out, no purchase, purchased; persistence across reload and sign-in |

### REST API

JSON, `sid` cookie session (httpOnly). Errors are shaped `{ "error": "message" }`.

| Method | Path | Auth |
|---|---|---|
| POST | `/api/login`, `/api/logout` | – |
| GET | `/api/me` | user |
| GET | `/api/config` | – |
| GET | `/api/polls`, `/api/polls/active?eventId=` | user |
| POST | `/api/polls` | admin |
| POST | `/api/polls/:id/start`, `/api/polls/:id/close` | admin |
| DELETE | `/api/polls/:id` | admin |
| POST | `/api/polls/:id/votes` (`{ option }`) | user |
| GET | `/api/polls/:id/results` | user |
| GET | `/api/ads?eventId=` | user |
| POST | `/api/ads` | admin |
| DELETE | `/api/ads/:id` | admin |
| GET | `/api/events/:eventId/access` | – (`hasAccess` is false without a session) |
| GET | `/api/paywalls` | admin |
| PUT, DELETE | `/api/events/:eventId/paywall` | admin |
| POST | `/api/events/:eventId/purchases` (checkout form) | user |
| GET | `/media/:eventId/video.webm` (the video file) | user, and a purchase if the event has a paywall |
| POST | `/api/test/reset` | only when `NODE_ENV !== 'production'` |

Status codes: **400** validation (empty question, fewer than 2 options, duplicate options, unknown option), **401** no session, **402** video not bought or card declined, **403** not an admin, **404** unknown poll, **409** state conflict (second vote, voting on an inactive poll, starting one while another is active).

### WebSocket `/ws?eventId=demo`

Emits `poll_started`, `poll_closed`, `results_updated` and `viewer_count`. **The overlay does not poll**: after the initial `GET /api/polls/active` it only reacts to these events.

### Injectable bugs (`BUGS=...`)

Without `BUGS` the app behaves and every test must pass. What each one does: [app/README.md](app/README.md#injectable-bugs).

```bash
npm run app:bugs                       # duplicate-vote-button, slow-votes, stale-results, cookie-banner
BUGS=double-vote,video-404 npm run app # any combination
```

Available: `duplicate-vote-button`, `slow-votes`, `double-vote`, `stale-results`, `cookie-banner`, `video-404`, `paywall-leak`. All seven were verified one by one: each shows up as expected.

### App design decisions

- **Polls per `eventId` ("rooms").** With a single global active poll, two parallel tests would step on each other. Each test uses its own event (`/watch/test-<uuid>`) and stays isolated. `demo` is the default, so the plain API still works.
- **Start and Close are admin-only too.** A viewer has no business starting a poll.
- **One active poll per event** (otherwise 409). Voting on an inactive one is also a 409.
- **Results are only shown after voting.** When the poll closes, the overlay goes back to "No active polls".
- **The overlay subscribes to the WS before the initial fetch**, so it doesn't miss a `poll_started` that arrives while that fetch is in flight.
- **`node --env-file-if-exists` instead of `dotenv`**: Node ≥ 20.6 has it built in, so it's one dependency less.
- **`<video>` has no ARIA role**, so the test locates it with `locator('video')`. A legitimate case of "CSS as a last resort".
- **`LIVE_AT`** defaults to start-up + 5 minutes, so each restart restarts the countdown. Tests read it from `GET /api/config`.
- **The paywall is per event, and only `demo` has one by default.** A paywall on every event would lock the unique events the other tests use. A paywall on `demo` alone could not be tested in parallel either: the viewer account is shared, so the first test that buys `demo` unlocks it for every other test. An admin adds a paywall to any event through the API, so each test buys its own.
- **The purchase is checked on the video file, not only in the page.** The video moved out of `public/` to `/media/:eventId/video.webm`, which answers 401 or 402. Hiding the player with CSS and leaving the file public would look the same in the UI and protect nothing. The `paywall-leak` bug is exactly that mistake.
- **A purchase belongs to the user's email, not to the session.** That is what makes it survive sign-out and sign-in.
- **The checkout is fake but validates like a real one** (Luhn check, expiry date, required fields, a card number that is always declined), so the negative paths exist to be tested. No card data is stored beyond the last 4 digits.
- **Emails and passwords in `.env`.** Passwords because they are secrets; emails are not, but they **change per environment** (local, staging…). App and tests read the same source, so they can't drift. If a variable is missing, the app refuses to start: failing at start-up beats allowing sign-in with empty credentials.

### Test video without ffmpeg

ffmpeg was not available, and the one bundled with Playwright is stripped down for recording test videos, so it doesn't help. The options were installing it with `brew` or generating the video without installing anything. The second won: [app/scripts/make-sample-video.mjs](app/scripts/make-sample-video.mjs) uses Playwright to open Chromium, draws color bars and a clock on a `<canvas>`, adds a 440 Hz tone with WebAudio and records it with `MediaRecorder`.

Known problem: `MediaRecorder` webm files come out **without a duration (`duration = Infinity`) or a seek index**, which breaks seeking. So the file is remuxed with **Mediabunny** without re-encoding. Result: ~830 KB, 19.99 s, seekable. Regenerate it with `npm run make:video`.

### How the app was verified

- **API with curl**: good and bad sign-in, 401, 403, the three kinds of 400, 409 on the second vote, reset, results and the redirect to `/login?next=`.
- **UI with a throwaway script** (outside the repo): sign-in error, empty state, countdown, `poll_started`, vote, `results_updated`, `viewer_count` from 1 to 2, `poll_closed`, overlay on seek.
- **Paywall with curl**: 401 and 402 on the video file, each validation error, the declined card, 201 and then 409 on a second purchase, 200 and 206 (Range) on the file after buying, still 200 after signing in again, 403 for a viewer setting a paywall.
- **Paywall in the browser** (throwaway script): signed out saw `/login` at the time (the watch page is public since, see the signed-out test); a viewer sees the paywall and no video; a declined card keeps it locked; a valid card unlocks it, and it stays unlocked after a reload and after signing out and in.
- **Bugs**: second vote returning 201, duplicated button (count = 2), "intercepts pointer events", vote taking 8.1 s, the UI stuck at 3 votes while the API has 4, "Video unavailable".

### Try it by hand

1. Normal window → http://localhost:3000/login as **viewer**: countdown and "This event is locked". `demo` has a paywall.
2. **Buy access**, fill the form with card `4242 4242 4242 4242`, any future expiry date and any CVC, then **Pay $9.99**. The video appears with the empty poll and the 👁 counter. It is still there after a reload and after signing out and in. Restart the app to lock it again.
3. **Incognito** window → as **admin**: create a poll (an empty one gives the 400 error), **Start**. It appears on its own in the viewer's window. Vote, then **Close**.
4. As **admin**: create a shopping ad on `demo` (for example at second 5). Ads load when the page opens: **reload** the viewer's page and, past that second, "Shop this look" appears.

To skip the paywall, open an event without one, such as `/watch/free`.

Use incognito because there is one session cookie per browser: signing in as one user signs you out of the other.

---

## Phase 2: framework foundation

### `playwright.config.ts`, decision by decision

| Decision | Discarded alternative and why |
|---|---|
| **`channel: 'chrome'`**: real Google Chrome, not Playwright's Chromium | Chromium lacks **proprietary codecs** (H.264/AAC) and Widevine (DRM). On a video platform you could be testing a browser nobody uses. Our VP8 webm plays in both, but an MP4/HLS stream would not |
| **`webServer`** with `reuseExistingServer: !CI` | Starting the app by hand gets forgotten, and in CI there's nobody to do it. Locally it reuses a running app; in CI it always starts a clean one |
| **`npm run app` opens the browser; `webServer` runs `npm run app:serve`** | Opening the UI saves a step when exploring by hand, but doing it from the script Playwright runs would pop a window on every test run and try to open one in CI. Discarded: one script with a `CI` check (local `npm test` would still open it) |
| **`retries` and `forbidOnly` only in CI** | Retrying locally hides flakiness. `forbidOnly` stops a forgotten `test.only` from passing CI by running a single test |
| **`trace: 'on-first-retry'`** | `'on'` is expensive. With no local retries it never records locally: to debug locally, use `--trace on` or UI mode |
| **`list` + `html` reporters (`open: 'never'`), plus `github` in CI** | `html` alone shows no progress in the terminal and hangs in CI trying to open a browser. `github` turns each failure into an annotation on the PR line |
| **`fullyParallel: true`** | Parallelizes within a file too. Requires independent tests, hence the unique `eventId` |
| **Firefox and WebKit opt-in** (`ALL_BROWSERS=1`) | Always on, they triple every local run |
| **`testIdAttribute`** left as is (`data-testid`) | Only changed when the app uses another attribute (`data-qa`) |
| **`.env` loaded in [tests/support/env.ts](tests/support/env.ts)** with `process.loadEnvFile()` | `dotenv` would be one more dependency. It loads in the module that uses it, so imports don't depend on order |

### Sign-in: viewer through the UI, admin through the API ([tests/auth.setup.ts](tests/auth.setup.ts))

- **Viewer through the UI**: real browser, form, click and **wait for the redirect** (`toHaveURL('/watch/demo')`) before saving the state. Saving earlier may miss the cookie. It also works as a smoke test of sign-in.
- **Admin through the API**: `request.post('/api/login')`, no browser. **~46 ms vs ~270 ms**, and it doesn't depend on the HTML. This is the right default almost always: the sign-in UI is tested once, in its own test.
- Both produce the same thing: a JSON file with the `sid` cookie, which tests load with `storageState`. The `chromium` project uses the viewer's by default.
- With `--grep @smoke` the `setup` still runs: `dependencies` are honored even when filtering.

### Page object + fixtures

- [WatchPage](tests/pages/WatchPage.ts) exposes **locators and actions**, not assertions. `videoReadyState()` is a query, not an `expect`.
- [fixtures/index.ts](tests/fixtures/index.ts) injects `watchPage` (no `new WatchPage(page)` in every test) and a **unique `eventId` per test**. With `/watch/demo`, another test starting a poll in parallel would make "No active polls" fail intermittently.

### The first `@smoke` ([tests/ui/watch.spec.ts](tests/ui/watch.spec.ts))

```ts
await test.step('Player is ready', async () => {
  await expect(page, 'viewer should stay on the watch page (is the stored session still valid?)')
    .toHaveURL(`/watch/${eventId}`);
  await expect(watchPage.video).toBeVisible();
  await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' })
    .toBeGreaterThanOrEqual(HAVE_METADATA);
});

await test.step('Poll overlay shows the empty state', async () => {
  await expect(watchPage.pollOverlay.getByText('No active polls')).toBeVisible();
});
```

"Player is ready" is a **gate**: if it fails, nothing else runs. It checks three things, in this order:
1. **The URL, with a custom message**: if the session expired and there was a redirect to sign-in, the error says so directly.
2. **That the video is visible.**
3. **That metadata loaded** (`readyState >= 1`). `toBeVisible()` alone isn't enough: with `video-404` the element still exists and the test passed (false positive).

Why `expect.poll`: `readyState` is not a locator, so there is no web-first assertion for it. `waitForTimeout` + `expect` is slow and flaky. `page.waitForFunction` gives no assertion message. `expect.poll` retries and fails with a clear Expected/Received.

| Scenario | Before hardening | After |
|---|---|---|
| Healthy app | passes | passes |
| Expired session | "element(s) not found" on `video`: misleading | "viewer should stay on the watch page…", Received `/login?next=...` |
| `BUGS=video-404` | **passed** (false positive) | "video metadata should load", Expected ≥ 1, Received 0 |

---

## Phase 3: best-practice baseline and CI

### Best practices kept apart from project conventions

General Playwright rules live in [.claude/rules/playwright.md](.claude/rules/playwright.md), and [CLAUDE.md](CLAUDE.md) only keeps what is specific to this repo (tags, roles, injectable bugs). The rules file is the baseline for this framework and the next ones: a new repo copies it and writes a short CLAUDE.md.

| Decision | Discarded alternative and why |
|---|---|
| **`.claude/rules/` inside the repo** | A global `~/.claude/CLAUDE.md` would also apply to projects without Playwright and isn't versioned. An `@import` of a personal file leaves the repo incomplete for whoever clones it |
| **Every rule carries its reason** | A list of prohibitions doesn't say what to do in a case the rule didn't foresee; the reason does |
| **The project CLAUDE.md wins on conflict** | A generic baseline must never override a decision made for this app |

### GitHub Actions ([.github/workflows/playwright.yml](.github/workflows/playwright.yml))

Runs on PRs and pushes to `main` and `develop`, and manually through `workflow_dispatch`.

| Decision | Discarded alternative and why |
|---|---|
| **`typecheck` job before `test`** | Playwright strips types without checking them, so a type error would go unnoticed. Failing in 10 s beats failing after installing browsers |
| **CI runs the same `npm run typecheck` as local** | A separate CI-only config drifts: the editor and the pipeline would disagree on what compiles |
| **`playwright install --with-deps chromium chrome`** | Installing all three browsers costs minutes on every run. Setup uses Chromium and the `chromium` project uses Chrome (`channel: 'chrome'`) |
| **Artifact with `if: ${{ !cancelled() }}`** | With the default `success()`, the report and traces are lost exactly when tests fail |
| **Only `playwright-report/`, 7 days** | Traces contain cookies and request bodies, and the repo is public. The HTML report already includes the traces of failing tests, so uploading `test-results/` too published the same thing twice |
| **Credentials in GitHub Secrets** | Committing them exposes them. `requireEnv` fails the run with "Missing env var" when one is missing, instead of eight unexplained timeouts |
| **`concurrency` with `cancel-in-progress`, `timeout-minutes`, `permissions: contents: read`** | Without these, a new push doesn't cancel the stale run, a hung browser burns hours and the token has more permissions than needed |
| **No sharding or `merge-reports` for now** | With a suite this small, splitting across machines adds more start-up than it saves. Add it once the suite passes ~5 minutes |
| **No browser cache** | Playwright doesn't recommend it: restoring the cache takes about as long as installing. `npm` is cached |

### CI from the terminal (`gh`)

A manual run (`workflow_dispatch`) only exists once the workflow is on the repo's default branch.

```bash
# Trigger manually
gh workflow run playwright.yml                    # on the default branch
gh workflow run playwright.yml --ref <branch>     # on another branch (it must contain the workflow)
gh run watch                                      # pick the run and follow it live
                                                  # (a new run takes a few seconds to show up)

# List runs
gh run list --workflow playwright.yml --limit 5
gh run view <run-id>                              # summary per job and step
gh run view <run-id> --log-failed                 # only the logs of failed steps

# Re-run
gh run rerun <run-id>
gh run rerun <run-id> --failed                    # only the failed jobs

# Download the CI HTML report and open it locally (with traces of failing tests)
gh run download <run-id> -n playwright-report -D ci-report
npx playwright show-report ci-report

# Checks for the current branch's PR
gh pr checks
gh pr checks --watch

# Secrets: names are visible, values never
gh secret list
gh secret set VIEWER_EMAIL                        # prompts for the value; nothing lands in shell history
```

`ci-report/` is in `.gitignore`. `gh run download` fails if the folder already exists, so delete it before downloading another report.

---

## Phase 4: network and API

### `page.route`: error states ([tests/ui/poll-overlay-network.spec.ts](tests/ui/poll-overlay-network.spec.ts))

| Decision | Discarded alternative and why |
|---|---|
| **Mock a 500 with `page.route`** | An `api-500` injectable bug. A 500 is hard to produce for real: this is the case where mocking your own backend is justified |
| **Route registered before `goto`** | Afterwards: the initial fetch fires on load and escapes the mock |
| **Glob `**/api/polls/active*`, verified by breaking it** | `**/api/polls*` doesn't match (`*` doesn't cross `/`): the test passed against the real backend |
| **`{ times: 1 }` to test "Try again"** | A counter with an `if` in the handler. Declarative, no logic, and the retry reaches the real backend |

### `waitForResponse` and its timeout trap

When voting, the wait is registered **before** the click and matches method + path. Then: status `201`, request body sent (`postDataJSON()`) and response body, and only then what the user sees.

**Trap found:** `waitForResponse` uses the **test** timeout (30 s), not the `expect` timeout (5 s). With `BUGS=slow-votes` the test passed in 10 s while the UI test failed. It was given `{ timeout: 5_000 }`: it now fails with `TimeoutError: page.waitForResponse: Timeout 5000ms exceeded`.

### API tests ([tests/api/polls.spec.ts](tests/api/polls.spec.ts), client in [tests/support/pollsApi.ts](tests/support/pollsApi.ts))

| Decision | Discarded alternative and why |
|---|---|
| **Playwright's `request` fixture** | `fetch`/axios: they don't share `baseURL`, `storageState`, reporting or traces |
| **`api` project without a browser; `API_SPECS` in every browser project's `testIgnore`** | Leaving them in `chromium`: launches a browser they don't use. Ignoring them only in `chromium`: with `ALL_BROWSERS=1`, Firefox and WebKit ran them again (caught in code review: 14 tests ×3) |
| **Role per `describe` with `test.use({ storageState })`; 401 with an empty state** | Signing in inside every test |
| **Exact status → `Schema.parse` (zod, `strictObject`) → `toMatchObject`** | `toEqual` on the whole body: `id` and `createdAt` are generated |
| **Verification read** after every write, also after each 400 ("nothing was created") | Trusting the POST response |
| **Parameterized 400s with a `for` that generates tests** | A loop of `expect` inside one test: the report wouldn't say which rule broke |
| **The client returns the raw `APIResponse`; the `polls` fixture does assert** | A client that asserts: an expected 403 would blow up inside it. A fixture that doesn't assert: a broken setup would give confusing errors later |
| **One client for tests and fixtures; `Poll` = `z.infer<typeof PollSchema>`** | Repeated URLs and a hand-written type with `as`: they drift from the contract without `tsc` noticing (the old type no longer had `createdAt`) |
| **Cleanup lives in the `eventId` fixture** | In `polls`: anything created through `pollsApi` or the UI was left behind |

Covered: 201 ×2 (create, vote), 200 ×2 (close, read results), 400 ×7, 401, 403, 404, 409 ×3. The successful vote validates `ResultsSchema` on the response and confirms it with `GET /api/polls/:id/results`; the UI vote test uses the same schema. With `BUGS=double-vote` exactly one fails: `Expected: 409, Received: 201`.

### `page.routeWebSocket` ([tests/realtime/poll-overlay-ws.spec.ts](tests/realtime/poll-overlay-ws.spec.ts))

- **No `connectToServer()`**: the test acts as the server. Useful for what the real backend won't produce on demand, such as a dropped connection.
- **Reconnection**: `sockets[0].close({ code: 1001 })` and `expect.poll(() => sockets.length).toBe(2)`. Count connections instead of sleeping through the retry second. Verified by removing reconnection from the app: `page should reconnect`, `Expected: 2, Received: 1`.
- `setOffline(true)` doesn't work for this: it cuts HTTP but doesn't close an open WebSocket.

### Real bug found and fixed: the initial fetch overwrote the poll

- **Symptom:** if a `poll_started` arrived while the initial `GET /api/polls/active` was in flight, and that GET had read "no poll", `renderEmpty()` erased the poll the WS had just shown. It happens when the admin starts a poll right as a viewer loads the page.
- **How it was proven:** `page.route` holds the initial fetch with a promise, the mocked WS announces the poll, the fetch is released (it reaches the real backend) and the test checks the poll is still there. It failed 5 out of 5 on the last assertion before the fix.
- **Barrier:** after releasing the fetch, a later `viewer_count` must render before the last assertion. Without it, `toBeVisible` could pass in the instant before the stale response erases the poll. **Assumption, worth naming:** the browser processes the fetch continuation before a WS message that arrives later. The HTML spec doesn't guarantee ordering across task sources; in Chromium it held 20/20.
- **Fix** ([app/public/js/watch.js](app/public/js/watch.js)): a counter of poll events; if it changed during the fetch, the response is stale and is discarded. 20 out of 20 green with `--repeat-each=20 --workers=4`.
- **Second gap (caught in code review):** if the user already voted, `loadActivePoll` makes a second fetch to `/results` that lacked the guard. A sibling test holds `/results` instead of `/active`: it failed 5 out of 5 without the guard; with it, 20 out of 20 with `--repeat-each=20 --workers=4`. **Trap along the way:** the first version waited for "Loading poll…", which also shows while `/active` is in flight. It failed 2 out of 20 because the event sometimes arrived before `/results` was requested, so the test didn't exercise the race it claimed to test. It now waits for the request with `page.waitForRequest` registered before `goto`.
- The phases of both tests are `test.step`s ("hold…", "server announces…", "release…"): the report and the trace say which phase broke.

---

## Phase 5: time and video

Specs in [tests/video/](tests/video/), tag `@video`. Each test was broken on purpose once (the "Before calling it done" check in the rules file), and the notes say how.

### `page.clock` on the countdown ([countdown.spec.ts](tests/video/countdown.spec.ts))

- The server picks `liveAt` (5 min after start-up), so the **`liveAt`** fixture reads it from `GET /api/config` instead of mocking it.
- `clock.install()` **and** `clock.pauseAt()` before `goto`: the page loads exactly 65 s before going live. With the clock running, the first tick depended on how long loading took (01:06 or 01:05).
- `clock.runFor(5_000)` fires the five ticks; 65 s of countdown run in under a second.

| Alternative | Why not |
|---|---|
| `waitForTimeout(65_000)` | 65 real seconds, and fragile |
| `page.route` on `/api/config` | Mocking your own backend for no reason |
| `LIVE_AT=...` at start-up | Silently ignored with `reuseExistingServer`, like `BUGS` |
| `clock.setFixedTime()` | Freezes `Date` but timers stay real: good for a fixed value (the screenshot), not for stepping through the countdown |

Mutant: `remainingMs <= 0` → `< 0`. Fails with `Received: "Live event starts in 00:00"`.

### Play and `currentTime` ([playback.spec.ts](tests/video/playback.spec.ts))

- Metadata first (`readyState >= 1`), so a loading failure isn't mistaken for a playback failure.
- **Click on the video**, like a user; tested in Chrome, Firefox and WebKit. Discarded: `evaluate(v => v.play())` (not a user action) and Space (a different path, for a keyboard test).
- `toHaveJSProperty('paused', …)` for an exact value (web-first, retries on its own); `expect.poll` for a comparison.
- **`currentTime > start + 1`, not `> 1`**: with "resume where you left off", a video starting at second 8 would pass without moving.

Mutant: the app pauses the video on the `play` event. Fails with `video should start playing`.

### Seek vs clock on "Shop this look" ([shop-this-look.spec.ts](tests/video/shop-this-look.spec.ts))

- **`page.clock` doesn't move the video**: it controls `Date` and JS timers, while playback uses the media engine's clock. Tested: after `clock.runFor(6_000)`, `currentTime` was still 0.
- `seekVideo()` sets `currentTime` and waits for `seeked`, with the listener registered **before** the seek: the same principle as `waitForResponse` before the click. The native scrubber lives in the browser's shadow DOM and no locator reaches it.
- The edges: 4.9 hidden, 5 visible. And a second test that seeks back.

| Mutant | Caught by |
|---|---|
| Threshold 5 → 4 | Both tests |
| Shows up but never hides again | Only "disappears when the viewer seeks back": with a single test, it passed |

### Shopping ads from the admin ([ads.spec.ts](tests/api/ads.spec.ts), [admin-ads.spec.ts](tests/ui/admin-ads.spec.ts), [shop-this-look.spec.ts](tests/video/shop-this-look.spec.ts))

The overlay used to be hard-coded ("Red jacket" at second 5). Now the admin creates ads per event and the page shows the latest ad the video has reached.

- **The pyramid in one feature.** 15 API tests (validation, 401/403/404), 3 UI tests on the admin (only the form wiring) and 4 on the watch page (behavior with the video). Business rules aren't repeated in the UI.
- **`javascript:` returns 400.** The link ends up in an `href` on every viewer's page: accepting it is XSS.
- **Act in the UI, verify through the API.** The form test reads the ad through the API and checks `price: 89` as a number. On screen, `$89.00` looks the same with `"89"`. Mutant: the form sends `.value` instead of `.valueAsNumber` → that test fails.
- **`gotoWithAds` waits for `data-ads="loaded"` on the overlay.** "No ads yet" and "ads not loaded" look the same (overlay hidden), so without that wait the 4.9 edge would pass for the wrong reason. The first version waited for `GET /api/ads` with `waitForResponse`, but that resolves when the response *arrives*, before the page parses the JSON and calls `renderShop()`: a race. When the UI gives no signal, add one (an attribute the app sets *after* rendering) instead of waiting on the network.
- **Test data no longer comes from the environment.** Each test creates its ads on a unique event and the `eventId` teardown deletes them.

Mutant: `findLast` → `find` (shows the first ad reached). Only "shows the latest ad the video has reached" fails.

### Screenshot with `mask` ([watch-visual.spec.ts](tests/video/watch-visual.spec.ts))

- **Control what you can, mask what you can't.** Countdown: `clock.setFixedTime` (always 01:05). Masks: title (unique eventId), "Signed in as" (environment credentials), 👁 counter (depends on when the WS connects). Every mask is an area the test stops checking.
- **The video is hidden with CSS (`stylePath`), not with `mask`.** A mask paints over everything inside the element's box, and the overlays are `position: absolute` **on top of** the video: the mask covered the poll. With `opacity: 0` the video keeps its space and the overlays stay in the image.
- A visible video was also flaky: the buffer bar came out full in one capture and empty in another.
- Captured on a **settled** page: banner, empty poll and metadata are asserted before the screenshot.
- **Local only for now**: there are macOS baselines (chromium, firefox, webkit) and CI runs on Ubuntu, where fonts and antialiasing differ. `test.skip` in CI with the reason. No issue by choice, since this is a demo project; in a real team a skipped test should link one.

Mutant: the poll moves to the left (`.poll { left: … }`). Fails with `2132 pixels are different`.

---

## Lessons learned (and how they were solved)

### 1. The smoke test fails on "the video doesn't appear" after restarting the app

- **Symptom:** in UI mode, the video step fails with `element(s) not found`.
- **Diagnosis:** `error-context.md` showed the **sign-in** page (`heading "Sign in"`), not the watch page.
- **Cause:** sessions live in memory. When the app restarts, the cookie saved in `.auth/viewer.json` no longer exists. In UI mode, the `setup` project **doesn't re-run on its own** unless it is ticked, so the test uses the expired `storageState` and ends up redirected to `/login`.
- **Fix:** after restarting the app, tick `setup` in UI mode's Projects filter and run it, or run `npm run test:smoke` in the terminal, which always runs setup. The same applies to the VS Code extension. The test now also fails with a message that says exactly this.

### 2. The trace viewer marks a step with ⊗1 but the test passed

- **What it was:** ⊗ N **is not a failed step**. It counts the **browser console errors** that happened during that action (⚠ N are warnings). A failed step shows ✗ and leaves the test as Failed.
- **Cause:** Chrome requests `/favicon.ico` on every page. The app didn't have one, so the 404 showed up as a console error.
- **Fix:** added [app/public/favicon.svg](app/public/favicon.svg) with `<link rel="icon">` on the pages. The trace now has 0 console messages.
- **How to see it:** in the trace, select the action and open the **Console** (message and URL) and **Network** (status) tabs.
- **Pending idea:** an `auto` fixture that fails the test on unexpected console errors.

### 3. A `toHaveScreenshot` option silently ignored

- **Symptom:** the CSS to hide the video had no effect. Not even a diagnostic `background: red` showed up.
- **Cause:** `toHaveScreenshot` accepts `stylePath` (a file); inline `style` belongs to `page.screenshot`. Playwright **doesn't type-check when running**, so the unknown option was ignored. `tsc` did flag it (`'style' does not exist in type 'PageAssertionsToHaveScreenshotOptions'`), but it hadn't been run after the edit.
- **Fix:** [tests/video/screenshot.css](tests/video/screenshot.css) through `stylePath`. And the habit: type-check after every change, not only in CI.

---

## Coverage and roadmap

| Topic | Covered | Pending |
|---|---|---|
| Locators | `getByRole`, `getByLabel`, `getByTestId`, justified `locator('video')` | Strict mode (`duplicate-vote-button`), `.filter` on admin rows, `.or()`/`.and()`, `exact`, codegen |
| Waits and assertions | `expect.poll` on `readyState`, `currentTime` and WS connections, `toHaveJSProperty`, custom messages, `toHaveText([...])`, `slow-votes` | `toPass`, `expect.soft`, `toMatchAriaSnapshot` |
| Structure | POM + fixtures, `test.step`, `@smoke`, teardown in the `eventId` fixture, parameterized tests (API 400s) | `auto` console-error fixture |
| Auth and data | Setup project, viewer via UI / admin via API, `.env`, `test.use({ storageState })` per role and empty (401), unique data with cleanup | Signed-out UI test (redirect to `/login?next=`) |
| Network and API | ✅ `page.route` (500, `times`), `waitForResponse` with its own timeout, API tests (zod, 400–409, parameterized), `routeWebSocket` (push, reconnection, race), shopping ads API (`javascript:` → 400, UI → API verification) | Push ads over WS (`ad_created`): today they show after a reload |
| Time and video | ✅ `page.clock` (`install` + `pauseAt` + `runFor`, `setFixedTime`), play + relative `currentTime`, seek vs clock (4.9/5 edges) with ads created through the API, ad sequence, `toHaveScreenshot` with `mask` + `stylePath` | Linux baselines for CI (the visual test runs locally only today) |
| Debugging | Expired session, console badge, `slow-votes` hidden by `waitForResponse`, fetch vs WS race (real bug fixed), screenshot option ignored without `tsc` | "Bug, test or environment?" exercises for each injectable bug |
| Paywall | Paywall per event, fake checkout, `paywall-leak` bug. "Set paywall" panel in the admin. `paywalls` fixture (adds a paywall to the test's event; the `eventId` fixture removes it with its purchases, also when it was saved through the UI). Admin saves a name and a price and they survive a reload. Viewer without a purchase: paywall on the page and 402 on the video file. Signed-out visitor: paywall with product, price and "Buy access", no player, 401 on the video file. Purchase with the 4242 card: the video replaces the paywall, its file loads, and it still does after a reload. Declined card: error in the checkout, still locked, still 402 | Purchase survives signing out and in; checkout validation errors |
| Config and CI | `baseURL`, projects, retries/`forbidOnly`, `webServer`, GitHub Actions with the `github` reporter | `junit`, `video: 'retain-on-failure'`, sharding with `merge-reports`, ESLint in CI |

**Common traps this app exposes:**
1. The glob `**/api/polls*` **doesn't match** `/api/polls/active`, because `*` doesn't cross `/`. The mock doesn't intercept and the test passes against the real backend.
2. A vote is `POST /api/polls/:id/votes`, not `/api/votes`. Guessing the endpoint makes `waitForResponse` wait forever.
3. The API's empty state is `{ poll: null }`, not `{ polls: [] }`. Mocking the wrong shape makes the test pass for the wrong reason.
