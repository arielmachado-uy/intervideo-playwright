import { test, expect } from '../fixtures';
import { ResultsSchema } from '../support/pollsApi';

// Error states are hard to produce for real, so these tests mock the network boundary with page.route.
// `*` in a glob does not cross `/`: '**/api/polls/active*' matches '/api/polls/active?eventId=...',
// while '**/api/polls*' would NOT match it and the test would silently hit the real backend.
const ACTIVE_POLL = '**/api/polls/active*';

test.describe('Poll overlay: network failures', () => {
  test('shows an error with a retry button when the active poll cannot be loaded', async ({ page, watchPage, eventId }) => {
    // Register the route before navigating, otherwise the first request escapes the mock.
    await page.route(ACTIVE_POLL, (route) =>
      route.fulfill({ status: 500, json: { error: 'Internal Server Error' } }),
    );

    await watchPage.goto(eventId);

    await expect(watchPage.pollOverlay.getByRole('alert')).toHaveText('Something went wrong');
    await expect(watchPage.pollOverlay.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('loads the active poll after "Try again" once the API recovers', async ({ page, watchPage, polls, eventId }) => {
    await polls.create({ question: 'Best look tonight?', options: ['Red', 'Blue'], start: true });
    // times: 1 fails only the first request; the retry reaches the real backend.
    await page.route(ACTIVE_POLL, (route) => route.fulfill({ status: 500 }), { times: 1 });

    await watchPage.goto(eventId);
    await expect(watchPage.pollOverlay.getByRole('alert')).toHaveText('Something went wrong');

    await watchPage.pollOverlay.getByRole('button', { name: 'Try again' }).click();

    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Best look tonight?' })).toBeVisible();
    await expect(watchPage.pollOverlay.getByRole('alert')).toBeHidden();
  });
});

test.describe('Poll overlay: vote request', () => {
  test('sends the chosen option and gets the results back', async ({ page, watchPage, polls, eventId }) => {
    const poll = await polls.create({ question: 'Best look tonight?', options: ['Red', 'Blue'], start: true });
    await watchPage.goto(eventId);
    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Best look tonight?' })).toBeVisible();

    const response = await test.step('vote for Red', async () => {
      // Register before the click: a fast response could arrive before a wait registered afterwards.
      // Match method and path, so a GET to the same resource can't satisfy it.
      const voteResponse = page.waitForResponse(
        (r) => r.url().endsWith(`/api/polls/${poll.id}/votes`) && r.request().method() === 'POST',
        // waitForResponse defaults to the test timeout (30 s), which would hide a slow endpoint.
        // A vote slower than the UI expectation is a bug, not a slow test.
        { timeout: 5_000 },
      );
      await watchPage.vote('Red');
      return voteResponse;
    });

    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toEqual({ option: 'Red' });
    expect(ResultsSchema.parse(await response.json())).toMatchObject({
      pollId: poll.id,
      totalVotes: 1,
      results: [{ option: 'Red', votes: 1 }, { option: 'Blue', votes: 0 }],
    });
    // Then the user-visible outcome.
    await expect(watchPage.pollOverlay.getByText('You voted: Red')).toBeVisible();
  });
});
