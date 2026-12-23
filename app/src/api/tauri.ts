import { Channel, invoke } from '@tauri-apps/api/core'
import type { Api } from './types'

function channel<T>(onMessage: (message: T) => void) {
  const channel = new Channel<T>()
  channel.onmessage = onMessage
  return channel
}

export const tauriApi: Api = {
  places: () => invoke('places'),
  firstRows: (folder, hidden, order) => invoke('first_rows', { folder, hidden, order }),
  openFolder: (pane, folder, hidden, order) => invoke('open_folder', { pane, folder, hidden, order }),
  rows: (pane, start, count) => invoke('rows', { pane, start, count }),
  paths: (pane, start, count) => invoke('paths', { pane, start, count }),
  newFolder: (folder, name) => invoke('new_folder', { folder, name }),
  rename: (item, name) => invoke('rename', { item, name }),
  duplicate: (items) => invoke('duplicate', { items }),
  remove: (items) => invoke('delete', { items }),
  transfer: (job, items, folder, moving, clash, onBytes) =>
    invoke('transfer', { job, items, folder, moving, clash, progress: channel(onBytes) }),
  undo: () => invoke('undo'),
  cancel: (job) => invoke('cancel', { job }),
  search: (folder, words, hidden, onRows) => invoke('search', { folder, words, hidden, results: channel(onRows) }),
  openItem: (item) => invoke('open_item', { item }),
  scan: (folder, onCount) => invoke('scan', { folder, progress: channel(onCount) }),
  children: (folder) => invoke('children', { folder }),
  clear: (folder) => invoke('clear', { folder }),
}
