import { test, expect } from '../fixtures';

const HAVE_METADATA = 1;

test.describe('Watch page', () => {
  test('shows the player and an empty poll overlay when there are no polls', { tag: '@smoke' }, async ({ page, watchPage, eventId }) => {
    await watchPage.goto(eventId);

    // Gate: if the player isn't ready, nothing after this step is meaningful.
    await test.step('Player is ready', async () => {
      // Fails fast with a clear message if the session expired and we got redirected to /login.
      await expect(page, 'viewer should stay on the watch page (is the stored session still valid?)')
        .toHaveURL(`/watch/${eventId}`);
      await expect(watchPage.video).toBeVisible();
      // Visible is not enough: a 404 video still renders the element. Metadata proves the file loaded.
      await expect
        .poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' })
        .toBeGreaterThanOrEqual(HAVE_METADATA);
    });

    await test.step('Poll overlay shows the empty state', async () => {
      await expect(watchPage.pollOverlay.getByText('No active polls')).toBeVisible();
    });
  });

  test('records the vote and shows the results', async ({ watchPage, polls, eventId }) => {
    // "Yes" is a prefix of "Yes, definitely": a non-exact name would match both buttons.
    await polls.create({ question: 'Ready for the show?', options: ['Yes', 'Yes, definitely', 'No'], start: true });
    await watchPage.goto(eventId);
    await expect(watchPage.pollOverlay.getByRole('heading', { name: 'Ready for the show?' })).toBeVisible();

    await watchPage.vote('Yes');

    const results = watchPage.pollOverlay.getByRole('list', { name: 'Results' });
    await expect(results.getByRole('listitem')).toHaveText([
      'Yes 1 vote · 100%',
      'Yes, definitely 0 votes · 0%',
      'No 0 votes · 0%',
    ]);
  });

  test('counts the current user as a viewer', async ({ watchPage, eventId }) => {
    await watchPage.goto(eventId);

    // No accessible name on purpose: getByTestId is the right tool here.
    await expect(watchPage.viewerCount).toHaveText('1');
  });
});
