import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, asFailure, opensAsFolder, type OnClash, type Order, type Outcome, type Places, type Row } from './api'
import { count, size } from './format'
import { Dialog } from './ui/Dialog'
import { Files, type View } from './ui/Files'
import { Icon } from './ui/icons'
import { Menu, type Action } from './ui/Menu'
import { Sidebar } from './ui/Sidebar'
import { Space } from './ui/Space'
import { WindowButtons } from './ui/WindowButtons'
import { usePane } from './usePane'

const isMac = navigator.platform.startsWith('Mac')
const MOD = isMac ? '⌘' : 'Ctrl+'
const NONE: ReadonlySet<string> = new Set()
const PROBLEMS: Record<string, string> = {
  noPermission: 'You do not have permission to open this folder',
  missing: 'This folder is no longer here',
}

interface Clash { items: string[]; folder: string; moving: boolean }

export function App() {
  const [places, setPlaces] = useState<Places | null>(null)
  const [view, setView] = useState<View>('icons')
  const [order, setOrder] = useState<Order>({ by: 'name', descending: false, foldersFirst: !isMac })
  const [hidden, setHidden] = useState(false)
  const [space, setSpace] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [clash, setClash] = useState<Clash | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [clipboard, setClipboard] = useState<{ items: string[]; moving: boolean } | null>(null)
  const [busy, setBusy] = useState<{ job: string; text: string; bytes: number } | null>(null)
  const [words, setWords] = useState('')
  const columns = useRef(1)
  const search = useRef<HTMLInputElement>(null)
  const main = useRef<HTMLElement>(null)
  const pane = usePane('main', places?.home ?? null, hidden, order)

  const loadPlaces = useCallback(() => api.places().then(setPlaces).catch((error) => setNotice(asFailure(error).message)), [])
  useEffect(() => void loadPlaces(), [loadPlaces])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 8_000)
    return () => clearTimeout(timer)
  }, [notice])

  // Wait for a pause in typing before searching.
  const { search: runSearch } = pane
  const latest = useRef(runSearch)
  latest.current = runSearch
  useEffect(() => {
    const timer = setTimeout(() => {
      latest.current(words).then((summary) => {
        if (summary?.limited) setNotice(`Showing the first ${count(summary.found, 'result')}. Add a word to narrow it down.`)
        else if (summary?.unreadable) setNotice(`${count(summary.unreadable, 'folder')} could not be searched.`)
      }).catch((error) => setNotice(asFailure(error).message))
    }, words ? 200 : 0)
    return () => clearTimeout(timer)
  }, [words])

  const onColumns = useCallback((n: number) => { columns.current = n }, [])
  const focusFiles = () => main.current?.querySelector<HTMLElement>('[role=listbox]')?.focus()
  const go = (path: string) => {
    setSpace(false)
    setWords('')
    pane.go(path)
  }
  const open = (row: Row) => {
    if (opensAsFolder(row)) return go(row.path)
    api.openItem(row.path).catch((error) => setNotice(asFailure(error).message))
  }

  const attempt = async (run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      setNotice(asFailure(error).message)
    }
    void loadPlaces()
  }

  const report = (outcome: Outcome, did: string) => {
    const first = outcome.failed.find((one) => one.kind !== 'clash')
    if (first) setNotice(outcome.failed.length > 1 ? `${count(outcome.failed.length, 'item')} failed. ${first.message}` : first.message)
    else if (outcome.cancelled) setNotice(`Stopped. ${count(outcome.finished, 'item')} ${did}.`)
    else if (outcome.finished) setNotice(`${count(outcome.finished, 'item')} ${did}.`)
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
      await pane.refresh(folder === pane.path ? outcome.placed : [])
    } finally {
      clearTimeout(timer)
      setBusy(null)
    }
  })

  const items = [...pane.selected]
  const one = items.length === 1
  const here = pane.path && pane.folder && !pane.results
  const actions = {
    copy: () => setClipboard({ items, moving: false }),
    cut: () => setClipboard({ items, moving: true }),
    paste: () => {
      if (!clipboard || !pane.path) return
      void transfer(clipboard.items, pane.path, clipboard.moving)
      if (clipboard.moving) setClipboard(null)
    },
    duplicate: () => attempt(async () => {
      const outcome = await api.duplicate(items)
      report(outcome, 'duplicated')
      await pane.refresh(outcome.placed)
    }),
    remove: () => attempt(async () => {
      const outcome = await api.remove(items)
      report(outcome, 'moved to the bin')
      if (pane.results) await latest.current(words)
      await pane.refresh([])
    }),
    newFolder: () => attempt(async () => {
      if (!pane.path) return
      for (let n = 1; ; n++) {
        try {
          const made = await api.newFolder(pane.path, n === 1 ? 'New folder' : `New folder ${n}`)
          await pane.refresh(made ? [made] : [])
          return setRenaming(made)
        } catch (error) {
          if (asFailure(error).kind !== 'clash') throw error
        }
      }
    }),
    undo: () => attempt(async () => {
      setNotice((await api.undo()) ? 'Undone.' : 'Nothing to undo.')
      await pane.refresh()
    }),
    rename: () => one && setRenaming(items[0]!),
    open: () => pane.selectedRow && open(pane.selectedRow),
  }

  const saveName = (row: Row, name: string) => attempt(async () => {
    const made = await api.rename(row.path, name)
    await pane.refresh(made ? [made] : [])
    if (pane.results) await latest.current(words)
  })

  const menuActions = useMemo<Action[]>(() => items.length
    ? [
        { label: 'Open', keys: isMac ? '⌘↓' : 'Enter', run: actions.open, disabled: !one },
        { label: 'Rename', keys: isMac ? 'Return' : 'F2', run: actions.rename, disabled: !one, group: true },
        { label: 'Duplicate', keys: `${MOD}D`, run: actions.duplicate, disabled: !here },
        { label: 'Copy', keys: `${MOD}C`, run: actions.copy, group: true },
        { label: 'Cut', keys: `${MOD}X`, run: actions.cut },
        { label: 'Move to bin', keys: isMac ? '⌘⌫' : 'Delete', run: actions.remove, group: true },
      ]
    : [
        { label: 'New folder', keys: isMac ? '⇧⌘N' : 'Ctrl+Shift+N', run: actions.newFolder, disabled: !here },
        { label: 'Paste', keys: `${MOD}V`, run: actions.paste, disabled: !clipboard || !here },
        { label: 'Undo', keys: `${MOD}Z`, run: actions.undo, group: true },
        { label: hidden ? 'Hide hidden files' : 'Show hidden files', keys: isMac ? '⇧⌘.' : 'Ctrl+H', run: () => setHidden(!hidden) },
      ], [menu])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const typing = event.target instanceof HTMLInputElement
    const mod = isMac ? event.metaKey : event.ctrlKey
    const key = event.key.toLowerCase()
    const run = (action: () => unknown) => {
      event.preventDefault()
      action()
    }
    if (mod && key === 'f') return run(() => { setSpace(false); search.current?.focus() })
    if (typing || space) return
    if (event.altKey && key === 'arrowleft') return run(pane.back)
    if (event.altKey && key === 'arrowright') return run(pane.forward)
    if ((event.altKey || (isMac && mod)) && key === 'arrowup') return run(() => pane.folder?.parent && go(pane.folder.parent))
    if (mod && key === 'z') return run(actions.undo)
    if (mod && event.shiftKey && key === 'n') return run(actions.newFolder)
    if (isMac ? mod && event.shiftKey && key === '.' : mod && key === 'h') return run(() => setHidden(!hidden))
    if (mod && key === '1') return run(() => setView('icons'))
    if (mod && key === '2') return run(() => setView('list'))
    if (mod && key === 'v') return run(actions.paste)
    if (!(event.target as HTMLElement).closest('[role=listbox]')) return
    if (mod && key === 'a') return run(pane.selectAll)
    if (key === 'escape') return run(() => { setClipboard(null); pane.clearSelection() })
    if (items.length) {
      if (mod && key === 'c') return run(actions.copy)
      if (mod && key === 'x') return run(actions.cut)
      if (mod && key === 'd') return run(actions.duplicate)
      if (isMac ? mod && key === 'backspace' : key === 'delete') return run(actions.remove)
      if (key === 'f2' || (isMac && key === 'enter')) return run(actions.rename)
      if (isMac ? mod && key === 'arrowdown' : key === 'enter') return run(actions.open)
      if (key === 'contextmenu' || (event.shiftKey && key === 'f10')) {
        const box = document.getElementById(`item-${pane.active}`)?.getBoundingClientRect()
        return run(() => setMenu({ x: box ? box.left + 24 : 200, y: box ? box.top + 24 : 200 }))
      }
    }
    if (!isMac && key === 'backspace') return run(pane.back)
    const across = view === 'list' ? 1 : columns.current
    const steps: Record<string, number> = {
      arrowdown: across, arrowup: -across, home: -Infinity, end: Infinity,
      ...(view === 'icons' && { arrowright: 1, arrowleft: -1 }),
    }
    const step = steps[key]
    if (step === undefined || !pane.total) return
    const to = pane.active < 0 ? (step > 1e9 ? pane.total - 1 : 0) : Math.max(0, Math.min(pane.total - 1, pane.active + step))
    run(() => pane.pick(to, event.shiftKey ? 'range' : 'one'))
  }

  const drive = places?.drives.filter((one) => pane.path?.startsWith(one.path)).sort((a, b) => b.path.length - a.path.length)[0]
  const title = space ? 'What takes space' : pane.folder?.name || pane.folder?.trail.at(-1)?.name || 'Kaiju'

  return (
    <div className={`app ${isMac ? 'mac' : ''}`} onKeyDown={onKeyDown}>
      <Sidebar places={places} current={space ? null : pane.path} onOpen={go} onSpace={() => setSpace(true)} />
      <main ref={main}>
        <div className="toolbar" data-tauri-drag-region>
          <button className="tool" aria-label="Back" disabled={!pane.canBack || space} onClick={pane.back}><Icon name="back" /></button>
          <button className="tool" aria-label="Forward" disabled={!pane.canForward || space} onClick={pane.forward}><Icon name="forward" /></button>
          <h1 data-tauri-drag-region>{title}</h1>
          {!space && <>
            <button className="tool" aria-label="New folder" disabled={!here} onClick={actions.newFolder}><Icon name="newFolder" /></button>
            <div className="switch" role="group" aria-label="View">
              <button className="tool" aria-label="Icons" aria-pressed={view === 'icons'} onClick={() => setView('icons')}><Icon name="icons" /></button>
              <button className="tool" aria-label="List" aria-pressed={view === 'list'} onClick={() => setView('list')}><Icon name="list" /></button>
            </div>
            <label className="search">
              <Icon name="search" />
              <input ref={search} type="search" placeholder="Search this folder" aria-label="Search this folder" value={words} spellCheck={false}
                onChange={(event) => setWords(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') { setWords(''); focusFiles() }
                  if (event.key === 'ArrowDown') { event.preventDefault(); focusFiles(); void pane.pick(0, 'one') }
                }} />
            </label>
          </>}
          {!isMac && <WindowButtons />}
        </div>

        {space && places ? <Space places={places} onOpen={go} onNotice={setNotice} /> : pane.problem ? (
          <div className="message">
            <h2>{PROBLEMS[pane.problem.kind] ?? 'This folder could not be opened'}</h2>
            <p>{pane.problem.message}</p>
            {pane.canBack && <button className="button" onClick={pane.back}>Go back</button>}
          </div>
        ) : <>
          <Files view={view} total={pane.total} rowAt={pane.rowAt} need={pane.need} active={pane.active} selected={pane.selected}
            cut={clipboard?.moving ? new Set(clipboard.items) : NONE} renaming={renaming} order={order} searching={!!pane.results}
            onOrder={(by) => setOrder((old) => ({ ...old, by, descending: old.by === by ? !old.descending : by !== 'name' && by !== 'kind' }))}
            onPick={pane.pick} onClear={pane.clearSelection} onOpen={open} onRename={saveName}
            onRenameEnd={() => { setRenaming(null); focusFiles() }} onMenu={setMenu}
            onDrop={(dropped, folder, copy) => void transfer(dropped, folder, !copy)}
            onColumns={onColumns} />
          {!pane.total && !pane.loading && pane.folder && (
            <p className="empty">{pane.results ? `No names match “${words.trim()}”` : 'This folder is empty'}</p>
          )}
          <footer className="status">
            <nav aria-label="Path">
              {pane.folder?.trail.map((step) => <button key={step.path} onClick={() => go(step.path)}>{step.name}</button>)}
            </nav>
            <span role="status">
              {items.length ? `${items.length.toLocaleString('en')} of ${count(pane.total, 'item')} selected` : count(pane.total, pane.results ? 'result' : 'item')}
              {pane.folder?.unreadable ? `, ${pane.folder.unreadable} could not be read` : ''}
              {drive ? `, ${size(drive.free)} free` : ''}
            </span>
          </footer>
        </>}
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
      {menu && <Menu at={menu} actions={menuActions} onClose={() => { setMenu(null); focusFiles() }} />}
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
