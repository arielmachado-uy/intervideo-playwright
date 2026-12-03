import { test as setup, expect } from '@playwright/test';
import { users, storageState } from './support/env';

// Viewer: log in through the real UI. This also acts as a smoke check of the login form.
setup('authenticate viewer via UI', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(users.viewer.email);
  await page.getByLabel('Password').fill(users.viewer.password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  // Waiting for the redirect guarantees the session cookie is already set.
  await expect(page).toHaveURL('/watch/demo');
  await page.context().storageState({ path: storageState.viewer });
});

// Admin: log in through the API. Faster and independent of the UI.
setup('authenticate admin via API', async ({ request }) => {
  const response = await request.post('/api/login', { data: users.admin });
  await expect(response).toBeOK();
  await request.storageState({ path: storageState.admin });
});
