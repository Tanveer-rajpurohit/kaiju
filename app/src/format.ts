const UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB']

/** 1024 per step, the same as Windows shows, so the numbers match what people see elsewhere. */
export function size(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  // 1023.96 KB would round up to "1,024 KB".
  if (unit > 0 && unit < UNITS.length - 1 && value >= 1023.5) {
    value /= 1024
    unit++
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${value.toLocaleString('en', { maximumFractionDigits: digits })} ${bytes === 1 ? 'byte' : UNITS[unit]}`
}

const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function date(ms: number, now = Date.now()): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  if (ms >= midnight && ms <= now) return `Today, ${time.format(ms)}`
  if (ms < midnight && ms >= new Date(midnight).setDate(new Date(midnight).getDate() - 1)) return `Yesterday, ${time.format(ms)}`
  return day.format(ms)
}

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`

/** The part of a name to select when renaming: `photo` in `photo.jpg`, all of `.env`. */
export function stemLength(name: string, isFolder: boolean): number {
  const dot = name.lastIndexOf('.')
  return isFolder || dot <= 0 ? name.length : dot
}
