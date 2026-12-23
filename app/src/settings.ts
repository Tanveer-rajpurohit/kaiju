import { useSyncExternalStore } from 'react'
import type { Order } from './api'
import type { AccentName, ThemeName } from './themes'

export type View = 'icons' | 'list' | 'columns' | 'gallery'
export interface Look { view: View; order: Order }

export interface Settings {
  theme: ThemeName | 'auto'
  accent: AccentName | 'theme'
  /** Documents only. Apps and shortcuts always show their own icon. */
  icons: 'kaiju' | 'system'
  iconSize: number
  view: View
  foldersFirst: boolean
  hidden: boolean
  folderSizes: boolean
  details: boolean
  start: 'home' | 'folder'
  pins: { name: string; path: string }[]
  recent: { name: string; path: string }[]
  /** How each folder was last shown, newest last. */
  looks: [path: string, look: Look][]
}

const KEY = 'kaiju.settings'
const LOOKS_KEPT = 300
const isMac = navigator.platform.startsWith('Mac')
const DEFAULTS: Settings = {
  theme: 'auto', accent: 'theme', icons: 'kaiju', iconSize: 72, view: 'icons', foldersFirst: !isMac, hidden: false,
  folderSizes: false, details: true, start: 'home', pins: [], recent: [], looks: [],
}

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

let now = load()
const listeners = new Set<() => void>()

export function change(next: Partial<Settings>) {
  now = { ...now, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(now))
  } catch {
    // Storage is full or off. The choice still holds until the window closes.
  }
  listeners.forEach((listener) => listener())
}

export const settings = () => now

export const useSettings = () => useSyncExternalStore((listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}, settings)

export function rememberLook(path: string, look: Look) {
  change({ looks: [...now.looks.filter(([known]) => known !== path), [path, look] as [string, Look]].slice(-LOOKS_KEPT) })
}

export function visited(name: string, path: string) {
  if (now.recent[0]?.path !== path) change({ recent: [{ name, path }, ...now.recent.filter((one) => one.path !== path)].slice(0, 8) })
}

export function togglePin(name: string, path: string) {
  const pinned = now.pins.some((pin) => pin.path === path)
  change({ pins: pinned ? now.pins.filter((pin) => pin.path !== path) : [...now.pins, { name, path }] })
}
