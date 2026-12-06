import { test, expect } from '../fixtures';

test.describe('Video playback', { tag: '@video' }, () => {
  test('plays the video when the viewer starts it', async ({ watchPage, eventId }) => {
    // A unique event has no paywall. The default event (`demo`) is locked until the viewer buys it.
    await watchPage.goto(eventId);
    // Metadata first: clicking before the video can play would test the loading, not playback.
    await expect.poll(() => watchPage.videoReadyState(), { message: 'video metadata should load' }).toBeGreaterThanOrEqual(1);
    // A plain value of the element: toHaveJSProperty is web-first, it retries like toBeVisible.
    await expect(watchPage.video, 'video should not autoplay').toHaveJSProperty('paused', true);
    // Relative to where it starts: a video that resumed mid-way would pass a fixed "> 1" without playing.
    const start = await watchPage.videoCurrentTime();

    await watchPage.playVideo();

    await expect(watchPage.video, 'video should start playing').toHaveJSProperty('paused', false);
    // A comparison, not an exact value: expect.poll retries until it converges, no fixed playback wait.
    await expect.poll(() => watchPage.videoCurrentTime(), { message: 'playback should advance' }).toBeGreaterThan(start + 1);
  });
});
