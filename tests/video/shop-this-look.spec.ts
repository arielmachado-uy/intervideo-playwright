import { test, expect } from '../fixtures';

const redJacket = { product: 'Red jacket', price: 89, url: 'https://shop.example.com/red-jacket', showAt: 5 };
const blueScarf = { product: 'Blue scarf', price: 25, url: 'https://shop.example.com/blue-scarf', showAt: 2 };

// The overlay follows video.currentTime (the 'timeupdate' event), not wall-clock time.
// page.clock fakes Date and JS timers only: media playback runs on the browser's own clock, so
// clock.runFor(6_000) leaves currentTime at 0. Seeking moves the video itself, and is instant.
// Ads are created by the admin through the API (arrange), before the page loads them once.
test.describe('"Shop this look" overlay', { tag: '@video' }, () => {
  test('appears when the video reaches the ad second', async ({ watchPage, ads, eventId }) => {
    await ads.create(redJacket);
    await watchPage.gotoWithAds(eventId);
    // Seeking needs metadata (duration, seek index); before that, currentTime cannot move.
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);

    await watchPage.seekVideo(4.9);
    await expect(watchPage.shopOverlay).toBeHidden();

    await watchPage.seekVideo(5);

    await expect(watchPage.shopOverlay).toBeVisible();
    await expect(watchPage.shopOverlay).toContainText('Red jacket · $89.00');
    await expect(watchPage.shopOverlay.getByRole('link', { name: 'Buy now' })).toHaveAttribute('href', redJacket.url);
  });

  test('disappears when the viewer seeks back before the ad second', async ({ watchPage, ads, eventId }) => {
    await ads.create(redJacket);
    await watchPage.gotoWithAds(eventId);
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);
    await watchPage.seekVideo(6);
    await expect(watchPage.shopOverlay).toBeVisible();

    await watchPage.seekVideo(4);

    await expect(watchPage.shopOverlay).toBeHidden();
  });

  test('shows the latest ad the video has reached', async ({ watchPage, ads, eventId }) => {
    // Created out of order on purpose: the sequence follows showAt, not creation order.
    await ads.create(redJacket);
    await ads.create(blueScarf);
    await watchPage.gotoWithAds(eventId);
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);

    await watchPage.seekVideo(3);
    await expect(watchPage.shopOverlay).toContainText('Blue scarf · $25.00');

    await watchPage.seekVideo(6);

    await expect(watchPage.shopOverlay).toContainText('Red jacket · $89.00');
    await expect(watchPage.shopOverlay.getByRole('link', { name: 'Buy now' })).toHaveAttribute('href', redJacket.url);
  });

  test('never appears when the event has no ads', async ({ watchPage, eventId }) => {
    await watchPage.gotoWithAds(eventId);
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);

    await watchPage.seekVideo(19);

    await expect(watchPage.shopOverlay).toBeHidden();
  });
});
