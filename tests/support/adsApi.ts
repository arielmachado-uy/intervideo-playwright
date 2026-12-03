import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';

// Contract of the shopping ads API. Strict: an unexpected field fails the schema.
export const AdSchema = z.strictObject({
  id: z.string(),
  eventId: z.string(),
  product: z.string(),
  price: z.number().positive(),
  url: z.url({ protocol: /^https?$/ }),
  showAt: z.number().nonnegative(),
  createdAt: z.iso.datetime(),
});
export type Ad = z.infer<typeof AdSchema>;

export const AdEnvelopeSchema = z.strictObject({ ad: AdSchema });
export const AdListSchema = z.strictObject({ ads: z.array(AdSchema) });

// `unknown` fields on purpose: negative tests send wrong types (a price as a string).
export type AdInput = { eventId: string; product: unknown; price: unknown; url: unknown; showAt: unknown };

/**
 * Thin typed wrapper over the ads endpoints. Like PollsApi, it returns the raw APIResponse and
 * never asserts: negative tests need the status code. The role comes from the wrapped context.
 */
export class AdsApi {
  constructor(private readonly request: APIRequestContext) {}

  create(input: AdInput): Promise<APIResponse> {
    return this.request.post('/api/ads', { data: input });
  }

  list(eventId: string): Promise<APIResponse> {
    return this.request.get('/api/ads', { params: { eventId } });
  }

  delete(id: string): Promise<APIResponse> {
    return this.request.delete(`/api/ads/${id}`);
  }
}
