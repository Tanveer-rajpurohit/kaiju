// A small made-up computer for browser tests. It is left out of the real app.
import type { Api, Failure, Folder, Importance, Measured, Order, Outcome, Project, Row, SpaceItem } from './types'

interface Item { size: number | null; modified: number }

const HOME = '/Users/me'
const MB = 1024 ** 2
const items = new Map<string, Item>()
const opened: string[] = []
const history: Map<string, Item>[] = []
const listings = new Map<string, Row[]>()

const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
const join = (folder: string, name: string) => (folder === '/' ? `/${name}` : `${folder}/${name}`)
const inside = (path: string, folder: string) => path.startsWith(folder === '/' ? '/' : `${folder}/`)

function add(path: string, size: number | null = null) {
  if (path === '/' || items.has(path)) return
  add(parentOf(path))
  items.set(path, { size, modified: Date.UTC(2026, 11, 1, 9, items.size % 60) })
}

for (const name of ['Desktop', 'Documents', 'Downloads', 'Pictures']) add(`${HOME}/${name}`)
add(`${HOME}/Documents/Empty`)
add(`${HOME}/Documents/Trips/Lisbon.txt`, 2_048)
add(`${HOME}/Documents/budget 2.xlsx`, 18_400)
add(`${HOME}/Documents/budget 10.xlsx`, 21_900)
add(`${HOME}/Documents/notes.txt`, 640)
add(`${HOME}/Documents/.secret`, 12)
add(`${HOME}/Downloads/notes.txt`, 99)
add(`${HOME}/Downloads/film.mp4`, 734 * MB)
for (const name of [
  'invoice.pdf', 'letter.docx', 'budget.xlsx', 'pitch.pptx', 'photo.jpg', 'song.mp3', 'backup.zip', 'server.rs', 'setup.exe', 'Inter.ttf',
  'data.xyz', 'README',
]) add(`${HOME}/Downloads/${name}`, 48_000)
add(`${HOME}/Library/Caches/browser/data.bin`, 2_100 * MB)
add(`${HOME}/.models/large.bin`, 5_200 * MB)
add(`${HOME}/Locked`)
add(`${HOME}/Code/website/readme.md`, 220)
add(`${HOME}/Code/website/server.rs`, 180)
const PROJECTS: Project[] = [
  { path: `${HOME}/Code/website`, name: 'website', language: 'Rust', branch: 'main', edited: 3, last_used: Date.UTC(2026, 11, 20) },
]
add('/System/kernel.bin', 3_000 * MB)
if (location.search.includes('huge')) {
  for (let n = 0; n < 100_000; n++) items.set(`${HOME}/Desktop/file ${n}.txt`, { size: n, modified: 0 })
}

/** Tests can ask for a slow drive, or for a film that another app has open once. */
const slow = location.search.includes('slow')
let busy = location.search.includes('busy')

const fail = (kind: Failure['kind'], message: string): never => {
  throw { kind, message } satisfies Failure
}
const children = (folder: string) => [...items].filter(([path]) => parentOf(path) === folder && path !== '/')
const row = ([path, item]: [string, Item]): Row => ({
  path, name: nameOf(path), kind: item.size === null ? 'folder' : 'file', size: item.size,
  modified: item.modified, hidden: nameOf(path).startsWith('.'),
})

function compare(order: Order) {
  const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  return (a: Row, b: Row) => {
    if (order.foldersFirst && a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
    const by = order.by === 'size' ? (a.size ?? -1) - (b.size ?? -1)
      : order.by === 'modified' ? (a.modified ?? 0) - (b.modified ?? 0)
        : 0
    return (by || names.compare(a.name, b.name)) * (order.descending ? -1 : 1)
  }
}

function remember() {
  history.push(new Map(items))
}

function relocate(from: string, to: string, moving: boolean) {
  for (const [path, item] of [...items]) {
    if (path === from || inside(path, from)) {
      items.set(to + path.slice(from.length), { ...item })
      if (moving) items.delete(path)
    }
  }
}

function free(path: string, word = '') {
  const name = nameOf(path)
  const dot = items.get(path)?.size === null ? -1 : name.lastIndexOf('.')
  const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let n = word ? 1 : 2; ; n++) {
    const next = join(parentOf(path), `${stem}${word}${n > 1 ? ` ${n}` : ''}${end}`)
    if (!items.has(next)) return next
  }
}

