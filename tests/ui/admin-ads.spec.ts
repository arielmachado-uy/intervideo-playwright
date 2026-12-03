import { test, expect } from '../fixtures';
import { storageState } from '../support/env';
import { AdListSchema } from '../support/adsApi';

test.use({ storageState: storageState.admin });

// Validation rules are covered in tests/api/ads.spec.ts. These tests only prove the panel is wired up.
test.describe('Admin shopping ads', () => {
  test('creates an ad through the form', async ({ adminPage, adsApi, eventId }) => {
    // The list shows ads of every event, including other tests running in parallel: unique name.
    const product = `Red jacket [${eventId}]`;
    await adminPage.goto();

    await adminPage.createAd({ eventId, product, price: '89', link: 'https://shop.example.com/red-jacket', showAt: '5' });

    await expect(adminPage.adRow(product)).toContainText('$89.00');
    // Act in the UI, verify by API: the form sent numbers, not strings, to the right event.
    const { ads } = AdListSchema.parse(await (await adsApi.list(eventId)).json());
    expect(ads).toEqual([expect.objectContaining({ product, price: 89, showAt: 5, url: 'https://shop.example.com/red-jacket' })]);
  });

  test('deletes an ad from the list', async ({ adminPage, ads, eventId }) => {
    // Data comes from the API; only the "Delete" interaction is under test.
    const { product } = await ads.create({ product: `Blue scarf [${eventId}]`, price: 25, url: 'https://shop.example.com/scarf', showAt: 0 });
    await adminPage.goto();
    const row = adminPage.adRow(product);

    await row.getByRole('button', { name: 'Delete' }).click();

    await expect(row).toBeHidden();
  });

  test('shows the API error when the price is empty', async ({ adminPage, eventId }) => {
    await adminPage.goto();

    await adminPage.createAd({ eventId, product: `No price [${eventId}]`, price: '', link: 'https://shop.example.com', showAt: '0' });

    await expect(adminPage.adForm.getByRole('alert')).toHaveText('Price must be a positive number');
  });
});
