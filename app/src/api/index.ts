import { isTauri } from '@tauri-apps/api/core'
import type { Api } from './types'

export * from './types'

export let api: Api

export async function connect() {
  if (import.meta.env.DEV && !isTauri()) api = (await import('./fake')).fakeApi
  else api = (await import('./tauri')).tauriApi
}
