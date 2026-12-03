import { test, expect } from '../fixtures';
import { storageState } from '../support/env';
import { ErrorSchema, PollEnvelopeSchema, PollListSchema, ResultsSchema } from '../support/pollsApi';

test.describe('Polls API as admin', { tag: '@api' }, () => {
  test.use({ storageState: storageState.admin });

  test('creates a poll as draft and lists it in its event', async ({ pollsApi, eventId }) => {
    const created = await pollsApi.create({ eventId, question: 'Best look tonight?', options: ['Red', 'Blue'] });

    // 1. Exact status, 2. contract, 3. the values this test is about.
    expect(created.status()).toBe(201);
    const { poll } = PollEnvelopeSchema.parse(await created.json());
    expect(poll).toMatchObject({ eventId, question: 'Best look tonight?', options: ['Red', 'Blue'], status: 'draft' });

    // Side effect: a follow-up read proves it was persisted, not just echoed back.
    const listed = await pollsApi.list(eventId);
    expect(listed.status()).toBe(200);
    const { polls } = PollListSchema.parse(await listed.json());
    expect(polls.map((p) => p.id)).toEqual([poll.id]);
  });

  // Parametrized: one generated test per case, so the report names the exact rule that broke.
  // The loop builds tests; there is no loop or branch inside a test.
  const invalidPolls = [
    { title: 'an empty question', question: '', options: ['Red', 'Blue'], error: 'Question is required' },
    { title: 'a whitespace-only question', question: '   ', options: ['Red', 'Blue'], error: 'Question is required' },
    { title: 'a single option', question: 'Best look?', options: ['Red'], error: 'At least 2 options are required' },
    { title: 'a blank second option', question: 'Best look?', options: ['Red', '  '], error: 'At least 2 options are required' },
    { title: 'duplicate options', question: 'Best look?', options: ['Red', 'Red'], error: 'Options must be unique' },
    { title: 'options that are duplicates once trimmed', question: 'Best look?', options: ['Red', ' Red '], error: 'Options must be unique' },
  ];

  for (const { title, question, options, error } of invalidPolls) {
    test(`rejects ${title} with 400 and creates nothing`, async ({ pollsApi, eventId }) => {
      const response = await pollsApi.create({ eventId, question, options });

      expect(response.status()).toBe(400);
      expect(ErrorSchema.parse(await response.json())).toEqual({ error });
      // Side effect: a rejected write must not leave a half-created poll behind.
      const { polls } = PollListSchema.parse(await (await pollsApi.list(eventId)).json());
      expect(polls).toEqual([]);
    });
  }

  test('returns 404 when starting a poll that does not exist', async ({ pollsApi }) => {
    const response = await pollsApi.start('does-not-exist');

    expect(response.status()).toBe(404);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Poll does-not-exist not found' });
  });

  test('rejects starting a second poll while another is active in the event with 409', async ({ pollsApi, polls, eventId }) => {
    await polls.create({ question: 'First?', options: ['Yes', 'No'], start: true });
    const second = await polls.create({ question: 'Second?', options: ['Yes', 'No'] });

    const response = await pollsApi.start(second.id);

    expect(response.status()).toBe(409);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Another poll is already active for this event' });
    // Side effect: the second poll stays a draft.
    const { polls: listed } = PollListSchema.parse(await (await pollsApi.list(eventId)).json());
    expect(listed.find((p) => p.id === second.id)?.status).toBe('draft');
  });

  test('closes an active poll', async ({ pollsApi, polls, eventId }) => {
    const poll = await polls.create({ question: 'Best look?', options: ['Red', 'Blue'], start: true });

    const response = await pollsApi.close(poll.id);

    expect(response.status()).toBe(200);
    expect(PollEnvelopeSchema.parse(await response.json()).poll).toMatchObject({ id: poll.id, status: 'closed' });
    // Side effect: the event no longer has an active poll.
    const { polls: listed } = PollListSchema.parse(await (await pollsApi.list(eventId)).json());
    expect(listed.map((p) => ({ id: p.id, status: p.status }))).toEqual([{ id: poll.id, status: 'closed' }]);
  });
});

test.describe('Polls API as viewer', { tag: '@api' }, () => {
  test.use({ storageState: storageState.viewer });

  test('rejects creating a poll with 403', async ({ pollsApi, eventId }) => {
    const response = await pollsApi.create({ eventId, question: 'Sneaky poll?', options: ['Yes', 'No'] });

    expect(response.status()).toBe(403);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Admin role required' });
  });

  // Arrange as admin through the `polls` fixture, act as viewer through `pollsApi`.
  test('records a vote and the results reflect it', async ({ pollsApi, polls }) => {
    const poll = await polls.create({ question: 'Best look?', options: ['Red', 'Blue'], start: true });

    const response = await pollsApi.vote(poll.id, 'Red');

    expect(response.status()).toBe(201);
    expect(ResultsSchema.parse(await response.json())).toMatchObject({
      pollId: poll.id,
      totalVotes: 1,
      results: [{ option: 'Red', votes: 1 }, { option: 'Blue', votes: 0 }],
    });
    // Side effect: a follow-up read proves the vote was stored, not just counted in the response.
    const read = await pollsApi.results(poll.id);
    expect(read.status()).toBe(200);
    expect(ResultsSchema.parse(await read.json())).toMatchObject({
      totalVotes: 1,
      results: [{ option: 'Red', votes: 1 }, { option: 'Blue', votes: 0 }],
    });
  });

  test('rejects a second vote from the same user with 409', async ({ pollsApi, polls }) => {
    const poll = await polls.create({ question: 'Best look?', options: ['Red', 'Blue'], start: true });
    expect((await pollsApi.vote(poll.id, 'Red')).status(), 'first vote should be accepted').toBe(201);

    const response = await pollsApi.vote(poll.id, 'Blue');

    expect(response.status()).toBe(409);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'You have already voted in this poll' });
  });

  test('rejects a vote on a poll that is not active with 409', async ({ pollsApi, polls }) => {
    const draft = await polls.create({ question: 'Best look?', options: ['Red', 'Blue'] });

    const response = await pollsApi.vote(draft.id, 'Red');

    expect(response.status()).toBe(409);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Poll is not active' });
  });

  test('rejects a vote for an option the poll does not have with 400', async ({ pollsApi, polls }) => {
    const poll = await polls.create({ question: 'Best look?', options: ['Red', 'Blue'], start: true });

    const response = await pollsApi.vote(poll.id, 'Green');

    expect(response.status()).toBe(400);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Option "Green" does not exist in this poll' });
  });
});

test.describe('Polls API without a session', { tag: '@api' }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('rejects listing polls with 401', async ({ pollsApi, eventId }) => {
    const response = await pollsApi.list(eventId);

    expect(response.status()).toBe(401);
    expect(ErrorSchema.parse(await response.json())).toEqual({ error: 'Not authenticated' });
  });
});
