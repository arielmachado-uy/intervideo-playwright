import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';

// Contract of the paywall API. Strict: an unexpected field fails the schema.
export const PaywallSchema = z.strictObject({
  eventId: z.string(),
  name: z.string().min(1),
  price: z.number().positive(),
  currency: z.literal('USD'),
});
export type Paywall = z.infer<typeof PaywallSchema>;

export const PaywallEnvelopeSchema = z.strictObject({ paywall: PaywallSchema });

/**
 * Thin typed wrapper over the paywall endpoints. Like PollsApi, it returns the raw APIResponse and
 * never asserts. The role comes from the wrapped context.
 */
export class PaywallApi {
  constructor(private readonly request: APIRequestContext) {}

  /** Admin only. Puts the event behind a paywall, or replaces its product name and price. */
  set(eventId: string, input: { name: unknown; price: unknown }): Promise<APIResponse> {
    return this.request.put(`/api/events/${eventId}/paywall`, { data: input });
  }

  /** Admin only. Removes the paywall and every purchase of the event. */
  delete(eventId: string): Promise<APIResponse> {
    return this.request.delete(`/api/events/${eventId}/paywall`);
  }
}
