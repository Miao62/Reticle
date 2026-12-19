import { defineConfig } from 'vitest/config'
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 2000000, chunkSizeWarningLimit: 1600, cssCodeSplit: false },
  test: { pool: 'threads', include: ['tests/**/*.test.ts'], environment: 'node' }
})
