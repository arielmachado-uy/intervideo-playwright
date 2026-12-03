import type { WebSocketRoute } from '@playwright/test';
import { test, expect } from '../fixtures';
import type { Poll } from '../support/pollsApi';

// The page connects to ws://<host>/ws?eventId=<id>. `*` does not cross `/`, and nothing after /ws has one.
const WS_URL = '**/ws*';

// Belongs to the test's own event, as the real server would send it.
const pollFor = (eventId: string): Poll => ({
  id: 'mock-1',
  eventId,
  question: 'Which look wins?',
  options: ['Red', 'Blue'],
  status: 'active',
  createdAt: new Date().toISOString(),
});

test.describe('Poll overlay: realtime', { tag: '@realtime' }, () => {
  // No connectToServer(): the real backend never sees these sockets, the test plays the server.
  test('shows a poll as soon as the server announces it', async ({ page, watchPage, eventId }) => {
    const sockets: WebSocketRoute[] = [];
    // Register before navigating, like page.route: the page connects on load.
    await page.routeWebSocket(WS_URL, (ws) => {
      sockets.push(ws);
    });

    await watchPage.goto(eventId);
    // Wait for the initial fetch to settle, or it would overwrite the pushed poll with "empty".
    await expect(watchPage.pollOverlay.getByText('No active polls')).toBeVisible();
    await expect.poll(() => sockets.length, { message: 'page should open a WebSocket' }).toBe(1);

    sockets[0].send(JSON.stringify({ type: 'poll_started', payload: { poll: pollFor(eventId) } }));

    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
    await expect(watchPage.pollOption('Red')).toBeEnabled();
  });

  test('reconnects after the server drops the connection and keeps receiving events', async ({ page, watchPage, eventId }) => {
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(WS_URL, (ws) => {
      sockets.push(ws);
    });
    await watchPage.goto(eventId);
    await expect(watchPage.pollOverlay.getByText('No active polls')).toBeVisible();
    await expect.poll(() => sockets.length, { message: 'page should open a WebSocket' }).toBe(1);

    // 1006-style drop is not allowed from JS; 1001 "going away" is what a server restart sends.
    await sockets[0].close({ code: 1001, reason: 'Server restarting' });

    // The client retries after 1 s: well within the default assertion timeout.
    await expect.poll(() => sockets.length, { message: 'page should reconnect' }).toBe(2);
    sockets[1].send(JSON.stringify({ type: 'poll_started', payload: { poll: pollFor(eventId) } }));

    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
  });

  test('keeps a poll announced while the initial load is still in flight', async ({ page, watchPage, eventId }) => {
    // Race: the page subscribes to the WebSocket, then fetches the active poll. If the admin starts a
    // poll between the fetch being answered ("no poll") and the response arriving, the stale
    // response must not wipe out the poll the WebSocket already announced.
    let releaseInitialLoad!: () => void;
    const initialLoadHeld = new Promise<void>((resolve) => (releaseInitialLoad = resolve));
    await page.route('**/api/polls/active*', async (route) => {
      await initialLoadHeld;
      await route.continue(); // the real backend answers { poll: null }: it has no poll for this event
    });
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(WS_URL, (ws) => {
      sockets.push(ws);
    });

    await test.step('hold the initial load in flight', async () => {
      await watchPage.goto(eventId);
      await expect(watchPage.pollOverlay.getByText('Loading poll…')).toBeVisible();
      await expect.poll(() => sockets.length, { message: 'page should open a WebSocket' }).toBe(1);
    });

    await test.step('server announces a poll', async () => {
      sockets[0].send(JSON.stringify({ type: 'poll_started', payload: { poll: pollFor(eventId) } }));
      await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
    });

    await test.step('release the stale initial load', async () => {
      const initialLoad = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/polls/active' && r.request().method() === 'GET',
        { timeout: 5_000 }, // default is the test timeout (30 s): fail at this step, not 30 s later
      );
      releaseInitialLoad();
      await (await initialLoad).finished();
      // Barrier: a later WebSocket message is handled after the stale response has been processed,
      // so once it renders, the overlay below shows the final state, not a passing moment.
      // Assumption: the browser runs the fetch continuation before a WS message that arrives later.
      // Task order across sources is not guaranteed by the HTML spec; it held 20/20 in Chromium.
      sockets[0].send(JSON.stringify({ type: 'viewer_count', payload: { count: 7 } }));
      await expect(watchPage.viewerCount).toHaveText('7');
    });

    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
  });

  test('keeps a new poll announced while the results of a voted poll are still loading', async ({ page, watchPage, polls, pollsApi, eventId }) => {
    // Same race, second request: a returning voter gets /active, then /results. A poll announced
    // while /results is in flight must not be replaced by the old poll's results.
    const voted = await polls.create({ question: 'Best look tonight?', options: ['Red', 'Blue'], start: true });
    await expect(await pollsApi.vote(voted.id, 'Red'), 'arrange: vote as the page user').toBeOK();
    let releaseResults!: () => void;
    const resultsHeld = new Promise<void>((resolve) => (releaseResults = resolve));
    await page.route(`**/api/polls/${voted.id}/results`, async (route) => {
      await resultsHeld;
      await route.continue();
    });
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(WS_URL, (ws) => {
      sockets.push(ws);
    });

    await test.step('hold the results load in flight', async () => {
      // "Loading poll…" shows while /active is still pending too: wait for /results itself, or the
      // event could land before it is requested and the test would not exercise this race at all.
      const resultsRequested = page.waitForRequest(
        (r) => new URL(r.url()).pathname === `/api/polls/${voted.id}/results` && r.method() === 'GET',
        { timeout: 5_000 },
      );
      await watchPage.goto(eventId);
      await resultsRequested;
      await expect.poll(() => sockets.length, { message: 'page should open a WebSocket' }).toBe(1);
    });

    await test.step('server announces a new poll', async () => {
      sockets[0].send(JSON.stringify({ type: 'poll_started', payload: { poll: pollFor(eventId) } }));
      await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
    });

    await test.step('release the stale results load', async () => {
      const resultsLoad = page.waitForResponse(
        (r) => new URL(r.url()).pathname === `/api/polls/${voted.id}/results` && r.request().method() === 'GET',
        { timeout: 5_000 },
      );
      releaseResults();
      await (await resultsLoad).finished();
      // Barrier, as in the test above.
      sockets[0].send(JSON.stringify({ type: 'viewer_count', payload: { count: 7 } }));
      await expect(watchPage.viewerCount).toHaveText('7');
    });

    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Which look wins?' })).toBeVisible();
  });
});
