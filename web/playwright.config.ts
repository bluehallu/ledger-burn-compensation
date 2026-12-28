import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: process.env.PANEL_URL || 'http://127.0.0.1:5173',
    channel: process.env.CI ? undefined : 'chrome',
  },
  webServer: process.env.PANEL_URL ? undefined : {
    command: 'npx vite preview --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
})
