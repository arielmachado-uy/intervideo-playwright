import type { Locator, Page } from '@playwright/test';

// Exposes locators and actions only. Assertions belong in the tests.
export class AdminPage {
  readonly createForm: Locator;
  readonly eventIdInput: Locator;
  readonly questionInput: Locator;
  readonly addOptionButton: Locator;
  readonly createButton: Locator;
  readonly pollList: Locator;
  readonly adForm: Locator;
  readonly adEventIdInput: Locator;
  readonly adProductInput: Locator;
  readonly adPriceInput: Locator;
  readonly adLinkInput: Locator;
  readonly adShowAtInput: Locator;
  readonly createAdButton: Locator;
  readonly adList: Locator;

  constructor(readonly page: Page) {
    // <section aria-labelledby="create-heading"> is a "region" named by its heading.
    this.createForm = page.getByRole('region', { name: 'Create poll' });
    this.eventIdInput = this.createForm.getByLabel('Event ID');
    this.questionInput = this.createForm.getByLabel('Question');
    this.addOptionButton = this.createForm.getByRole('button', { name: 'Add option' });
    this.createButton = this.createForm.getByRole('button', { name: 'Create poll' });
    this.pollList = page.getByRole('list', { name: 'Polls' });

    // Scoped to its own region: "Event ID" and the alert also exist in the poll form.
    this.adForm = page.getByRole('region', { name: 'Create shopping ad' });
    this.adEventIdInput = this.adForm.getByLabel('Event ID');
    this.adProductInput = this.adForm.getByLabel('Product');
    // type="number" has role spinbutton; the label works the same and reads closer to the screen.
    this.adPriceInput = this.adForm.getByLabel('Price (USD)');
    this.adLinkInput = this.adForm.getByLabel('Link');
    this.adShowAtInput = this.adForm.getByLabel('Show at (seconds)');
    this.createAdButton = this.adForm.getByRole('button', { name: 'Create ad' });
    this.adList = page.getByRole('list', { name: 'Shopping ads' });
  }

  async goto() {
    await this.page.goto('/admin');
  }

  optionInput(position: number): Locator {
    return this.createForm.getByLabel(`Option ${position}`, { exact: true });
  }

  /** The row is identified by its content, never by its position (.nth). */
  pollRow(question: string): Locator {
    return this.pollList.getByRole('listitem').filter({ hasText: question });
  }

  /** Same rule as pollRow: identify the row by what it shows. */
  adRow(product: string): Locator {
    return this.adList.getByRole('listitem').filter({ hasText: product });
  }

  async createAd(ad: { eventId: string; product: string; price: string; link: string; showAt: string }) {
    await this.adEventIdInput.fill(ad.eventId);
    await this.adProductInput.fill(ad.product);
    await this.adPriceInput.fill(ad.price);
    await this.adLinkInput.fill(ad.link);
    await this.adShowAtInput.fill(ad.showAt);
    await this.createAdButton.click();
  }

  async createPoll(eventId: string, question: string, options: string[]) {
    await this.eventIdInput.fill(eventId);
    await this.questionInput.fill(question);
    for (const [i, option] of options.entries()) {
      if (i >= 2) await this.addOptionButton.click(); // the form starts with 2 option inputs
      await this.optionInput(i + 1).fill(option);
    }
    await this.createButton.click();
  }
}
