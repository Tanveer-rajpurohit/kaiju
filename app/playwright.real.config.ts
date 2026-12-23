import { defineConfig } from '@playwright/test'

// Drives the built Windows app itself, with real files. Run `pnpm tauri build` first, then `pnpm e2e:real`.
export default defineConfig({ testDir: 'e2e-real', workers: 1, timeout: 45_000, expect: { timeout: 10_000 } })
