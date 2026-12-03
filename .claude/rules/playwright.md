# Test automation best practices (Playwright + TypeScript)

Portable baseline for any Playwright framework. Project-specific choices (tags, commands, environments, domain rules) belong in the repo's `CLAUDE.md`, which wins over this file when the two disagree.

Each rule carries its reason. When a case is not covered, apply the reason, not the letter.

## 1. Test strategy

- **Test at the lowest level that can catch the bug.** Business rules and validation go in API tests; UI tests cover what only a browser can prove (rendering, interaction, integration of the pieces). UI tests are the slowest and the most fragile, so each one must earn its place.
- **E2E covers critical user journeys, not every permutation.** Permutations of input belong in API or unit tests, where a hundred cases run in seconds.
- **One behavior per test.** A test that fails should name the broken behavior from its title alone.
- **Name tests after behavior, not implementation:** `'shows empty state when there are no polls'`, not `'test poll list'`. The report is read by people who have not seen the code.
- **No logic in tests.** No `if`, `try/catch` or loops around assertions: a branch in a test means the test does not know the state it is in, which is a test data problem.
- **Arrange through the API, act through the UI, assert on what the user sees.** Setting state up through the UI is slow and makes unrelated tests fail when the setup screen breaks.
- **Never test third-party systems you do not own.** Mock them at the network boundary (`page.route`); their uptime is not your product's quality.

## 2. Locators

- **Priority order:** `getByRole` → `getByLabel` → `getByPlaceholder` → `getByText` → `getByTestId` → CSS as a last resort. No XPath. Role and label locators reflect what users and assistive technology perceive, so they survive refactors and double as an accessibility check.
- **Always give `getByRole` an accessible name:** `getByRole('button', { name: 'Vote' })`. A bare role matches too much.
- **Narrow by scoping and filtering, not by position.** Use chaining and `.filter({ hasText })` / `.filter({ has })` to reach an element inside a specific row or card. `.first()`, `.last()` and `.nth()` are acceptable only when order is the behavior under test.
- **Respect strict mode.** If a locator matches two elements, fix the locator; do not silence the error with `.first()`. A strictness violation is often a real bug (a duplicated control).
- **If no user-facing locator exists, ask for a `data-testid` or an accessible name** rather than writing a long CSS chain. An element with no accessible name is a product defect worth reporting.
- **Never use `page.$`, `page.$$` or `ElementHandle`.** Handles point at one DOM node at one moment and go stale; locators re-resolve on every action.

## 3. Waiting and assertions

- **No `waitForTimeout`, ever.** A fixed sleep is either too long (slow suite) or too short (flaky test), and it hides which condition the test actually needs.
- **No `waitForSelector`, `waitForNavigation` or `waitForLoadState('networkidle')`.** Actions auto-wait for actionability and web-first assertions retry; `networkidle` breaks on any app with polling, analytics or WebSockets.
- **Use web-first assertions:** `await expect(locator).toBeVisible()`. Never `expect(await locator.isVisible()).toBe(true)`: that reads the value once and does not retry.
- **For values that are not locators, use `expect.poll`** (one value that converges) or **`expect(async () => { ... }).toPass()`** (a block of steps that must succeed together).
- **Assert the outcome before moving on.** After an action that changes state, assert the visible result; that assertion is the wait for the next step.
- **Never use `{ force: true }` or click through `page.evaluate`** to get past an actionability failure. If Playwright cannot click it, a user probably cannot either; find out what is covering or disabling the element.
- **Use `expect.soft` only for independent checks on one screen** (several fields of a summary). Do not use it where later steps depend on the earlier check.
- **Do not raise timeouts globally to fix one slow test.** Set a longer timeout on the specific assertion and leave a comment with the reason.
- **Control time instead of waiting for it.** Use `page.clock` for countdowns, expirations and debounces.

## 4. Network

- **Register `waitForResponse` / `waitForRequest` before the action that triggers it,** then await it after. Registering afterwards races with a fast response.
  ```ts
  const responsePromise = page.waitForResponse(
    (r) => r.url().includes('/api/votes') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Vote' }).click();
  const response = await responsePromise;
  ```
- **Match on method and path, not on a bare URL substring,** so a GET to the same resource does not satisfy a wait meant for the POST.
- **Mock with `page.route` only for:** third-party services, error and edge states that are hard to produce for real (500s, timeouts, empty or huge payloads), and deterministic data for visual checks. A suite that mocks its own backend everywhere proves nothing about integration.
- **Register routes before navigating,** otherwise the first requests escape the mock.
- **Prefer waiting on the UI outcome over waiting on the network.** Wait on a response only when the test needs the response itself, or when the UI gives no signal.

