import { test, expect } from '../fixtures';
import { storageState } from '../support/env';
import { ErrorSchema } from '../support/pollsApi';
import { AdEnvelopeSchema, AdListSchema } from '../support/adsApi';

const redJacket = { product: 'Red jacket', price: 89, url: 'https://shop.example.com/red-jacket', showAt: 5 };

test.describe('Shopping ads API as admin', { tag: '@api' }, () => {
  test.use({ storageState: storageState.admin });

  test('creates an ad and lists it in its event', async ({ adsApi, eventId }) => {
    const created = await adsApi.create({ eventId, ...redJacket });

    // 1. Exact status, 2. contract, 3. the values this test is about.
    expect(created.status()).toBe(201);
    const { ad } = AdEnvelopeSchema.parse(await created.json());
    expect(ad).toMatchObject({ eventId, ...redJacket });

    // Side effect: a follow-up read proves it was persisted, not just echoed back.
    const listed = await adsApi.list(eventId);
    expect(listed.status()).toBe(200);
    const { ads } = AdListSchema.parse(await listed.json());
    expect(ads.map((a) => a.id)).toEqual([ad.id]);
  });

  // One generated test per rule, so the report names the exact validation that broke.
  const invalidAds = [
    { title: 'an empty product', patch: { product: '' }, error: 'Product is required' },
    { title: 'a whitespace-only product', patch: { product: '   ' }, error: 'Product is required' },
    { title: 'a zero price', patch: { price: 0 }, error: 'Price must be a positive number' },
    { title: 'a negative price', patch: { price: -10 }, error: 'Price must be a positive number' },
    { title: 'a price sent as a string', patch: { price: '89' }, error: 'Price must be a positive number' },
    { title: 'a link that is not a URL', patch: { url: 'red jacket' }, error: 'Link must be an http(s) URL' },
    // Rendered as <a href>: accepting it would let an admin inject script into every viewer's page.
    { title: 'a javascript: link', patch: { url: 'javascript:alert(1)' }, error: 'Link must be an http(s) URL' },
    { title: 'a negative show-at second', patch: { showAt: -1 }, error: 'Show at must be 0 or more seconds' },
  ];

  for (const { title, patch, error } of invalidAds) {
    test(`rejects ${title} with 400 and creates nothing`, async ({ adsApi, eventId }) => {
      const response = await adsApi.create({ eventId, ...redJacket, ...patch });

      expect(response.status()).toBe(400);
      expect(ErrorSchema.parse(await response.json())).toEqual({ error });
      // Side effect: a rejected write must not leave a half-created ad behind.
      const { ads } = AdListSchema.parse(await (await adsApi.list(eventId)).json());
      expect(ads).toEqual([]);
    });
  }

  test('deletes an ad', async ({ adsApi, ads, eventId }) => {
    const ad = await ads.create(redJacket);

    const response = await adsApi.delete(ad.id);

    expect(response.status()).toBe(204);
    const { ads: listed } = AdListSchema.parse(await (await adsApi.list(eventId)).json());
    expect(listed).toEqual([]);
  });

  test('returns 404 when deleting an ad that does not exist', async ({ adsApi }) => {
    const response = await adsApi.delete('does-not-exist');

    expect(response.status()).toBe(404);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Ad does-not-exist not found' });
  });
});

test.describe('Shopping ads API as viewer', { tag: '@api' }, () => {
  test.use({ storageState: storageState.viewer });

  // Viewers read ads: the watch page needs them.
  test('lists the ads of an event', async ({ adsApi, ads, eventId }) => {
    const ad = await ads.create(redJacket);

    const response = await adsApi.list(eventId);

    expect(response.status()).toBe(200);
    const { ads: listed } = AdListSchema.parse(await response.json());
    expect(listed).toEqual([ad]);
  });

  test('rejects creating an ad with 403', async ({ adsApi, eventId }) => {
    const response = await adsApi.create({ eventId, ...redJacket });

    expect(response.status()).toBe(403);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Admin role required' });
  });

  test('rejects deleting an ad with 403 and keeps it', async ({ adsApi, ads, eventId }) => {
    const ad = await ads.create(redJacket);

    const response = await adsApi.delete(ad.id);

    expect(response.status()).toBe(403);
    const { ads: listed } = AdListSchema.parse(await (await adsApi.list(eventId)).json());
    expect(listed.map((a) => a.id)).toEqual([ad.id]);
  });
});

test.describe('Shopping ads API without a session', { tag: '@api' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('rejects listing ads with 401', async ({ adsApi, eventId }) => {
    const response = await adsApi.list(eventId);

    expect(response.status()).toBe(401);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Not authenticated' });
  });
});
