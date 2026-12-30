import { defineConfig, devices } from '@playwright/test'

// End-to-end tests drive the real app in Chromium against the Vite dev server.
// The server always starts with a placeholder Supabase config (never real keys),
// so the app behaves as a configured-but-unreachable backend. Every request to
// supabase.co is intercepted and recorded by the fixtures in e2e/fixtures.ts.
const PORT = Number(process.env.E2E_PORT ?? 5174)

// Live mode (npm run e2e:live) points the dev server at a LOCAL Supabase stack.
// The URL must be a loopback address; anything else falls back to the placeholder.
const liveUrl = process.env.E2E_LIVE === '1' ? process.env.E2E_SUPABASE_URL : undefined
const liveIsLocal = liveUrl ? ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(liveUrl).hostname) : false
if (process.env.E2E_LIVE === '1' && !liveIsLocal) {
  throw new Error('E2E_LIVE needs E2E_SUPABASE_URL set to a local (loopback) Supabase stack.')
}

// Phone projects (T-312): the specs that make sense on a phone, plus device-screen.phone.ts.
// Most of these specs set their own window size, which replaces the device's screen size. The
// device's engine, touch, mobile mode, pixel density and user agent still apply.
const PHONE_SPECS = /(battlemap-phone|battlemap-landscape|run-map-phone|safe-area|landscape-shell|landscape-campaign|player-landscape|player-notes-capture|player-notebook|token-card-in-view|campaign-pins|campaign-shell|campaign-cover-menu|demo-controls-phone|phone-sign-in|phone-menu)\.spec\.ts|device-screen\.phone\.ts/
// Desktop, tablet and logic-only cases inside those specs carry this tag.
const NOT_PHONE = /@not-phone/

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Playwright's default is half the CPU threads (12 on the owner's PC), which ran it
  // out of memory. `--workers=N` on the command line still overrides this.
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /(editor-webkit-race|overview-edit-drag-webkit)\.spec\.ts/ },
    // Safari's engine: one race that Chromium never shows (T-71, e2e/editor-webkit-race.spec.ts) and
    // the core of Overview pointer drag (T-90, e2e/overview-edit-drag-webkit.spec.ts).
    // Needs `npx playwright install webkit` once per Playwright version.
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /(map-pings|editor-webkit-race|overview-edit-drag-webkit|battlemap-undo|battlemap-phone|battlemap-landscape|run-map-phone|run-desktop|run-initiative|run-panel-tools|safe-area|landscape-shell|landscape-campaign|player-landscape|chunk-retry|daily-duel|player-notes-capture|player-notebook|blank-drafts|token-card-in-view|sanitize-html|shared-html-xss|backup-reminder|token-labels|demo-hidden-enemies)\.spec\.ts/ },
    { name: 'iphone', use: { ...devices['iPhone 14'] }, testMatch: PHONE_SPECS, grepInvert: NOT_PHONE },
    { name: 'android', use: { ...devices['Pixel 7'] }, testMatch: PHONE_SPECS, grepInvert: NOT_PHONE },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never reuse a running server: it could be started with real Supabase keys.
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: liveIsLocal ? liveUrl! : 'https://e2e-placeholder.supabase.co',
      VITE_SUPABASE_ANON_KEY: liveIsLocal ? (process.env.E2E_SUPABASE_ANON_KEY ?? '') : 'e2e-placeholder-anon-key',
      // A made-up Discord application ID, so the invite button shows (T-304).
      VITE_DISCORD_BOT_ID: '123456789012345678',
    },
  },
})
