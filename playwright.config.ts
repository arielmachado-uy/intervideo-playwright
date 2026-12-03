import { defineConfig, devices } from '@playwright/test';
import { storageState } from './tests/support/env'; // also loads .env

const PORT = Number(process.env.PORT ?? 3000);
const BASE_URL = `http://localhost:${PORT}`;
const isCI = !!process.env.CI;
// Firefox and WebKit are opt-in: ALL_BROWSERS=1 npx playwright test
const allBrowsers = !!process.env.ALL_BROWSERS;
// Drills are opt-in so a half-done exercise never breaks the main suite: npm run drill
const drills = !!process.env.DRILLS;
// With BUGS set we must start our own server: reusing a healthy one would silently ignore BUGS.
const reuseExistingServer = !isCI && !process.env.BUGS;
// API specs run only in the browserless `api` project; every browser project must skip them.
const API_SPECS = /api\/.*\.spec\.ts/;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  // In CI, 'github' adds failure annotations inline on the pull request.
  reporter: isCI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // testIdAttribute: default 'data-testid'
  },

  webServer: {
    command: 'npm run app',
    url: `${BASE_URL}/login`,
    reuseExistingServer,
    stdout: 'pipe',
    timeout: 30_000,
  },

  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },
    {
      // API tests use only the `request` fixture: no browser is launched. Role is set per describe.
      name: 'api',
      testMatch: API_SPECS,
      dependencies: ['setup'],
    },
    {
      name: 'chromium',
      testIgnore: API_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        storageState: storageState.viewer,
      },
      dependencies: ['setup'],
    },
    ...(allBrowsers
      ? [
          {
            name: 'firefox',
            testIgnore: API_SPECS,
            use: { ...devices['Desktop Firefox'], storageState: storageState.viewer },
            dependencies: ['setup'],
          },
          {
            name: 'webkit',
            testIgnore: API_SPECS,
            use: { ...devices['Desktop Safari'], storageState: storageState.viewer },
            dependencies: ['setup'],
          },
        ]
      : []),
    ...(drills
      ? [
          {
            name: 'drills',
            testDir: './drills',
            use: { ...devices['Desktop Chrome'], channel: 'chrome' as const, storageState: storageState.viewer },
            dependencies: ['setup'],
          },
        ]
      : []),
  ],
});
