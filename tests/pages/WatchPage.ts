import { expect, type Locator, type Page } from '@playwright/test';

// Exposes locators and actions only. Assertions belong in the tests.
export class WatchPage {
  readonly video: Locator;
  readonly liveBanner: Locator;
  readonly viewerCount: Locator;
  readonly pollOverlay: Locator;
  readonly shopOverlay: Locator;
  readonly shopOverlayAnyState: Locator;
  readonly paywall: Locator;
  readonly paywallHeading: Locator;
  readonly paywallProductName: Locator;
  readonly paywallOffer: Locator;
  readonly buyAccessButton: Locator;

  constructor(readonly page: Page) {
    // <video> has no ARIA role, so CSS is the legitimate last resort here.
    this.video = page.locator('video');
    this.liveBanner = page.getByRole('timer');
    // No accessible name on purpose: test id is the right tool.
    this.viewerCount = page.getByTestId('viewer-count');
    this.pollOverlay = page.getByRole('region', { name: 'Poll' });
    this.shopOverlay = page.getByRole('complementary', { name: 'Shop this look' });
    // Same element, but matched while hidden too: getByRole skips hidden elements by default,
    // and the overlay is hidden whenever no ad has been reached.
    this.shopOverlayAnyState = page.getByRole('complementary', { name: 'Shop this look', includeHidden: true });
    // Shown instead of the video when the event has a paywall and the user has not bought it.
    this.paywall = page.getByRole('region', { name: 'Paywall' });
    this.paywallHeading = this.paywall.getByRole('heading', { name: 'This event is locked' });
    // The name is whatever the admin typed, so there is no fixed text or role to find it by.
    this.paywallProductName = this.paywall.getByTestId('paywall-product-name');
    // Substring on purpose: the price that follows belongs to the event, so the test asserts it.
    this.paywallOffer = this.paywall.getByText('Unlock the full event for $');
    this.buyAccessButton = this.paywall.getByRole('button', { name: 'Buy access' });
  }

  async goto(eventId = 'demo') {
    await this.page.goto(`/watch/${eventId}`);
  }

  /**
   * Opens the event and resolves once its shopping ads are applied to the overlay.
   * "No ad yet" and "ads not loaded" both look like a hidden overlay, so the page exposes
   * data-ads="loaded" after rendering them. Waiting on the GET /api/ads response instead would
   * resolve before the page parsed the JSON and rendered, which is a race.
   * This is a readiness wait, not a verification, so it is fine inside the page object.
   */
  async gotoWithAds(eventId: string) {
    await this.goto(eventId);
    await expect(this.shopOverlayAnyState, 'shopping ads should finish loading').toHaveAttribute('data-ads', 'loaded');
  }

  /** HTMLMediaElement.readyState: 0 nothing, 1 metadata, 2 current data, 3 future data, 4 enough data. */
  async videoReadyState(): Promise<number> {
    return this.video.evaluate((v: HTMLVideoElement) => v.readyState);
  }

  async videoCurrentTime(): Promise<number> {
    return this.video.evaluate((v: HTMLVideoElement) => v.currentTime);
  }

  /**
   * Jumps to a second of the video, like dragging the scrubber. The native scrubber lives in the
   * browser's shadow DOM, out of reach of locators, so this goes through the media API.
   * Resolves on 'seeked': the listener is attached before the seek, so a fast seek cannot be missed.
   */
  async seekVideo(seconds: number) {
    await this.video.evaluate(
      (v: HTMLVideoElement, to) =>
        new Promise<void>((resolve) => {
          v.addEventListener('seeked', () => resolve(), { once: true });
          v.currentTime = to;
        }),
      seconds,
    );
  }

  /** Clicking the video toggles playback, as a user would; verified in Chrome, Firefox and WebKit. */
  async playVideo() {
    await this.video.click();
  }

  pollOption(name: string): Locator {
    return this.pollOverlay.getByRole('button', { name, exact: true });
  }

  async vote(option: string) {
    await this.pollOption(option).click();
  }
}
