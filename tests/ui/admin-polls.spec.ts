import { test, expect } from '../fixtures';
import { storageState } from '../support/env';

test.use({ storageState: storageState.admin });

test.describe('Admin polls', () => {
  // `polls` isn't called here: requesting it is enough to get its teardown, which deletes the poll created via the UI.
  test('creates a poll with three options through the form', async ({ adminPage, polls, eventId }) => {
    const question = `Which song opens the show? [${eventId}]`;
    await adminPage.goto();

    await adminPage.createPoll(eventId, question, ['Intro', 'Anthem', 'Encore']);

    const row = adminPage.pollRow(question);
    await expect(row).toBeVisible();
    await expect(row.getByText('draft', { exact: true })).toBeVisible();
  });

  test('starts a draft poll from the list', async ({ adminPage, polls, eventId }) => {
    // Data comes from the API; only the "Start" interaction is under test.
    const { question } = await polls.create({ question: `Best stage outfit? [${eventId}]`, options: ['Red', 'Blue'] });
    await adminPage.goto();

    // The list may contain polls from other tests running in parallel:
    // filter the row by its content, then chain into its button.
    const row = adminPage.pollRow(question);
    await row.getByRole('button', { name: 'Start' }).click();

    await expect(row.getByText('active', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Start' })).toBeDisabled();
    await expect(row.getByRole('button', { name: 'Close' })).toBeEnabled();
  });

  test('shows a validation error when the question is empty', async ({ adminPage }) => {
    await adminPage.goto();

    await adminPage.createButton.click();

    // Scope the alert to the form: the page has another alert slot for the list.
    await expect(adminPage.createForm.getByRole('alert')).toHaveText('Question is required');
  });
});
