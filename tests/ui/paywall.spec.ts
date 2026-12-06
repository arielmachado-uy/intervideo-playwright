import { test, expect } from '../fixtures';
import { DECLINED_CARD_NUMBER, validCheckout } from '../support/checkout';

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

  test('a viewer who buys with a valid card can watch the video, also after a reload', async ({ watchPage, paywalls, eventId }) => {
    // The viewer account is shared, but a purchase belongs to one event: on this test's own event
    // the viewer has never bought anything. The `eventId` fixture removes the purchase afterwards.
    await paywalls.add({ name: 'Championship final', price: 14.99 });
    await watchPage.goto(eventId);

    await test.step('pay with the 4242 test card', async () => {
      await watchPage.buyAccess(validCheckout);

      await expect(watchPage.purchaseConfirmation).toBeVisible();
    });

    await test.step('the video replaces the paywall', async () => {
      await expect(watchPage.paywall).toBeHidden();
      await expect(watchPage.video).toBeVisible();
      // Visible is not enough: the element shows even when the file is refused. Metadata only
      // loads when the server serves the file to this user.
      await expect.poll(() => watchPage.videoReadyState(), { message: 'the video file should load' }).toBeGreaterThanOrEqual(1);
    });

    await test.step('the purchase is still there after a reload', async () => {
      await watchPage.page.reload();

      await expect(watchPage.video).toBeVisible();
      await expect(watchPage.paywall).toBeHidden();
      await expect.poll(() => watchPage.videoReadyState(), { message: 'the video file should load after the reload' }).toBeGreaterThanOrEqual(1);
    });
  });

  test('a declined card shows the error and the event stays locked', async ({ watchPage, paywalls, request, eventId }) => {
    await paywalls.add({ name: 'Championship final', price: 14.99 });
    await watchPage.goto(eventId);

    // Same purchase as the test above; only the card number changes.
    await watchPage.buyAccess({ ...validCheckout, cardNumber: DECLINED_CARD_NUMBER });

    await test.step('the checkout says the card was declined', async () => {
      await expect(watchPage.checkoutError).toHaveText('Your card was declined');
      await expect(watchPage.purchaseConfirmation).toBeHidden();
    });

    await test.step('the event is still locked', async () => {
      await expect(watchPage.paywallHeading).toBeVisible();
      await expect(watchPage.video).toBeHidden();
      // No purchase was recorded: the file still asks for one.
      const videoFile = await request.get(`/media/${eventId}/video.webm`);
      expect(videoFile.status(), 'the video file should still require a purchase').toBe(402);
    });
  });
});

test.describe('Paywall: visitor without a session', () => {
  // Empty storageState: no cookie, for the page and for `request` alike.
  test.use({ storageState: { cookies: [], origins: [] } });

  test('an anonymous visitor sees the paywall instead of the player', async ({ watchPage, paywalls, request, eventId }) => {
    await paywalls.add({ name: 'Championship final', price: 14.99 });

    await watchPage.goto(eventId);

    await test.step('the paywall shows the product, its price and the buy button', async () => {
      await expect(watchPage.paywallProductName).toHaveText('Championship final');
      await expect(watchPage.paywallOffer).toHaveText('Unlock the full event for $14.99.');
      await expect(watchPage.buyAccessButton).toBeVisible();
    });

    await test.step('the player is not there', async () => {
      await expect(watchPage.video).toBeHidden();
      // 401, not 402: without a session the file asks who you are before asking for a purchase.
      const videoFile = await request.get(`/media/${eventId}/video.webm`);
      expect(videoFile.status(), 'the video file should require a session').toBe(401);
    });
  });
});
