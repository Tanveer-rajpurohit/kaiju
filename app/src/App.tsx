import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, asFailure, opensAsFolder, type OnClash, type Order, type Outcome, type Places, type Row } from './api'
import { count, folderOf, size } from './format'
import { change, rememberLook, togglePin, useSettings, visited, type Look, type View } from './settings'
import { applyTheme } from './themes'
import { Apps } from './ui/Apps'
import { ColumnView } from './ui/Columns'
import { Details } from './ui/Details'
import { Dialog } from './ui/Dialog'
import { ArtColours } from './ui/FileArt'
import { dropTarget, IconView, ListView, Results, type FilesProps } from './ui/Files'
import { GalleryView } from './ui/Gallery'
import { Home } from './ui/Home'
import { Icon, type IconName } from './ui/icons'
import { Menu, type Action } from './ui/Menu'
import { Projects } from './ui/Projects'
import { QuickLook } from './ui/QuickLook'
import { Settings } from './ui/Settings'
import { Sidebar } from './ui/Sidebar'
import { Space } from './ui/Space'
import { WindowButtons } from './ui/WindowButtons'
import { isPage, PAGES, usePane, type History } from './usePane'

const isMac = navigator.platform.startsWith('Mac')
const MOD = isMac ? '⌘' : 'Ctrl+'
const NONE: ReadonlySet<string> = new Set()
const PROBLEMS: Record<string, string> = {
  noPermission: 'You do not have permission to open this folder',
  missing: 'This folder is no longer here',
}
const VIEWS: [View, IconName, string][] = [['icons', 'icons', 'Icons'], ['list', 'list', 'List'], ['columns', 'columns', 'Columns'], ['gallery', 'gallery', 'Gallery']]
const SORTS: [Order['by'], string][] = [['name', 'Name'], ['modified', 'Date modified'], ['size', 'Size'], ['kind', 'Kind']]
const TITLES: Record<string, string> = { [PAGES.home]: 'Home', [PAGES.space]: 'What takes space', [PAGES.projects]: 'Projects', [PAGES.apps]: 'Apps' }

type Side = 0 | 1
interface Tab { id: number; panes: [History, History | null]; side: Side }
interface Clash { items: string[]; folder: string; moving: boolean }
const EMPTY: History = { paths: [], at: -1 }
const at = (path: string): History => ({ paths: [path], at: 0 })
const nameIn = (path: string | null) => (path ? TITLES[path] ?? (path.split(/[\\/]/).filter(Boolean).at(-1) || path) : 'Kaiju')

function useSystemIsDark() {
  const query = useMemo(() => matchMedia('(prefers-color-scheme: dark)'), [])
  const [dark, setDark] = useState(query.matches)
  useEffect(() => {
    const listen = () => setDark(query.matches)
    query.addEventListener('change', listen)
    return () => query.removeEventListener('change', listen)
  }, [query])
  return dark
}