## 5. Page objects and fixtures

- **Page objects expose locators and actions; assertions live in the test.** The test is the specification: a reader must see what is being verified without opening another file.
- **Locators are `readonly` properties built in the constructor;** actions are methods named after user intent (`submitVote`, not `clickButton3`).
- **Composition over inheritance.** Shared widgets (header, modal, table) are component objects used by pages. A deep `BasePage` hierarchy becomes a dumping ground.
- **Do not build abstractions ahead of need.** Add a page object when a second test needs the same screen, not before.
- **Inject page objects through fixtures (`test.extend`),** never `new XPage(page)` inside tests. Fixtures are lazy, composable, typed, and own their teardown.
- **Put teardown after `await use(...)` in the same fixture that did the setup.** It runs even when the test fails, which `afterEach` bookkeeping does not guarantee as cleanly.
- **Use worker-scoped fixtures for expensive shared resources** (a DB pool, an account per worker) and test-scoped fixtures for anything a test mutates.
- **Prefer fixtures over `beforeEach` / `afterEach`.** Hooks apply to every test in the file whether it needs them or not; fixtures run only when requested.
- **Split fixtures by domain and combine with `mergeTests`** once a single fixtures file gets long.

## 6. Authentication and test data

- **Log in once in a setup project and reuse `storageState`.** Logging in through the UI in every test multiplies runtime and couples every test to the login page.
- **Log in through the API in the setup when the app allows it;** keep one dedicated UI test for the login flow itself.
- **One `storageState` file per role** (`viewer`, `admin`). Tests that need a clean session opt out with `test.use({ storageState: { cookies: [], origins: [] } })`.
- **Tests that mutate account-level state need one account per worker** (derive it from `testInfo.parallelIndex`), otherwise parallel tests corrupt each other.
- **Every test creates the data it needs, through the API, and deletes it in the fixture teardown.** Never depend on data left by another test or assumed to exist in the environment.
- **Make test data unique per test** (a UUID or a suffix from `testInfo`), so parallel runs and retries never collide and leftovers from a crashed run do no harm.
- **Tests must pass in any order, alone, and in parallel.** `fullyParallel: true` is the default. `test.describe.serial` is a smell: it hides a dependency between tests.
- **Credentials come from environment variables,** with `.env` gitignored, `.env.example` committed, and `.auth/` gitignored. Validate required variables at startup and fail with a clear message.

## 7. API testing

- **Use Playwright's `request` fixture / `APIRequestContext`,** so API and UI tests share config, auth, reporting and traces.
- **Assert status, then contract, then values.** Check the exact status code (`201`, not just "ok"), validate the response shape with a schema (zod), then assert the specific fields the test is about.
- **Do not deep-equal whole response bodies.** Generated ids and timestamps make that brittle; assert the fields that matter.
- **Cover the negative paths:** missing auth (401), wrong role (403), invalid payload (400/422), missing resource (404), conflict or duplicate (409). This is where most real API defects are found.
- **Verify side effects with a follow-up read** (`POST` then `GET`), not only the response to the write.
- **Wrap endpoints in a thin typed API client** used by both tests and data fixtures, so a route change is fixed in one place.
- **Combine layers on purpose:** create by API, verify in UI; act in UI, verify by API. This is faster and pinpoints which layer is broken.

## 8. Databases

- **Prefer the API for setup and verification.** Going straight to the DB bypasses business rules and couples tests to the schema. Use the DB only when there is no API for it or when persistence itself is under test (audit rows, soft deletes, async jobs).
- **Parameterized queries only.** No string concatenation, even in test code.
- **One connection pool per worker, opened and closed in a worker-scoped fixture.** Leaked connections hang the run and exhaust the server.
- **Touch only the rows the test created.** Never truncate or reseed shared tables during a parallel run.
- **Use `expect.poll` for eventually consistent writes** (queues, replicas, async workers) instead of sleeping.
- **Use a least-privilege DB user for tests, and never point the suite at production data.** Guard against it in code: fail fast if the target host is not in an allowlist.
- **Schema and baseline data come from the application's migrations and seeds,** not from ad hoc SQL in the test repo.

## 9. Configuration

