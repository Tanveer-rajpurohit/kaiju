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

/** The folders above an item, from the home folder or the drive down. */
export function placeOf(path: string, home: string): string[] {
  const split = (text: string) => text.split(/[\\/]+/).filter(Boolean)
  const parts = split(path).slice(0, -1)
  const base = split(home)
  const inHome = base.length > 0 && base.every((part, at) => part === parts[at])
  return inHome ? ['Home', ...parts.slice(base.length)] : parts.length ? parts : ['Computer']
}

export const folderOf = (path: string) => {
  const cut = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  // `C:\` and `/` keep their last mark.
  return cut <= 2 ? path.slice(0, cut + 1) : path.slice(0, cut)
}

/** Splits a name so the searched words can be marked. */
export function marked(name: string, words: string): { text: string; hit: boolean }[] {
  const wanted = words.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const low = name.toLowerCase()
  // Some letters change length in lower case, and then the places would not match.
  if (!wanted.length || low.length !== name.length) return [{ text: name, hit: false }]
  const hits = new Array<boolean>(name.length).fill(false)
  for (const word of wanted) for (let at = low.indexOf(word); at >= 0; at = low.indexOf(word, at + 1)) hits.fill(true, at, at + word.length)
  const parts: { text: string; hit: boolean }[] = []
  for (let at = 0; at < name.length; at++) {
    const last = parts.at(-1)
    if (last && last.hit === hits[at]) last.text += name[at]
    else parts.push({ text: name[at]!, hit: hits[at]! })
  }
  return parts
}
