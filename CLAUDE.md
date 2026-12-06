# Intervideo Playwright

A Playwright + TypeScript framework for testing video and interactive live tools.

- **`app/`**: a small interactive-video app (video player, live countdown, polls over WebSocket, shopping ads synced to playback, paywall with a fake checkout, admin panel). It is the system under test.
- **`tests/`**: the Playwright framework that tests it.

Every non-obvious choice is documented in `README.md` with the alternative that was discarded and why. Keep that up to date in the same change.

## Framework conventions

@.claude/rules/playwright.md

General Playwright best practices live in `.claude/rules/playwright.md` (imported above, so tools that read only this file see them too). Do not repeat them here. This file adds what is specific to this repo and wins on conflict.

Specific to this repo:

- Tags: `@smoke`, `@api`, `@realtime`, `@video`.
- `test.step` for steps with business meaning (voting, starting a poll).
- Two roles with their own `storageState`: `viewer` (default for the projects) and `admin`.
- Firefox and WebKit are opt-in with `ALL_BROWSERS=1`.
- Code, test names, comments, commits and docs are in English.
- When a topic is finished, update the "Coverage and roadmap" table in `README.md` in the same change.

## CI

- GitHub Actions in `.github/workflows/playwright.yml`: type check, then the full suite on pull requests and pushes to `main` and `develop`.
- Credentials come from repo secrets (`VIEWER_EMAIL`, `VIEWER_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
- Only the HTML report is uploaded (artifact `playwright-report`, 7 days); it already includes traces of failing tests. `test-results/` is not published because the repo is public.

## Commands

- `npm run app`: starts the app on http://localhost:3000 and opens it in the browser
- `npm run app:serve`: starts the app without opening a browser (what `webServer` runs)
- `npx playwright test`: runs everything (the config starts the app through `webServer`)
- `npx playwright test --ui`: UI mode
- `npx playwright test --grep @smoke`
- `npx playwright show-report`
- `npm run typecheck`: type check with tsc (the same command CI runs)

## Injectable bugs

The app reads a `BUGS` environment variable (comma-separated) to turn on deliberate failures, for debugging practice. Without `BUGS` the app behaves and every test must pass. See `app/README.md` for the list.
