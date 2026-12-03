import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';

const PollStatusSchema = z.enum(['draft', 'active', 'closed']);

// Contract of the polls API. Strict: an unexpected field (e.g. leaked `votes`) fails the schema.
export const PollSchema = z.strictObject({
  id: z.string(),
  eventId: z.string(),
  question: z.string(),
  options: z.array(z.string()).min(2),
  status: PollStatusSchema,
  createdAt: z.iso.datetime(),
});
export type Poll = z.infer<typeof PollSchema>;

export const PollEnvelopeSchema = z.strictObject({ poll: PollSchema });
export const PollListSchema = z.strictObject({ polls: z.array(PollSchema) });
export const ErrorSchema = z.strictObject({ error: z.string() });
// Returned by POST /votes and GET /results: counts only, never who voted for what.
export const ResultsSchema = z.strictObject({
  pollId: z.string(),
  question: z.string(),
  status: PollStatusSchema,
  totalVotes: z.number().int().nonnegative(),
  results: z.array(z.strictObject({ option: z.string(), votes: z.number().int().nonnegative() })),
});

export type PollInput = { eventId: string; question: string; options: string[] };

/**
 * Thin typed wrapper over the polls endpoints. Returns the raw APIResponse on purpose:
 * negative tests need the status code, so the client never asserts or throws.
 * The role comes from the request context it wraps (its storageState).
 */
export class PollsApi {
  constructor(private readonly request: APIRequestContext) {}

  create(input: PollInput): Promise<APIResponse> {
    return this.request.post('/api/polls', { data: input });
  }

  list(eventId: string): Promise<APIResponse> {
    return this.request.get('/api/polls', { params: { eventId } });
  }

  start(id: string): Promise<APIResponse> {
    return this.request.post(`/api/polls/${id}/start`);
  }

  close(id: string): Promise<APIResponse> {
    return this.request.post(`/api/polls/${id}/close`);
  }

  delete(id: string): Promise<APIResponse> {
    return this.request.delete(`/api/polls/${id}`);
  }

  vote(id: string, option: string): Promise<APIResponse> {
    return this.request.post(`/api/polls/${id}/votes`, { data: { option } });
  }

  results(id: string): Promise<APIResponse> {
    return this.request.get(`/api/polls/${id}/results`);
  }
}
