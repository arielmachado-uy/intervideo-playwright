# Intervideo (system under test)

Tiny interactive-video app: Express + `ws`, vanilla HTML/JS, in-memory data.

```bash
cp .env.example .env   # once
npm run app            # http://localhost:3000, opens it in the default browser
npm run app:serve      # server only, no browser (used by Playwright's webServer)
npm run app:bugs       # same app with some injected bugs
npm run make:video     # regenerates public/assets/sample.webm (needs Playwright's Chromium)
```

## Users

Defined in `.env` (see `.env.example`):

| Email (env var) | Password (env var) | Role |
|---|---|---|
| `VIEWER_EMAIL` (default `viewer@intervideo.test`) | `VIEWER_PASSWORD` | viewer |
| `ADMIN_EMAIL` (default `admin@intervideo.test`) | `ADMIN_PASSWORD` | admin |

## Pages

| Path | Who | What |
|---|---|---|
| `/login` | anyone | Email + password, "Sign in", error with `role="alert"` |
| `/watch/:eventId` | logged in | Video, live countdown, poll overlay, "Shop this look" overlay, viewer count. `/watch/demo` is the default event. |
| `/admin` | admin | Create poll, list polls with Start / Close / Delete; create shopping ad, list ads with Delete |

Unauthenticated page requests redirect to `/login?next=...`. A viewer on `/admin` gets a 403 page.

## Events (rooms)

Every poll belongs to an `eventId` (default `demo`). Only one poll can be active per event.
Tests can use a unique event (e.g. `/watch/test-<uuid>`) so they don't interfere when running in parallel.

## REST API

JSON in/out, session cookie `sid` (httpOnly). Errors are `{ "error": "message" }`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/login` | – | `{ email, password }` → 200 `{ user }` + cookie, 401 if invalid |
| POST | `/api/logout` | – | 204 |
| GET | `/api/me` | user | `{ user }` |
| GET | `/api/config` | user | `{ liveAt, bugs }` |
| GET | `/api/polls?eventId=` | user | `{ polls }` (filter optional) |
| GET | `/api/polls/active?eventId=demo` | user | `{ poll \| null, myVote \| null }` |
| POST | `/api/polls` | admin | `{ question, options[], eventId? }` → 201 `{ poll }` (status `draft`) |
| POST | `/api/polls/:id/start` | admin | draft → active. 409 if not draft or another poll is active in the event |
| POST | `/api/polls/:id/close` | admin | active → closed. 409 if not active |
| DELETE | `/api/polls/:id` | admin | 204 |
| POST | `/api/polls/:id/votes` | user | `{ option }` → 201 results. One vote per user (409). 409 if poll not active |
| GET | `/api/polls/:id/results` | user | `{ pollId, question, status, totalVotes, results: [{ option, votes }] }` |
| GET | `/api/ads?eventId=` | user | `{ ads }` (filter optional) |
| POST | `/api/ads` | admin | `{ product, price, url, showAt, eventId? }` → 201 `{ ad }`. `showAt` = video second the ad appears |
| DELETE | `/api/ads/:id` | admin | 204 |
| POST | `/api/test/reset` | – | 204. Clears all polls and ads. Only when `NODE_ENV !== 'production'` |

Status codes: 400 validation (`Question is required`, `At least 2 options are required`,
`Options must be unique`, `Option "x" does not exist in this poll`, `Product is required`,
`Price must be a positive number`, `Link must be an http(s) URL`, `Show at must be 0 or more seconds`),
401 not logged in, 403 not admin, 404 unknown poll or ad, 409 state conflict.

## WebSocket `/ws?eventId=demo`

Requires the session cookie. Messages `{ type, payload }`:

| type | payload | When |
|---|---|---|
| `poll_started` | `{ poll }` | A poll of the event starts |
| `poll_closed` | `{ pollId }` | A poll is closed or an active poll is deleted |
| `results_updated` | `{ pollId, question, status, totalVotes, results }` | After each vote |
| `viewer_count` | `{ count }` | A socket connects to / disconnects from the event |

The poll overlay never polls the API; after the initial `GET /api/polls/active` it only reacts to these events.

## Injectable bugs

`BUGS` is a comma-separated list. Without `BUGS` the app is correct and every test must pass.

| Bug | Effect |
|---|---|
| `duplicate-vote-button` | Each poll option button is rendered twice |
| `slow-votes` | `POST /api/polls/:id/votes` responds after 8 s |
| `double-vote` | The backend accepts repeated votes from the same user |
| `stale-results` | The WebSocket never emits `results_updated` |
| `cookie-banner` | A cookie banner covers the poll overlay until "Accept cookies" is clicked |
| `video-404` | `/assets/sample.webm` returns 404 |

`npm run app:bugs` enables `duplicate-vote-button,slow-votes,stale-results,cookie-banner`.
Example: `BUGS=double-vote,video-404 npm run app`.

## Live countdown

`LIVE_AT` (ISO date) sets when the event goes live; default is server start + 5 minutes.
The page reads it from `GET /api/config` and counts down with `Date.now()` + `setInterval`.
