import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const hardware = process.env.SOFTWARE !== '1'
const executablePath =
  process.env.BROWSER_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
  ].find((s) => existsSync(s))
export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  timeout: hardware ? 180000 : 480000,
  use: {
    baseURL: 'http://127.0.0.1:4179',
    actionTimeout: 15000,
    headless: true,
    launchOptions: {
      executablePath,
      args: [
        '--enable-webgl',
        '--enable-unsafe-swiftshader',
        '--disable-background-timer-throttling',
        ...(!hardware ? ['--use-gl=angle', '--use-angle=swiftshader'] : [])
      ]
    },
    viewport: { width: 640, height: 450 },
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179/bench.html',
    reuseExistingServer: false,
    timeout: 45000
  }
})
