import { randomUUID } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import { WatchPage } from '../pages/WatchPage';
import { AdminPage } from '../pages/AdminPage';
import { storageState } from '../support/env';
import { ConfigSchema } from '../support/appConfig';
import { PollEnvelopeSchema, PollListSchema, PollsApi, type Poll } from '../support/pollsApi';
import { AdEnvelopeSchema, AdListSchema, AdsApi, type Ad } from '../support/adsApi';
import { PaywallApi, PaywallEnvelopeSchema, type Paywall } from '../support/paywallApi';

type PollSetup = { question: string; options: string[]; start?: boolean };
type AdSetup = { product: string; price: number; url: string; showAt: number };

type Fixtures = {
  /** Unique event per test, so parallel tests never share polls, ads, a paywall or purchases. */
  eventId: string;
  /** Creates polls through the API as admin (data setup for UI tests). */
  polls: { create(input: PollSetup): Promise<Poll> };
  /** Typed client for API tests, running with the test's own role. */
  pollsApi: PollsApi;
  /** Creates shopping ads through the API as admin (data setup for UI tests). */
  ads: { create(input: AdSetup): Promise<Ad> };
  /** Typed client for API tests, running with the test's own role. */
  adsApi: AdsApi;
  /** Puts the test's event behind a paywall, as admin. Events are free unless a test asks for one. */
  paywalls: { add(input: { name: string; price: number }): Promise<Paywall> };
  /** When the live event starts (epoch ms). The server picks it, so tests read it instead of guessing. */
  liveAt: number;
  watchPage: WatchPage;
  adminPage: AdminPage;
};

export const test = base.extend<Fixtures>({
  eventId: async ({ playwright, baseURL }, use) => {
    const eventId = `test-${randomUUID().slice(0, 8)}`;
    await use(eventId);

    // Teardown lives here, not in `polls`: whatever a test creates in its event (fixture, UI or
    // a raw API call) is removed. Admin context of its own, whatever role the test runs as.
    const adminContext = await playwright.request.newContext({ baseURL, storageState: storageState.admin });
    const pollsAdmin = new PollsApi(adminContext);
    const adsAdmin = new AdsApi(adminContext);
    const paywallAdmin = new PaywallApi(adminContext);

    // Status first: a failing list should say "cleanup failed", not surface as a ZodError.
    const deletePolls = async () => {
      const listed = await pollsAdmin.list(eventId);
      await expect(listed, 'cleanup: list polls of the test event').toBeOK();
      for (const poll of PollListSchema.parse(await listed.json()).polls) {
        await expect(await pollsAdmin.delete(poll.id), `cleanup: delete poll ${poll.id}`).toBeOK();
      }
    };
    const deleteAds = async () => {
      const listed = await adsAdmin.list(eventId);
      await expect(listed, 'cleanup: list ads of the test event').toBeOK();
      for (const ad of AdListSchema.parse(await listed.json()).ads) {
        await expect(await adsAdmin.delete(ad.id), `cleanup: delete ad ${ad.id}`).toBeOK();
      }
    };

    // Deleting the paywall also deletes the purchases of the event. 404 means the test never added one.
    const deletePaywall = async () => {
      const deleted = await paywallAdmin.delete(eventId);
      expect([204, 404], 'cleanup: delete the paywall of the test event').toContain(deleted.status());
    };

    // Independent cleanups: a failure in one must not skip the others, nor leak the context.
    const results = await Promise.allSettled([deletePolls(), deleteAds(), deletePaywall()]);
    await adminContext.dispose();
    const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, errors.map((e) => String(e?.message ?? e)).join('\n\n'));
  },

  pollsApi: async ({ request }, use) => {
    // Wraps the built-in `request` fixture, so it runs with the test's storageState (role).
    await use(new PollsApi(request));
  },

  polls: async ({ playwright, baseURL, eventId }, use) => {
    // Own admin context, independent of the page's (viewer) session. Same client as the API tests,
    // so a route change is fixed in one place.
    const adminContext = await playwright.request.newContext({ baseURL, storageState: storageState.admin });
    const adminApi = new PollsApi(adminContext);

    await use({
      async create({ start = false, ...input }) {
        const created = await adminApi.create({ eventId, ...input });
        await expect(created, 'poll should be created').toBeOK();
        const { poll } = PollEnvelopeSchema.parse(await created.json());
        if (!start) return poll;

        const started = await adminApi.start(poll.id);
        await expect(started, 'poll should start').toBeOK();
        // Return the poll as the server has it now (status 'active'), not the stale draft.
        return PollEnvelopeSchema.parse(await started.json()).poll;
      },
    });

    // Cleanup of the polls themselves happens in the `eventId` fixture.
    await adminContext.dispose();
  },

  adsApi: async ({ request }, use) => {
    await use(new AdsApi(request));
  },

  ads: async ({ playwright, baseURL, eventId }, use) => {
    const adminContext = await playwright.request.newContext({ baseURL, storageState: storageState.admin });
    const adminApi = new AdsApi(adminContext);

    await use({
      async create(input) {
        const created = await adminApi.create({ eventId, ...input });
        await expect(created, 'ad should be created').toBeOK();
        return AdEnvelopeSchema.parse(await created.json()).ad;
      },
    });

    // Cleanup of the ads themselves happens in the `eventId` fixture.
    await adminContext.dispose();
  },

  paywalls: async ({ playwright, baseURL, eventId }, use) => {
    const adminContext = await playwright.request.newContext({ baseURL, storageState: storageState.admin });
    const adminApi = new PaywallApi(adminContext);

    await use({
      async add(input) {
        const created = await adminApi.set(eventId, input);
        await expect(created, 'paywall should be added to the test event').toBeOK();
        return PaywallEnvelopeSchema.parse(await created.json()).paywall;
      },
    });

    // Cleanup of the paywall and its purchases happens in the `eventId` fixture.
    await adminContext.dispose();
  },

  liveAt: async ({ request }, use) => {
    const config = await request.get('/api/config');
    await expect(config, 'app config should load').toBeOK();
    await use(new Date(ConfigSchema.parse(await config.json()).liveAt).getTime());
  },

  watchPage: async ({ page }, use) => {
    await use(new WatchPage(page));
  },

  adminPage: async ({ page }, use) => {
    await use(new AdminPage(page));
  },
});

export { expect } from '@playwright/test';
