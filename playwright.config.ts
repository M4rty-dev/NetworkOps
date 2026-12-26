import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, fullyParallel: true, workers: 2, reporter: 'line',
  use: { baseURL: 'http://localhost:4179', viewport: { width: 1600, height: 900 }, launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {} },
  webServer: { command: 'VITE_TEST=1 npx vite build --outDir dist-test && npx vite preview --outDir dist-test --port 4179', url: 'http://localhost:4179', reuseExistingServer: !process.env.CI },
})
