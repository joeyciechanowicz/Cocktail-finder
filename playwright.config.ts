import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end and accessibility tests (tests/e2e). They run against the production build served by
 * `astro preview` under the GitHub Pages sub-path, the stricter of the two hosting layouts, so any link
 * or fetch that ignores the base path fails here.
 *
 * Locally the web server builds first; in CI the workflow has already built with the same BASE_PATH.
 */
const BASE_PATH = process.env.BASE_PATH ?? '/Cocktail-finder';
const PORT = Number(process.env.PORT ?? 4321);
const baseURL = `http://localhost:${PORT}${BASE_PATH.replace(/\/+$/, '')}/`;
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    trace: CI ? 'on-first-retry' : 'off',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // --ignore-lock keeps `astro preview` in the foreground (it backgrounds itself when it detects a coding agent).
    command: `${CI ? '' : 'npm run build && '}npm run preview -- --port ${PORT} --ignore-lock`,
    url: baseURL,
    env: { BASE_PATH, ASTRO_TELEMETRY_DISABLED: '1' },
    reuseExistingServer: !CI,
    timeout: 180_000,
  },
});
