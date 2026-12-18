import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1,
  outputDir: '.next/test-results', reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3100', headless: true, channel: 'msedge', reducedMotion: 'reduce', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node ../api/node_modules/tsx/dist/cli.mjs tests/browser/live-api.cjs', url: 'http://localhost:4000/api/v1/health', reuseExistingServer: false, timeout: 60000 },
    { command: 'node node_modules/next/dist/bin/next start -p 3100 -H 127.0.0.1', url: 'http://127.0.0.1:3100/dang-nhap', reuseExistingServer: false, timeout: 60000 },
  ],
});