function space(path: string): SpaceItem {
  const files = items.get(path)?.size != null ? [items.get(path)!.size!] : [...items].flatMap(([at, item]) => (inside(at, path) && item.size !== null ? [item.size] : []))
  const label = (importance: Importance, reason: string) => ({ importance, reason })
  return {
    path, name: nameOf(path) || '/', size: files.reduce((sum, size) => sum + size, 0), files: files.length,
    isFolder: items.get(path)?.size == null,
    ...(path.includes('/Library/Caches/') ? label('safeToClear', 'Cache of an app. The app makes it again when needed.')
      : path.startsWith('/System') || path === '/' ? label('keep', 'Your system or installed apps need this.')
        : label('yourChoice', 'Your own files.')),
  }
}

function measure(path: string): Measured {
  return {
    ...space(path), unreadable: path === '/' ? 2 : 0, unread: path === '/' ? [`${HOME}/Locked`, '/System/private'] : [],
    items: children(path).map(([at]) => space(at)).filter((item) => item.size >= MB).sort((a, b) => b.size - a.size),
  }
}

const PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#f9b27c"/><stop offset="1" stop-color="#5d74c9"/></linearGradient></defs><rect width="800" height="500" fill="url(#a)"/><circle cx="560" cy="210" r="54" fill="#fff1d6"/><path d="M0 390 180 240 330 370 480 260 800 430V500H0Z" fill="#26304f"/></svg>')}`
const TEXTS: Record<string, string> = {
  'notes.txt': 'Buy milk\nCall the bank',
  'readme.md': '# Trip plan\n\nBring **two** bags.\n\n- Tickets\n- Passport\n\n```\npnpm dev\n```\n\n<img src=x onerror=alert(1)>',
  'server.rs': 'fn main() {\n    // Start here\n    let port = 8080;\n    println!("on {port}");\n}',
}

