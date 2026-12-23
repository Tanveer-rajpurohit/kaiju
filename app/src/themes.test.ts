import { expect, it } from 'vitest'
import { ACCENTS, THEMES, type Theme } from './themes'

function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
function contrast(a: string, b: string) {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

it.each(Object.entries(THEMES) as [string, Theme][])('%s is easy to read', (_, theme) => {
  for (const ground of [theme.desk, theme.sheet, theme.raised, theme.hover]) {
    expect(contrast(theme.ink, ground)).toBeGreaterThan(7)
    expect(contrast(theme.muted, ground)).toBeGreaterThan(4.5)
  }
  expect(contrast(theme.ink, theme.chosen)).toBeGreaterThan(7)
  expect(contrast('#ffffff', theme.accent)).toBeGreaterThan(4.5)
  expect(contrast(theme.tint, theme.chosen)).toBeGreaterThan(3)
  for (const accent of Object.values(ACCENTS)) {
    expect(contrast('#ffffff', accent.accent)).toBeGreaterThan(4.5)
    expect(contrast(theme.dark ? accent.dark : accent.light, theme.chosen)).toBeGreaterThan(3)
  }
})
