import { test, expect } from '../fixtures';
import { storageState } from '../support/env';

test.use({ storageState: storageState.admin });

test.describe('Admin paywall', () => {
  test('admin sets a one-time price for an event and it is still there after a reload', async ({ adminPage, eventId }) => {
    await adminPage.goto();

    await test.step('save the paywall', async () => {
      await adminPage.savePaywall({ eventId, name: 'Championship final', price: '14.99' });

      await expect(adminPage.paywallSavedMessage).toHaveText('Paywall saved');
    });

    await test.step('the name and the price survive a reload', async () => {
      await adminPage.page.reload();

      // After the reload the list can only come from the server: nothing is left of the form.
      // The list shows the paywalls of every event, so the row is found by this test's event.
      const row = adminPage.paywallRow(eventId);
      await expect(row).toContainText('Championship final');
      await expect(row).toContainText('$14.99');
    });
  });
});
