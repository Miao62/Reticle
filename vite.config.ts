import { defineConfig } from 'vitest/config'
export default defineConfig({
  base: './',
  // WebView2 holds exclusive locks in its disposable test profile.
  server: { watch: { ignored: ['**/artifacts/**', '**/.desktop-build/**', '**/release/**'] } },
  build: { target: 'es2022', assetsInlineLimit: 2000000, chunkSizeWarningLimit: 1600, cssCodeSplit: false },
  test: { pool: 'threads', include: ['tests/**/*.test.ts'], environment: 'node' }
})