- `baseURL` in the config; tests use relative paths only. The same suite must run against local, CI and staging by changing one variable.
- `forbidOnly: !!process.env.CI`, so a stray `test.only` fails the pipeline instead of silently skipping the suite.
- `retries`: 0 locally (see the flake immediately), 1 to 2 in CI (survive infrastructure noise, and capture a trace on retry).
- `trace: 'on-first-retry'`, `screenshot: 'only-on-failure'`, `video: 'retain-on-failure'` at most. Recording everything slows the suite and bloats artifacts.
- `webServer` starts the app, with `reuseExistingServer: !process.env.CI`.
- **Projects** model browsers, the auth setup (`dependencies`), and separate API tests that need no browser.
- **Tags** (`{ tag: '@smoke' }`) segment suites for different pipeline stages. The project defines its own tag list.
- **`test.skip` and `test.fixme` always carry a reason and an issue link.** A skipped test with no owner is a deleted test nobody admitted to deleting.
- **TypeScript in `strict` mode, no `any`.** Playwright does not type-check when it runs tests, so run `tsc --noEmit` in CI.
- **ESLint with `@typescript-eslint/no-floating-promises` and `eslint-plugin-playwright`.** A missing `await` is the most common cause of tests that pass without checking anything.

## 10. Flakiness and debugging

- **A flaky test is a defect: in the test, the app, or the environment. Find out which.** Retries are a detection tool, not a fix. A test that passes on retry is reported as flaky and gets investigated.
- **Open the trace first.** It has the DOM snapshot, network, console and action log for the failing moment. Reproduce locally only after reading it.
- **Read the error before changing code.** A strictness violation, a timeout waiting for a locator, and a failed assertion each point at a different cause.
- **Prove a fix with `--repeat-each=20`** (and several workers) before calling it fixed. One green run proves nothing about a flaky test.
- **Quarantine, do not delete and do not ignore.** Tag a known-flaky test, keep it out of the blocking pipeline, link an issue, and fix it within an agreed time.
- **Never commit `test.only`, `page.pause()` or debug `console.log`.**
- **Usual root causes, in order of frequency:** shared or leftover data, a missing await, asserting before the app finished reacting, animation or re-render detaching the element, dependence on real time, and environment slowness.

## 11. CI/CD (GitHub Actions)

- **Install reproducibly:** `npm ci`, then `npx playwright install --with-deps <browsers the suite uses>`. Installing all browsers when one is used wastes minutes on every run.
- **Or run in the official Playwright container image, pinned to the exact `@playwright/test` version.** A version mismatch between package and browsers fails at launch.
- **Pipeline stages by feedback speed:** lint and type-check first, then `@smoke` on every pull request, full regression on merge to main or nightly. Developers will not wait 30 minutes for a PR check.
- **Scale with sharding** (`--shard=${{ matrix.shard }}/${{ strategy.job-total }}`), `fail-fast: false`, the `blob` reporter per shard, and a final job that runs `playwright merge-reports` into one HTML report.
- **Upload the report and traces with `if: ${{ !cancelled() }}`.** The default `if: success()` drops the artifacts exactly when the tests failed and they are needed.
- **Set `timeout-minutes` on every job** so a hung browser does not burn hours of runner time.
- **Use `concurrency` with `cancel-in-progress: true`** per branch, so a new push cancels the outdated run.
- **Secrets come from GitHub Secrets as environment variables.** Never echo them, never commit them, and remember that secrets are not available to workflows triggered from forks.
- **Treat traces, videos and HAR files as sensitive.** They contain cookies, tokens and request bodies. Keep retention short and do not publish them from public repos.
- **Declare minimal `permissions:` in the workflow** and pin third-party actions to a version.
- **Use the `github` reporter in CI** for inline annotations on the pull request, alongside `html` or `blob`.
- **Start conservative on workers (`workers: 1` on small runners) and scale with shards,** not by oversubscribing a 2-core machine.
- **Wait for the environment to be healthy before testing** (`webServer.url` or a health endpoint), so a slow deploy does not show up as fifty failed tests.

## 12. Beyond functional checks

- **Real-time (WebSocket, SSE):** assert on the UI outcome with web-first assertions. Use two browser contexts in one test for multi-user scenarios, and `page.routeWebSocket` to simulate server messages or disconnections.
- **Media (video, audio, canvas):** assert on element state through `expect.poll` (`currentTime`, `paused`, `readyState`, `ended`), never on pixels or fixed playback waits.
- **Accessibility:** run `@axe-core/playwright` on key pages and use `toMatchAriaSnapshot` for structure. Automated checks find only part of the problems, so they complement manual review.
- **Visual regression:** `toHaveScreenshot` only for stable, high-value screens, with dynamic regions masked, animations disabled, and baselines generated in the same OS or container that CI uses.

## 13. Working with AI-generated test code

- Generated code follows every rule in this file; review it as a pull request from a colleague.
- Run the test and see it pass before accepting it, then break the app or the assertion once to confirm it can fail. A test that cannot fail verifies nothing.
- When a generated test fails, read the error and the trace before regenerating. Regenerating until green hides the cause.
