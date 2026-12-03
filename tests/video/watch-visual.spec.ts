import path from 'node:path';
import { test, expect } from '../fixtures';

test.describe('Watch page: visual', { tag: '@video' }, () => {
  // Baselines are per OS (fonts and antialiasing differ) and only macOS ones exist so far.
  // Visual regression stays local until Linux baselines are generated on the CI runner.
  test.skip(!!process.env.CI, 'No Linux baselines yet: visual check runs locally only');

  test('matches the baseline layout before the live start', async ({ page, watchPage, eventId, liveAt }) => {
    // Control what can be controlled: a frozen Date makes the countdown text identical every run.
    // setFixedTime freezes Date only; timers keep running, so the page still renders normally.
    await page.clock.setFixedTime(liveAt - 65_000);
    await watchPage.goto(eventId);

    // Screenshot a settled page: every async piece has rendered its final state.
    await expect(watchPage.liveBanner).toHaveText('Live event starts in 01:05');
    await expect(watchPage.pollOverlay.getByText('No active polls')).toBeVisible();
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);

    await expect(page).toHaveScreenshot('watch-before-live.png', {
      fullPage: true,
      // Hide the video by CSS instead of masking it: see the stylesheet for why.
      stylePath: path.join(__dirname, 'screenshot.css'),
      // Mask only what cannot be controlled. Each mask is an area this test no longer checks.
      mask: [
        watchPage.viewerCount, // depends on when the WebSocket connects
        page.getByRole('heading', { level: 1 }), // shows the unique eventId of this test
        page.getByText(/^Signed in as /), // the account comes from the environment's credentials
      ],
    });
  });
});
