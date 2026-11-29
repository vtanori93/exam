import { defineConfig, devices } from '@playwright/test';

const profiles = {
  chromium: devices['Desktop Chrome'],
  firefox: devices['Desktop Firefox'],
  webkit: devices['Desktop Safari'],
};
const profile = process.env.E2E_BROWSER;
const device = {
  ...(profile === 'firefox' || profile === 'webkit'
    ? profiles[profile]
    : profiles.chromium),
};
Reflect.deleteProperty(device, 'deviceScaleFactor');

export default defineConfig({
  testDir: '../tests/e2e',
  outputDir: '../test-results',
  fullyParallel: false,
  workers: 1,
  snapshotPathTemplate: '{testDir}/../visual-baselines/{arg}{ext}',
  use: {
    serviceWorkers: 'block',
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    ...device,
  },
});