export function App() {
  const settings = useSettings()
  const systemIsDark = useSystemIsDark()
  useMemo(() => applyTheme(settings.theme, settings.accent, systemIsDark), [settings.theme, settings.accent, systemIsDark])

  const [places, setPlaces] = useState<Places | null>(null)
  const [editor, setEditor] = useState<string | null>(null)
  const [tabs, setTabs] = useState<Tab[]>([{ id: 0, panes: [EMPTY, null], side: 0 }])
  const [open, setOpen] = useState(0)
  const [measure, setMeasure] = useState<{ path: string; name: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; actions: Action[] } | null>(null)
  const [clash, setClash] = useState<Clash | null>(null)
  const [renaming, setRenaming] = useState<{ side: Side; path: string } | null>(null)
  const [inUse, setInUse] = useState<{ items: string[]; message: string; again: (items: string[]) => void } | null>(null)
  const [clipboard, setClipboard] = useState<{ items: string[]; moving: boolean } | null>(null)
  const [busy, setBusy] = useState<{ job: string; text: string; bytes: number } | null>(null)
  const [dialog, setDialog] = useState<'settings' | 'go' | null>(null)
  const [looking, setLooking] = useState<DOMRect | 'open' | null>(null)
  const [words, setWords] = useState('')
  const [everywhere, setEverywhere] = useState(false)
  const typed = useRef({ text: '', at: 0 })
  const searchBox = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const nextTab = useRef(1)

  const tab = tabs.find((one) => one.id === open) ?? tabs[0]!
  const setHistory = useCallback((side: Side, update: (old: History) => History) => {
    setTabs((all) => all.map((one) => (one.id === open ? { ...one, panes: one.panes.map((pane, n) => (n === side && pane ? update(pane) : pane)) as Tab['panes'] } : one)))
  }, [open])
  const setLeft = useCallback((update: (old: History) => History) => setHistory(0, update), [setHistory])
  const setRight = useCallback((update: (old: History) => History) => setHistory(1, update), [setHistory])

  const standard = useMemo<Look>(() => ({ view: settings.view, order: { by: 'name', descending: false, foldersFirst: settings.foldersFirst } }), [settings.view, settings.foldersFirst])
  const looks = useMemo(() => new Map(settings.looks), [settings.looks])
  const lookOf = (history: History | null): Look => {
    const found = looks.get(history?.paths[history.at] ?? '')
    return found ?? standard
  }
  const lookLeft = lookOf(tab.panes[0])
  const lookRight = lookOf(tab.panes[1])
  const left = usePane('left', tab.panes[0], setLeft, settings.hidden, useOrder(lookLeft.order, settings.foldersFirst))
  const right = usePane('right', tab.panes[1] ?? EMPTY, setRight, settings.hidden, useOrder(lookRight.order, settings.foldersFirst))
  const side: Side = tab.panes[1] ? tab.side : 0
  const pane = side === 1 ? right : left
  const look = side === 1 ? lookRight : lookLeft
  const setSide = (next: Side) => { if (next !== side) { pane.stopSearch(); setTabs((all) => all.map((one) => (one.id === open ? { ...one, side: next } : one))); setWords('') } }
  const page = isPage(pane.path)

  const loadPlaces = useCallback(() => api.places().then(setPlaces).catch((error) => setNotice(asFailure(error).message)), [])
  useEffect(() => {
    void loadPlaces()
    api.tools().then((tools) => setEditor(tools.editor)).catch(() => {})
  }, [loadPlaces])
  useEffect(() => {
    if (places) setTabs((all) => all.map((one) => (one.panes[0].at < 0 ? { ...one, panes: [at(settings.start === 'home' ? PAGES.home : places.home), null] } : one)))
  }, [places])
  useEffect(() => {
    const folder = pane.folder
    if (!folder?.name || folder.path !== pane.path || !folder.parent) return
    // Folders that are only passed through on the way to another are not worth remembering.
    const timer = setTimeout(() => visited(folder.name, folder.path), 3_000)
    return () => clearTimeout(timer)
  }, [pane.folder, pane.path])
  // A folder keeps the view it was first seen in, also when another one gets a new view.
  useEffect(() => {
    if (pane.path && pane.folder?.path === pane.path && !looks.has(pane.path)) rememberLook(pane.path, look)
  }, [pane.folder, pane.path])

  // Another app may have changed the folder while Kaiju was behind it.
  const refresh = useRef(() => {})
  refresh.current = () => { if (!renaming) { void left.refresh(); void right.refresh() } }
  useEffect(() => {
    const focused = () => refresh.current()
    addEventListener('focus', focused)
    return () => removeEventListener('focus', focused)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 8_000)
    return () => clearTimeout(timer)
  }, [notice])

  const home = places?.home ?? ''
  // Wait for a pause in typing before searching.
  const runSearch = useRef(pane.search)
  runSearch.current = pane.search
  const search = () => runSearch.current(words, everywhere ? home : undefined)
  /** Results change when an action moved or removed one of them. */
  const searchAgain = useRef(async () => {})
  searchAgain.current = async () => { if (pane.results && words) await search() }
  useEffect(() => {
    const timer = setTimeout(() => {
      search().then((summary) => {
        if (summary?.limited) setNotice(`Showing the first ${count(summary.found, 'result')}. Add a word to narrow it down.`)
        else if (summary?.unreadable) setNotice(`${count(summary.unreadable, 'folder')} could not be searched.`)
      }).catch((error) => setNotice(asFailure(error).message))
    }, words ? 200 : 0)
    return () => clearTimeout(timer)
  }, [words, everywhere])

  const focusFiles = () => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.pane.current .files:not(.side .files) [role=listbox]')?.focus())
  const go = (path: string, select?: string) => {
    setWords('')
    setEverywhere(false)
    pane.go(path, select)
  }
  const openRow = (row: Row) => {
    if (opensAsFolder(row)) return go(row.path)
    api.openItem(row.path).catch((error) => setNotice(asFailure(error).message))
  }
  const openTool = (tool: 'editor' | 'terminal', folder: string) => void api.openIn(tool, folder).catch((error) => setNotice(asFailure(error).message))

  const newTab = (path = pane.path ?? PAGES.home) => {
    const id = nextTab.current++
    setTabs((all) => [...all, { id, panes: [at(path), null], side: 0 }])
    setOpen(id)
    setWords('')
  }
  const closeTab = (id: number) => {
    if (tabs.length === 1) return
    const place = tabs.findIndex((one) => one.id === id)
    if (id === open) setOpen(tabs[place + 1]?.id ?? tabs[place - 1]!.id)
    setTabs((all) => all.filter((one) => one.id !== id))
  }
  const split = () => {
    setWords('')
    setTabs((all) => all.map((one) => (one.id !== open ? one
      : one.panes[1] ? { ...one, panes: [one.panes[side]!, null], side: 0 }
        : { ...one, panes: [one.panes[0], at(pane.path ?? PAGES.home)], side: 1 })))
  }
  const setLook = (next: Partial<Look>) => {
    if (!pane.path || page) return
    const whole = { ...look, ...next }
    rememberLook(pane.path, whole)
    // The last view chosen is what new folders start with.
    if (next.view) change({ view: next.view })
  }
  const sortBy = (by: Order['by']) => setLook({ order: { ...look.order, by, descending: look.order.by === by ? !look.order.descending : by === 'modified' || by === 'size' } })
  const zoom = (step: number) => change({ iconSize: Math.max(48, Math.min(192, settings.iconSize + step)) })

  const attempt = async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      setNotice(asFailure(error).message)
    }
    void loadPlaces()
  }
  const report = (outcome: Outcome, did: string) => {
    const first = outcome.failed.find((one) => one.kind !== 'clash' && one.kind !== 'inUse')
    if (first) setNotice(outcome.failed.length > 1 ? `${count(outcome.failed.length, 'item')} failed. ${first.message}` : first.message)
    else if (outcome.cancelled) setNotice(`Stopped. ${count(outcome.finished, 'item')} ${did}.`)
    else if (outcome.finished) setNotice(`${count(outcome.finished, 'item')} ${did}.`)
  }
  /** Reads both panes again, because an action in one can change the other. */
  const refreshAll = async (what?: Parameters<typeof pane.refresh>[0]) => {
    await Promise.all([left.refresh(what), right.refresh(what)])
    await searchAgain.current()
  }
  /** The items an action did not finish. */
  const without = (all: string[], outcome: Outcome) => all.filter((item) => !outcome.failed.some((one) => one.item === item))
  /** Asks about files that another app has open, and tries only those again. */
  const askInUse = (outcome: Outcome, again: (items: string[]) => void) => {
    const open = outcome.failed.filter((one) => one.kind === 'inUse')
    if (open.length) setInUse({ items: open.map((one) => one.item), message: open[0]!.message, again })
  }
  const transfer = (items: string[], folder: string, moving: boolean, onClash: OnClash = 'ask') => attempt(async () => {
    const job = `transfer ${Date.now()}`
    const text = `${moving ? 'Moving' : 'Copying'} ${count(items.length, 'item')}`
    // Quick ones finish before anyone could read this.
    const timer = setTimeout(() => setBusy({ job, text, bytes: 0 }), 300)
    try {
      const outcome = await api.transfer(job, items, folder, moving, onClash, (bytes) => setBusy((now) => (now?.job === job ? { ...now, bytes } : now)))
      const clashes = outcome.failed.filter((one) => one.kind === 'clash').map((one) => one.item)
      if (clashes.length) setClash({ items: clashes, folder, moving })
      report(outcome, moving ? 'moved' : 'copied')
      askInUse(outcome, (left) => void transfer(left, folder, moving, onClash))
      await refreshAll({ made: outcome.placed, folder, gone: moving && !outcome.cancelled ? without(items, outcome) : [] })
    } finally {
      clearTimeout(timer)
      setBusy((now) => (now?.job === job ? null : now))
    }
  })

  const items = [...pane.selected]
  const one = items.length === 1
  const row = pane.selectedRow && pane.selected.has(pane.selectedRow.path) ? pane.selectedRow : undefined
  const here = !!pane.path && !page && !!pane.folder && !pane.results
  const remove = (what: string[]): Promise<void> => attempt(async () => {
    const outcome = await api.remove(what)
    report(outcome, 'moved to the bin')
    askInUse(outcome, (left) => void remove(left))
    await refreshAll({ gone: without(what, outcome) })
  })
  const actions = {
    copy: () => setClipboard({ items, moving: false }),
    cut: () => setClipboard({ items, moving: true }),
    paste: () => {
      if (!clipboard || !pane.path || page) return
      void transfer(clipboard.items, pane.path, clipboard.moving)
      if (clipboard.moving) setClipboard(null)
    },
    duplicate: () => attempt(async () => {
      const outcome = await api.duplicate(items)
      report(outcome, 'duplicated')
      await refreshAll({ made: outcome.placed, folder: pane.path })
    }),
    remove: () => remove(items),
    newFolder: () => attempt(async () => {
      if (!pane.path || page) return
      for (let n = 1; ; n++) {
        try {
          const made = await api.newFolder(pane.path, n === 1 ? 'New folder' : `New folder ${n}`)
          await refreshAll({ made: made ? [made] : [], folder: pane.path })
          return setRenaming(made ? { side, path: made } : null)
        } catch (error) {
          if (asFailure(error).kind !== 'clash') throw error
        }
      }
    }),
    undo: () => attempt(async () => {
      setNotice((await api.undo()) ? 'Undone.' : 'Nothing to undo.')
      await refreshAll()
    }),
    rename: () => one && setRenaming({ side, path: items[0]! }),
    open: () => row && openRow(row),
    look: () => {
      if (!row) return
      setLooking(document.getElementById(`${pane.id}-${pane.active}`)?.querySelector('.art')?.getBoundingClientRect() ?? 'open')
    },
    showPlace: () => row && go(folderOf(row.path), row.path),
  }
  const saveName = (target: Row, name: string) => attempt(async () => {
    const made = await api.rename(target.path, name)
    await refreshAll({ made: made ? [made] : [], folder: folderOf(target.path), gone: [target.path] })
  })

  // Built when the menu opens, from the selection at that moment.
  const openMenu = useRef((_: { x: number; y: number }) => {})
  openMenu.current = (place) => {
    const folder = row && opensAsFolder(row) ? row : null
    const pinned = folder && settings.pins.some((pin) => pin.path === folder.path)
    const list: (Action | false)[] = items.length ? [
      { label: 'Open', keys: isMac ? '⌘↓' : 'Enter', run: actions.open, disabled: !one },
      !!folder && { label: 'Open in new tab', run: () => newTab(folder.path) },
      !!pane.results && { label: 'Show in its folder', run: actions.showPlace, disabled: !one },
      { label: 'Quick look', keys: 'Space', run: actions.look, disabled: !one },
      !!folder && !!editor && { label: `Open in ${editor}`, run: () => openTool('editor', folder.path), group: true },
      !!folder && { label: 'Open in Terminal', run: () => openTool('terminal', folder.path), group: !editor },
      { label: 'Rename', keys: isMac ? 'Return' : 'F2', run: actions.rename, disabled: !one, group: true },
      { label: 'Duplicate', keys: `${MOD}D`, run: actions.duplicate, disabled: !here },
      { label: 'Copy', keys: `${MOD}C`, run: actions.copy },
      { label: 'Cut', keys: `${MOD}X`, run: actions.cut },
      { label: 'Copy path', run: () => void navigator.clipboard.writeText(items.join('\n')).then(() => setNotice('Path copied.')) },
      !!folder && { label: pinned ? 'Remove from sidebar' : 'Add to sidebar', run: () => togglePin(folder.name, folder.path), group: true },
      { label: 'Move to bin', keys: isMac ? '⌘⌫' : 'Delete', run: actions.remove, group: true },
    ] : [
      { label: 'New folder', keys: isMac ? '⇧⌘N' : 'Ctrl+Shift+N', run: actions.newFolder, disabled: !here },
      { label: 'Paste', keys: `${MOD}V`, run: actions.paste, disabled: !clipboard || !here },
      { label: 'Undo', keys: `${MOD}Z`, run: actions.undo, group: true },
      { label: settings.hidden ? 'Hide hidden files' : 'Show hidden files', keys: isMac ? '⇧⌘.' : 'Ctrl+H', run: () => change({ hidden: !settings.hidden }) },
      { label: 'Open in Terminal', run: () => pane.path && openTool('terminal', pane.path), disabled: !here, group: true },
    ]
    setMenu({ ...place, actions: list.filter((action) => action !== false) })
  }

  // The file may have been removed by another app while it was being looked at.
  useEffect(() => { if (looking && !row) setLooking(null) }, [looking, row])

  const step = (by: number) => pane.pick(Math.max(0, Math.min(pane.total - 1, pane.active + by)), 'one')
  const acrossNow = useRef<[number, number]>([1, 1])
  const onColumnsLeft = useCallback((n: number) => { acrossNow.current[0] = n }, [])
  const onColumnsRight = useCallback((n: number) => { acrossNow.current[1] = n }, [])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement
    const mod = isMac ? event.metaKey : event.ctrlKey
    const key = event.key.toLowerCase()
    const run = (action: () => unknown) => {
      event.preventDefault()
      action()
    }
    if (dialog || clash || inUse || looking) return
    if (mod && key === 'f') return run(() => searchBox.current?.focus())
    if (mod && key === 'l') return run(() => setDialog('go'))
    if (mod && key === 't') return run(() => newTab())
    if (mod && key === 'w') return run(() => closeTab(open))
    if (mod && key === '\\') return run(split)
    if (mod && key === 'i') return run(() => change({ details: !settings.details }))
    if (mod && key === ',') return run(() => setDialog('settings'))
    if (event.ctrlKey && key === 'tab') return run(() => setOpen(tabs[(tabs.indexOf(tab) + (event.shiftKey ? tabs.length - 1 : 1)) % tabs.length]!.id))
    if (key === 'f5' || (mod && key === 'r')) return run(() => refresh.current())
    if (target instanceof HTMLInputElement) return
    if (event.altKey && key === 'arrowleft') return run(pane.back)
    if (event.altKey && key === 'arrowright') return run(pane.forward)
    const up = () => pane.folder?.parent && go(pane.folder.parent, pane.path!)
    if ((event.altKey || (isMac && mod)) && key === 'arrowup') return run(up)
    if (mod && key === 'z') return run(actions.undo)
    if (isMac ? mod && event.shiftKey && key === '.' : mod && key === 'h') return run(() => change({ hidden: !settings.hidden }))
    if (page) return
    if (mod && event.shiftKey && key === 'n') return run(actions.newFolder)
    if (mod && ['1', '2', '3', '4'].includes(key)) return run(() => setLook({ view: VIEWS[Number(key) - 1]![0] }))
    if (mod && (key === '=' || key === '+')) return run(() => zoom(16))
    if (mod && key === '-') return run(() => zoom(-16))
    if (mod && key === 'v') return run(actions.paste)
    if (!target.closest('[role=listbox]')) return
    if (mod && key === 'a') return run(pane.selectAll)
    if (key === 'escape') return run(() => { setClipboard(null); pane.clearSelection() })
    if (items.length) {
      // While a name is being typed, a space is part of it.
      if (key === ' ' && Date.now() - typed.current.at > 900) return run(actions.look)
      if (mod && key === 'c') return run(actions.copy)
      if (mod && key === 'x') return run(actions.cut)
      if (mod && key === 'd') return run(actions.duplicate)
      if (isMac ? mod && key === 'backspace' : key === 'delete') return run(actions.remove)
      if (key === 'f2' || (isMac && key === 'enter')) return run(actions.rename)
      if (isMac ? mod && key === 'arrowdown' : key === 'enter') return run(actions.open)
    }
    if (key === 'contextmenu' || (event.shiftKey && key === 'f10')) {
      const box = document.getElementById(`${pane.id}-${pane.active}`)?.getBoundingClientRect()
      return run(() => openMenu.current({ x: box ? box.left + 24 : 280, y: box ? box.top + 24 : 200 }))
    }
    if (!isMac && key === 'backspace') return run(pane.back)
    const view = pane.results ? 'list' : look.view
    if (view === 'columns') {
      if (key === 'arrowright') return run(() => row && opensAsFolder(row) && go(row.path))
      if (key === 'arrowleft') return run(up)
    }
    const across = view === 'icons' ? acrossNow.current[side] : 1
    const steps: Record<string, number> = {
      arrowdown: across, arrowup: -across, home: -Infinity, end: Infinity, pagedown: across * 8, pageup: -across * 8,
      ...((view === 'icons' || view === 'gallery') && { arrowright: 1, arrowleft: -1 }),
    }
    const by = steps[key]
    if (by !== undefined && pane.total) {
      const to = pane.active < 0 ? (by > 1e9 ? pane.total - 1 : 0) : Math.max(0, Math.min(pane.total - 1, pane.active + by))
      return run(() => pane.pick(to, event.shiftKey ? 'range' : 'one'))
    }
    // Typing the start of a name goes to it.
    if (event.key.length === 1 && !mod && !event.altKey && !pane.results) {
      const now = Date.now()
      const again = now - typed.current.at < 900
      typed.current = { text: (again ? typed.current.text : '') + event.key, at: now }
      const from = Math.max(0, pane.active + (again ? 0 : 1))
      return run(() => api.jump(pane.id, from, typed.current.text).then((found) => { if (found !== null) void pane.pick(found, 'one') }).catch(() => {}))
    }
  }

  // The chosen action may have moved the focus already, to the field for a new name for example.
  const closeMenu = useCallback(() => {
    setMenu(null)
    requestAnimationFrame(() => { if (document.activeElement === document.body) focusFiles() })
  }, [])

  const cut = useMemo(() => (clipboard?.moving ? new Set(clipboard.items) : NONE), [clipboard])
  const showPane = (which: Side) => {
    const one = which === 1 ? right : left
    const ownLook = which === 1 ? lookRight : lookLeft
    const current = which === side
    const split = !!tab.panes[1]
    const files: FilesProps = {
      id: one.id, label: which ? 'Files in the second pane' : 'Files', total: one.total, rowAt: one.rowAt, need: one.need, active: one.active, selected: one.selected, cut, renaming: renaming?.side === which ? renaming.path : null,
      order: ownLook.order, words: one.results ? words : null, home, folder: one.path,
      onOrder: sortBy, onPick: one.pick, onClear: one.clearSelection, onOpen: openRow, onRename: saveName,
      onRenameEnd: () => { setRenaming(null); focusFiles() },
      // The click before it may still be changing the selection.
      onMenu: (place) => requestAnimationFrame(() => openMenu.current(place)),
      onDrop: (dropped, folder, copy) => void transfer(dropped, folder, !copy),
      onColumns: which ? onColumnsRight : onColumnsLeft,
    }
    const single = one.selected.size === 1 && one.selectedRow && one.selected.has(one.selectedRow.path) ? one.selectedRow : undefined
    const content = () => {
      if (!places) return null
      if (one.path === PAGES.home) return <Home places={places} onOpen={go} onSpace={(path, name) => { setMeasure({ path, name }); go(PAGES.space) }} />
      if (one.path === PAGES.space) return <Space places={places} start={measure} onOpen={go} onNotice={setNotice} />
      if (one.path === PAGES.projects) return <Projects places={places} editor={editor} onOpen={go} onTool={openTool} onNotice={setNotice} />
      if (one.path === PAGES.apps) return <Apps onOpen={go} onNotice={setNotice} />
      if (one.problem) {
        return (
          <div className="message">
            <h2>{PROBLEMS[one.problem.kind] ?? 'This folder could not be opened'}</h2>
            <p>{one.problem.message}</p>
            {one.canBack && <button className="button" onClick={one.back}>Go back</button>}
          </div>
        )
      }
      return <>
        {one.results ? <Results {...files} />
          : ownLook.view === 'list' ? <ListView {...files} />
            : ownLook.view === 'columns' ? <ColumnView files={files} row={single} trail={one.folder?.trail ?? []} hidden={settings.hidden} onGo={go} />
              : ownLook.view === 'gallery' ? <GalleryView files={files} row={single} />
                : <IconView {...files} />}
        {!one.total && !one.loading && one.folder && (one.results || ownLook.view !== 'columns') && (
          <p className="empty">{one.results ? `No names match “${words.trim()}”` : 'This folder is empty'}</p>
        )}
      </>
    }
    return (
      <section key={which} className={current ? 'pane current' : 'pane'} aria-label={split ? (which ? 'Second pane' : 'First pane') : undefined}
        onPointerDownCapture={() => setSide(which)} onFocusCapture={() => setSide(which)}>
        {split && <h2 className="pane-title">{nameIn(one.path)}</h2>}
        {content()}
        {one.loading && one.folder?.path !== one.path && <Waiting name={nameIn(one.path)} onStop={one.stopLoading} />}
      </section>
    )
  }

  const drive = places?.drives.filter((one) => pane.path?.startsWith(one.path)).sort((a, b) => b.path.length - a.path.length)[0]
  const title = page ? TITLES[pane.path!]! : pane.folder?.name || nameIn(pane.path)
  const chosenBytes = useMemo(() => {
    if (pane.selected.size > 5_000) return 0
    let sum = 0
    for (let n = 0, left = pane.selected.size; n < pane.total && left > 0; n++) {
      const found = pane.rowAt(n)
      if (found && pane.selected.has(found.path)) { sum += found.size ?? 0; left-- }
    }
    return sum
  }, [pane.selected, pane.rowAt, pane.total])
  const details = settings.details && !page && !tab.panes[1] && look.view !== 'columns'

  return (
    <div className={`app ${isMac ? 'mac' : ''}`} ref={root} onKeyDown={onKeyDown} onContextMenu={(event) => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault() }}>
      <ArtColours />
      <Sidebar places={places} current={pane.path} onOpen={(path) => { setMeasure(null); go(path) }} onSettings={() => setDialog('settings')}
        onDrop={(dropped, folder, copy) => void transfer(dropped, folder, !copy)} onUnpin={togglePin} />
      <main>
        <div className="toolbar" data-tauri-drag-region>
          <div className="group">
            <button className="tool" aria-label="Back" title="Back" disabled={!pane.canBack} onClick={pane.back}><Icon name="back" /></button>
            <button className="tool" aria-label="Forward" title="Forward" disabled={!pane.canForward} onClick={pane.forward}><Icon name="forward" /></button>
          </div>
          <h1 data-tauri-drag-region>{title}</h1>
          {!page && <>
            <div className="group" role="group" aria-label="View">
              {VIEWS.map(([view, icon, label]) => (
                <button key={view} className="tool" aria-label={label} title={label} aria-pressed={look.view === view} onClick={() => setLook({ view })}><Icon name={icon} /></button>
              ))}
            </div>
            <div className="group">
              <button className="tool" aria-label="Sort" title="Sort" aria-haspopup="menu" onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                setMenu({ x: box.left, y: box.bottom + 4, actions: SORTS.map(([by, label]) => ({ label, keys: look.order.by === by ? (look.order.descending ? '↓' : '↑') : undefined, run: () => sortBy(by) })) })
              }}><Icon name="sort" /></button>
              <button className="tool" aria-label="Hidden files" title={settings.hidden ? 'Hide hidden files' : 'Show hidden files'} aria-pressed={settings.hidden} onClick={() => change({ hidden: !settings.hidden })}><Icon name={settings.hidden ? 'eye' : 'eyeOff'} /></button>
              <button className="tool" aria-label="New folder" title="New folder" disabled={!here} onClick={actions.newFolder}><Icon name="newFolder" /></button>
            </div>
            <div className="group wide">
              <button className="tool" aria-label="Two panes" title="Two panes" aria-pressed={!!tab.panes[1]} onClick={split}><Icon name="split" /></button>
              <button className="tool" aria-label="Details" title="Details" aria-pressed={details} disabled={!!tab.panes[1] || look.view === 'columns'} onClick={() => change({ details: !settings.details })}><Icon name="details" /></button>
            </div>
            <label className="search">
              <Icon name="search" />
              <input ref={searchBox} type="search" placeholder="Search" aria-label={`Search ${title}`} value={words} spellCheck={false}
                onChange={(event) => setWords(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') { setWords(''); focusFiles() }
                  if (event.key === 'ArrowDown') { event.preventDefault(); focusFiles(); void pane.pick(0, 'one') }
                }} />
            </label>
          </>}
          {!isMac && <WindowButtons />}
        </div>
        {tabs.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Tabs">
            {tabs.map((one) => {
              const history = one.panes[one.panes[1] ? one.side : 0]!
              return (
                <TabButton key={one.id} path={history.paths[history.at] ?? null} open={one.id === open} onOpen={() => { setOpen(one.id); setWords('') }}
                  onClose={() => closeTab(one.id)} onDrop={(dropped, folder, copy) => void transfer(dropped, folder, !copy)} />
              )
            })}
            <button className="tool" aria-label="New tab" title="New tab" onClick={() => newTab()}><Icon name="plus" /></button>
          </div>
        )}
        <div className="sheet" {...(tabs.length > 1 && { role: 'tabpanel', 'aria-label': title })}>
          {pane.results && (
            <div className="scope">
              <span role="status">{count(pane.total, 'result')}</span>
              {pane.path !== home && (
                <div className="group" role="group" aria-label="Where to search">
                  <button aria-pressed={!everywhere} onClick={() => setEverywhere(false)}>{title}</button>
                  <button aria-pressed={everywhere} onClick={() => setEverywhere(true)}>Whole home folder</button>
                </div>
              )}
            </div>
          )}
          <div className={tab.panes[1] ? 'work split' : 'work'}>
            {showPane(0)}
            {tab.panes[1] && showPane(1)}
            {details && <Details row={row} selected={items.length} bytes={chosenBytes} home={home} editor={editor} onLook={actions.look} onOpen={actions.open} onTool={(tool) => row && openTool(tool, row.path)} />}
          </div>
          {!page && (
            <footer className="status">
              <nav aria-label="Path">
                {pane.folder?.trail.map((step) => <button key={step.path} onClick={() => go(step.path)}>{step.name}</button>)}
              </nav>
              <span role="status">
                {items.length ? `${items.length.toLocaleString('en')} of ${count(pane.total, 'item')} selected${chosenBytes ? `, ${size(chosenBytes)}` : ''}` : count(pane.total, pane.results ? 'result' : 'item')}
                {pane.folder?.unreadable ? `, ${pane.folder.unreadable} could not be read` : ''}
                {drive ? `, ${size(drive.free)} free` : ''}
              </span>
              {look.view === 'icons' && !pane.results && (
                <input type="range" aria-label="Icon size" min="48" max="192" step="8" value={settings.iconSize} onChange={(event) => change({ iconSize: Number(event.target.value) })} />
              )}
            </footer>
          )}
        </div>
      </main>

      {busy && (
        <div className="toast" role="status">
          <span>{busy.text}{busy.bytes ? `, ${size(busy.bytes)} done` : ''}</span>
          <button className="button" onClick={() => void api.cancel(busy.job)}>Stop</button>
        </div>
      )}
      {notice && !busy && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button className="tool" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon name="close" /></button>
        </div>
      )}
      {menu && <Menu at={menu} actions={menu.actions} onClose={closeMenu} />}
      {looking && row && (
        <QuickLook row={row} from={looking === 'open' ? null : looking} onClose={() => { setLooking(null); focusFiles() }} onStep={(by) => void step(by)}
          onOpen={() => { setLooking(null); actions.open() }} />
      )}
      {dialog === 'settings' && <Settings onClose={() => setDialog(null)} />}
      {dialog === 'go' && (
        <Dialog title="Go to a folder" onClose={() => setDialog(null)}>
          <form onSubmit={(event) => {
            event.preventDefault()
            const path = String(new FormData(event.currentTarget).get('path')).trim().replace(/^"(.*)"$/, '$1')
            setDialog(null)
            if (path) go(path.startsWith('~') ? home + path.slice(1) : path)
          }}>
            <input className="field" name="path" aria-label="Path of the folder" autoFocus spellCheck={false} defaultValue={page ? '' : pane.path ?? ''} onFocus={(event) => event.target.select()} placeholder={home} />
            <footer>
              <button type="button" className="button" onClick={() => setDialog(null)}>Cancel</button>
              <button className="button primary">Go</button>
            </footer>
          </form>
        </Dialog>
      )}
      {inUse && (
        <Dialog title={inUse.items.length === 1 ? `${nameIn(inUse.items[0]!)} is in use` : `${count(inUse.items.length, 'item')} are in use`} onClose={() => setInUse(null)}>
          <p>Another app has {inUse.items.length === 1 ? 'it' : 'them'} open. Close {inUse.items.length === 1 ? 'it' : 'them'} there, then try again.</p>
          <p className="where">{inUse.message}</p>
          <footer>
            <button className="button" onClick={() => setInUse(null)}>Skip</button>
            <button className="button primary" onClick={() => { setInUse(null); inUse.again(inUse.items) }}>Try again</button>
          </footer>
        </Dialog>
      )}
      {clash && (
        <Dialog title={clash.items.length === 1 ? 'This name is already used' : `${count(clash.items.length, 'name')} are already used`} onClose={() => setClash(null)}>
          <p>The folder already has {clash.items.length === 1 ? 'an item with this name' : 'items with these names'}. If you replace, the old one moves to the bin.</p>
          <footer>
            <button className="button" onClick={() => setClash(null)}>Skip</button>
            <button className="button" onClick={() => { setClash(null); void transfer(clash.items, clash.folder, clash.moving, 'replace') }}>Replace</button>
            <button className="button primary" onClick={() => { setClash(null); void transfer(clash.items, clash.folder, clash.moving, 'keepBoth') }}>Keep both</button>
          </footer>
        </Dialog>
      )}
    </div>
  )
}

