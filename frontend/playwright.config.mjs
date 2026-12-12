// End-to-end tests against the production build (`npm run build && next start -p 3100`)
// and the backend with VDA_FAKE_MODEL=1 on :8000. Uses the installed Chrome.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_URL || 'http://127.0.0.1:3100',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  },
});