export const fakeApi: Api = {
  hasIcons: false,
  picture: () => PHOTO,
  async about(item) {
    const found = items.get(item) ?? fail('missing', `${item}: This item does not exist.`)
    return {
      size: found.size ?? 0, created: found.modified - 86_400_000, modified: found.modified, locked: false,
      pixels: item.endsWith('.jpg') ? [800, 500] : null, items: found.size === null ? children(item).length : null,
    }
  },
  async text(item) {
    const text = TEXTS[nameOf(item)]
    return text === undefined ? null : { text, cut: false }
  },
  folderSize: async (folder) => space(folder).size,
  async jump(pane, start, text) {
    const rows = listings.get(pane) ?? []
    for (let n = 0; n < rows.length; n++) if (rows[(start + n) % rows.length]!.name.toLowerCase().startsWith(text.toLowerCase())) return (start + n) % rows.length
    return null
  },
  project: async (folder) => PROJECTS.find((one) => one.path === folder) ?? null,
  async findProjects(_roots, onFound) {
    PROJECTS.forEach(onFound)
  },
  tools: async () => ({ editor: 'VS Code' }),
  async openIn(tool, folder) {
    document.documentElement.dataset.opened = `${tool} ${folder}`
  },
  async apps(onFound) {
    onFound({ name: 'Notes', maker: 'Small Studio', path: '/System', icon: null, size: 90 * MB, data: 12 * MB, data_path: HOME, guessed: false, unreadable: 0, importance: 'yourChoice', reason: 'An app. Remove it if you no longer use it.' })
    onFound({ name: 'Video Runtime', maker: 'Big Studio', path: '/System', icon: null, size: 40 * MB, data: 0, data_path: null, guessed: false, unreadable: 0, importance: 'keep', reason: 'Other apps or your hardware need it.' })
    onFound({ name: 'Movie Maker', maker: 'Big Studio', path: '/System', icon: null, size: 2_400 * MB, data: 3_100 * MB, data_path: HOME, guessed: false, unreadable: 0, importance: 'yourChoice', reason: 'An app. Remove it if you no longer use it.' })
  },
  async manageApps() {
    document.documentElement.dataset.opened = 'manage apps'
  },
  async places() {
    const place = (icon: 'home' | 'desktop' | 'documents' | 'downloads' | 'pictures', path: string) => ({ icon, name: nameOf(path), path })
    return {
      home: HOME,
      favourites: [
        place('home', HOME), place('desktop', `${HOME}/Desktop`), place('documents', `${HOME}/Documents`),
        place('downloads', `${HOME}/Downloads`), place('pictures', `${HOME}/Pictures`),
      ],
      drives: [{ name: 'Computer', path: '/', total: 200 * 1024 ** 3, free: 27 * 1024 ** 3 }],
    }
  },
  async firstRows() {
    return null
  },
  async openFolder(pane, folder, hidden, order): Promise<Folder> {
    if (folder !== '/' && items.get(folder)?.size !== null) fail('missing', `${folder}: This folder does not exist.`)
    if (slow && folder.endsWith('/Downloads')) await new Promise((done) => setTimeout(done, 2_500))
    if (folder.endsWith('/Locked')) fail('noPermission', `${folder}: Access is denied.`)
    const rows = children(folder).map(row).filter((one) => hidden || !one.hidden).sort(compare(order))
    listings.set(pane, rows)
    const parts = folder.split('/').filter(Boolean)
    return {
      path: folder, name: nameOf(folder) || '/', parent: folder === '/' ? null : parentOf(folder),
      trail: [{ name: '/', path: '/' }, ...parts.map((name, at) => ({ name, path: `/${parts.slice(0, at + 1).join('/')}` }))],
      total: rows.length, unreadable: 0, rows: rows.slice(0, 200),
    }
  },
  rows: async (pane, start, count) => (listings.get(pane) ?? []).slice(start, start + count),
  paths: async (pane, start, count) => (listings.get(pane) ?? []).slice(start, start + count).map((one) => one.path),
  async newFolder(folder, name) {
    const path = join(folder, name)
    if (items.has(path)) fail('clash', `${path} already exists.`)
    remember()
    add(path)
    return path
  },
  async rename(item, name) {
    const to = join(parentOf(item), name)
    if (items.has(to)) fail('clash', `${to} already exists.`)
    remember()
    relocate(item, to, true)
    return to
  },
  async duplicate(paths) {
    remember()
    const placed = paths.map((path) => {
      const to = free(path, ' copy')
      relocate(path, to, false)
      return to
    })
    return { placed, finished: placed.length, failed: [], cancelled: false }
  },
  async remove(paths) {
    const film = busy && paths.find((path) => nameOf(path) === 'film.mp4')
    if (film) {
      busy = false
      const rest = await fakeApi.remove(paths.filter((path) => path !== film))
      return { ...rest, failed: [{ item: film, kind: 'inUse', message: `${film}: Another app is using this.` }] }
    }
    if (paths.length) remember()
    for (const path of paths) for (const at of [...items.keys()]) if (at === path || inside(at, path)) items.delete(at)
    return { placed: [], finished: paths.length, failed: [], cancelled: false }
  },
  async transfer(_job, paths, folder, moving, clash) {
    if (slow) await new Promise((done) => setTimeout(done, 1_200))
    const outcome: Outcome = { placed: [], finished: 0, failed: [], cancelled: false }
    const before = new Map(items)
    for (const from of paths) {
      let to = join(folder, nameOf(from))
      if (to === from) {
        if (moving) continue
        to = free(from, ' copy')
      } else if (items.has(to)) {
        if (clash === 'ask') {
          outcome.failed.push({ item: from, kind: 'clash', message: `${to} already exists.` })
          continue
        }
        if (clash === 'keepBoth') to = free(to)
      }
      relocate(from, to, moving)
      outcome.placed.push(to)
      outcome.finished++
    }
    if (outcome.finished) history.push(before)
    return outcome
  },
  async undo() {
    const before = history.pop()
    if (!before) return false
    items.clear()
    before.forEach((item, path) => items.set(path, item))
    return true
  },
  async cancel() {},
  async search(folder, words, hidden, onRows) {
    const wanted = words.toLowerCase().split(/\s+/).filter(Boolean)
    const rows = [...items].filter(([path]) => inside(path, folder)).map(row)
      .filter((one) => (hidden || !one.path.includes('/.')) && wanted.every((word) => one.name.toLowerCase().includes(word)))
    onRows(rows)
    return { found: rows.length, unreadable: 0, limited: false, cancelled: false }
  },
  async openItem(item) {
    opened.push(item)
    document.documentElement.dataset.opened = item
  },
  async scan(folder, onCount) {
    onCount({ files: 1, bytes: MB })
    return measure(folder)
  },
  children: async (folder) => measure(folder),
  async clear(folder) {
    if (space(folder).importance !== 'safeToClear') fail('refused', 'This is not on the list of things that are safe to clear.')
    remember()
    const inner = children(folder).map(([path]) => path)
    inner.forEach((path) => relocate(path, '/gone', true))
    items.delete('/gone')
    return { cleared: inner.length, kept: 0 }
  },
}