/** The same order object until something in it changes, so a folder is not read again for nothing. */
function useOrder({ by, descending }: Order, foldersFirst: boolean) {
  return useMemo<Order>(() => ({ by, descending, foldersFirst }), [by, descending, foldersFirst])
}

/** A folder in a tab takes dropped files, like the folder itself. The arrow keys go from tab to tab. */
function TabButton({ path, open, onOpen, onClose, onDrop }: { path: string | null; open: boolean; onOpen: () => void; onClose: () => void; onDrop: FilesProps['onDrop'] }) {
  const [target, setTarget] = useState(false)
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.stopPropagation()
    const all = [...event.currentTarget.closest('[role=tablist]')!.querySelectorAll<HTMLElement>('[role=tab]')]
    const next = all[(all.indexOf(event.currentTarget) + step + all.length) % all.length]
    next?.focus()
    next?.click()
  }
  return (
    <div className={target ? 'tab target' : 'tab'} role="presentation" {...dropTarget(isPage(path) ? null : path, onDrop, setTarget)}>
      <button role="tab" aria-selected={open} tabIndex={open ? 0 : -1} onKeyDown={onKeyDown} onClick={onOpen} onAuxClick={(event) => event.button === 1 && onClose()}>{nameIn(path)}</button>
      <button className="tool" aria-label={`Close ${nameIn(path)}`} onClick={onClose}><Icon name="close" /></button>
    </div>
  )
}

/** Shown only when a folder takes long enough to wonder about. */
function Waiting({ name, onStop }: { name: string; onStop: () => void }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 500)
    return () => clearTimeout(timer)
  }, [])
  return shown && (
    <div className="waiting" role="status">
      <span>Opening {name}</span>
      <button className="button" onClick={onStop}>Stop</button>
    </div>
  )
}
