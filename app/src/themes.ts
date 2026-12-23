export interface Theme {
  name: string
  dark: boolean
  /** Behind everything: sidebar and toolbar. */
  desk: string
  /** The card that holds the files. */
  sheet: string
  /** Menus, dialogs and buttons. */
  raised: string
  ink: string
  muted: string
  line: string
  hover: string
  chosen: string
  accent: string
  /** The accent as an icon or text on the desk. */
  tint: string
}

export const THEMES = {
  snow: {
    name: 'Snow', dark: false, desk: '#ececef', sheet: '#ffffff', raised: '#ffffff', ink: '#1d1d1f', muted: '#626268',
    line: '#dcdce0', hover: '#e2e2e6', chosen: '#d4d4d9', accent: '#0a64d6', tint: '#0a64d6',
  },
  paper: {
    name: 'Paper', dark: false, desk: '#e9e4d8', sheet: '#fbf8f0', raised: '#fffdf7', ink: '#2b261d', muted: '#5f5646',
    line: '#dad3c3', hover: '#dfd9ca', chosen: '#d3cbb8', accent: '#9a4a16', tint: '#8f4413',
  },
  graphite: {
    name: 'Graphite', dark: true, desk: '#29292c', sheet: '#1b1b1d', raised: '#38383c', ink: '#f2f2f4', muted: '#a6a6ad',
    line: '#3c3c41', hover: '#37373b', chosen: '#48484e', accent: '#0a64d6', tint: '#5cb0ff',
  },
  midnight: {
    name: 'Midnight', dark: true, desk: '#161d30', sheet: '#0d1220', raised: '#232c45', ink: '#e9eefc', muted: '#98a5c5',
    line: '#29334f', hover: '#212a43', chosen: '#303c5e', accent: '#4a5fd6', tint: '#93a6ff',
  },
  kaiju: {
    name: 'Kaiju', dark: true, desk: '#1a1616', sheet: '#0e0c0c', raised: '#2c2424', ink: '#f6efee', muted: '#b3a3a1',
    line: '#372d2c', hover: '#2a2221', chosen: '#42302f', accent: '#c4162c', tint: '#ff7a80',
  },
} satisfies Record<string, Theme>

export type ThemeName = keyof typeof THEMES

/** White text sits on these, and `light` and `dark` are for icons on the desk. */
export const ACCENTS = {
  blue: { accent: '#0a64d6', light: '#0a64d6', dark: '#5cb0ff' },
  purple: { accent: '#7c3fc4', light: '#7434bd', dark: '#c79bff' },
  pink: { accent: '#c22a6b', light: '#b3215f', dark: '#ff92bd' },
  red: { accent: '#c4242b', light: '#b81f26', dark: '#ff8a85' },
  orange: { accent: '#b3500b', light: '#994306', dark: '#ffab62' },
  green: { accent: '#1b7a3d', light: '#166a34', dark: '#6fd48f' },
  grey: { accent: '#62626a', light: '#55555c', dark: '#bcbcc4' },
}

export type AccentName = keyof typeof ACCENTS

export function applyTheme(choice: ThemeName | 'auto', accent: AccentName | 'theme', systemIsDark: boolean) {
  const theme: Theme = THEMES[choice === 'auto' ? (systemIsDark ? 'graphite' : 'snow') : choice]
  const root = document.documentElement
  root.style.colorScheme = theme.dark ? 'dark' : 'light'
  root.dataset.dark = String(theme.dark)
  for (const key of ['desk', 'sheet', 'raised', 'ink', 'muted', 'line', 'hover', 'chosen'] as const) root.style.setProperty(`--${key}`, theme[key])
  const own = accent === 'theme' ? null : ACCENTS[accent]
  root.style.setProperty('--accent', own ? own.accent : theme.accent)
  root.style.setProperty('--tint', own ? (theme.dark ? own.dark : own.light) : theme.tint)
}
