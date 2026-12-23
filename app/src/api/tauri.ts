import { Channel, convertFileSrc, invoke } from '@tauri-apps/api/core'
import type { Api } from './types'

function channel<T>(onMessage: (message: T) => void) {
  const channel = new Channel<T>()
  channel.onmessage = onMessage
  return channel
}

const pictures = convertFileSrc('', 'kaiju')

export const tauriApi: Api = {
  hasIcons: navigator.userAgent.includes('Windows'),
  picture: (kind, path, size, version) => `${pictures}${kind}/${encodeURIComponent(path)}?v=${version ?? 0}&size=${size}`,
  about: (item) => invoke('about', { item }),
  text: (item) => invoke('text', { item }),
  folderSize: (folder, job) => invoke('folder_size', { folder, job }),
  jump: (pane, start, text) => invoke('jump', { pane, start, text }),
  project: (folder) => invoke('project', { folder }),
  findProjects: (roots, onFound) => invoke('find_projects', { roots, found: channel(onFound) }),
  tools: () => invoke('tools'),
  openIn: (tool, folder) => invoke('open_in', { tool, folder }),
  apps: (onFound) => invoke('apps', { found: channel(onFound) }),
  manageApps: () => invoke('manage_apps'),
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
