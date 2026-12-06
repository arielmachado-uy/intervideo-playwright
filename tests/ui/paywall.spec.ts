import { test, expect } from '../fixtures';

// Runs as the viewer (the project's default storageState): signed in, with no purchases.
test.describe('Paywall', () => {
  test('a signed-in viewer without a purchase sees the paywall and cannot load the video', async ({ watchPage, paywalls, request, eventId }) => {
    await paywalls.add({ name: 'Full event access', price: 12.5 });

    await watchPage.goto(eventId);

    await test.step('the paywall offers the event for its price', async () => {
      await expect(watchPage.paywallHeading).toBeVisible();
      await expect(watchPage.paywallOffer).toHaveText('Unlock the full event for $12.50.');
      await expect(watchPage.buyAccessButton).toBeVisible();
    });

    await test.step('the video is not available', async () => {
      // Checked after the paywall is visible: before the page knows the access, the video is hidden too.
      await expect(watchPage.video).toBeHidden();
      // The page hiding the player proves nothing by itself: the file must refuse this user too.
      // `request` carries the same viewer session as the page.
      const videoFile = await request.get(`/media/${eventId}/video.webm`);
      expect(videoFile.status(), 'the video file should require a purchase').toBe(402);
    });
  });
});
