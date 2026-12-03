import { test, expect } from '../fixtures';

test.describe('Live countdown', { tag: '@video' }, () => {
  test('counts down to the live start and then announces it', async ({ page, watchPage, liveAt }) => {
    // Install before navigating, so the page's Date and setInterval are fake from the first tick.
    await page.clock.install({ time: liveAt - 70_000 });
    // Paused: the page loads exactly 65 s before live, and time only moves when the test says so.
    await page.clock.pauseAt(liveAt - 65_000);
    await watchPage.goto();

    await expect(watchPage.liveBanner).toHaveText('Live event starts in 01:05');

    await page.clock.runFor(5_000); // fires the five 1-second ticks in between
    await expect(watchPage.liveBanner).toHaveText('Live event starts in 01:00');

    await page.clock.runFor(60_000);
    await expect(watchPage.liveBanner).toHaveText("We're live!");
  });
});
