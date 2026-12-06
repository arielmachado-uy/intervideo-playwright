# Intervideo (system under test)

Tiny interactive-video app: Express + `ws`, vanilla HTML/JS, in-memory data.

```bash
cp .env.example .env   # once
npm run app            # http://localhost:3000, opens it in the default browser
npm run app:serve      # server only, no browser (used by Playwright's webServer)
npm run app:bugs       # same app with some injected bugs
npm run make:video     # regenerates media/sample.webm (needs Playwright's Chromium)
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
| `/watch/:eventId` | public | For a signed-in user: video, live countdown, poll overlay, "Shop this look" overlay, viewer count. `/watch/demo` is the default event, and it is behind a paywall (see [Paywall](#paywall)). |
| `/admin` | admin | Create poll, list polls with Start / Close / Delete; create shopping ad, list ads with Delete; set the paywall of an event (product name + price), list paywalls with Delete |

Without a session, `/admin` redirects to `/login?next=...`. `/watch/:eventId` is served to anyone: a visitor sees the paywall of the event, or is sent to `/login?next=...` by the page when the event is free. A viewer on `/admin` gets a 403 page.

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
| GET | `/api/config` | – | `{ liveAt, bugs }` |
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
| GET | `/api/events/:eventId/access` | – | Without a session `hasAccess` is false and `purchase` is null. `{ eventId, paywall: { eventId, name, price, currency } \| null, purchase \| null, hasAccess }` |
| GET | `/api/paywalls` | admin | `{ paywalls }` of every event |
| PUT | `/api/events/:eventId/paywall` | admin | `{ name, price }` → 200 `{ paywall }`. Puts the event behind a paywall, or replaces its product name and price. 400 if the name is empty or the price is not a positive number |
| DELETE | `/api/events/:eventId/paywall` | admin | 204. Removes the paywall and every purchase of the event. 404 if the event has none |
| POST | `/api/events/:eventId/purchases` | user | Checkout form → 201 `{ purchase: { id, eventId, amount, currency, cardLast4, createdAt } }`. 400 validation, 402 declined card, 409 already purchased or free event |
| GET | `/media/:eventId/video.webm` | user | The video file. 401 without a session, 402 if the event has a paywall and the user has not bought it |
| POST | `/api/test/reset` | – | 204. Clears all polls, ads and purchases, and restores the default paywall. Only when `NODE_ENV !== 'production'` |

Status codes: 400 validation (`Question is required`, `At least 2 options are required`,
`Options must be unique`, `Option "x" does not exist in this poll`, `Product is required`,
`Price must be a positive number`, `Link must be an http(s) URL`, `Show at must be 0 or more seconds`),
401 not logged in, 402 payment required (video not bought, or card declined), 403 not admin,
404 unknown poll or ad, 409 state conflict.

## Paywall

An event is free unless it has a paywall: a product name and a one-time price. `demo` has one from
the start ("Full event access", $9.99); any other event gets one from the "Set paywall" form in
`/admin`, or with `PUT /api/events/:eventId/paywall` (admin). Tests should put the paywall on a unique
event, so two tests running in parallel never share a purchase.

| Who | `/watch/:eventId` on an event with a paywall | `/media/:eventId/video.webm` |
|---|---|---|
| Not signed in | "This event is locked" with the product name and the price. "Buy access" goes to `/login?next=...`: buying needs an account | 401 |
| Signed in, no purchase | "This event is locked" with the product name, the price and "Buy access". No video, poll or ads | 402 |
| Signed in, with a purchase | The video and its overlays | 200 |
| Admin | The video and its overlays (staff never pay) | 200 |

A purchase belongs to the user, not to the session: it is still there after a reload, and after
signing out and in again. It lasts until the server restarts, `POST /api/test/reset`, or the
paywall is deleted.

The player carries `data-access`: `checking` until the page knows, then `locked` or `granted`.
The page only decides what to draw. What protects the video is the server, which checks the
purchase on the file itself.

### Fake checkout

"Buy access" opens a form (`aria-label="Checkout"`) with "Name on card", "Card number",
"Expiry date" (MM/YY), "CVC", "Address", "City", "Postal code" and "Country" (a `<select>`).
"Pay $9.99" sends it to `POST /api/events/:eventId/purchases` as
`{ cardholderName, cardNumber, expiry, cvc, address, city, postalCode, country }`.
Nothing is charged, and only the last 4 digits of the card are kept.

| Card number | Result |
|---|---|
| `4242 4242 4242 4242` (or any number that passes the Luhn check) | 201, the event unlocks and "Payment successful. Enjoy the event!" shows |
| `4000 0000 0000 0002` | 402 `Your card was declined` |
| Anything else | 400 `Card number is invalid` |

The server validates in this order and reports the first problem (400), shown in the form with
`role="alert"`: `Cardholder name is required`, `Card number is invalid`, `Expiry date must be MM/YY`,
`Card has expired`, `CVC must be 3 or 4 digits`, `Address is required`, `City is required`,
`Postal code is required`, `Country is required`. The expiry date is checked against the server's
clock, so `page.clock` does not affect it.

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
| `video-404` | `/media/:eventId/video.webm` returns 404 |
| `paywall-leak` | The video file is served without checking the purchase: the page still shows the paywall, but the URL answers 200 |

`npm run app:bugs` enables `duplicate-vote-button,slow-votes,stale-results,cookie-banner`.
Example: `BUGS=double-vote,video-404 npm run app`.

## Live countdown

`LIVE_AT` (ISO date) sets when the event goes live; default is server start + 5 minutes.
The page reads it from `GET /api/config` and counts down with `Date.now()` + `setInterval`.
