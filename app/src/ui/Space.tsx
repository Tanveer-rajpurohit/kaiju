import { useCallback, useEffect, useRef, useState } from 'react'
import { api, asFailure, type Importance, type Measured, type Places, type SpaceItem } from '../api'
import { count, size } from '../format'
import { Dialog } from './Dialog'
import { FileArt } from './FileArt'
import { Icon } from './icons'

export const LABELS: Record<Importance, string> = { safeToClear: 'Safe to clear', yourChoice: 'Your choice', keep: 'Keep' }
const SPIKES = 12

export function Space({ places, start, onOpen, onNotice }: { places: Places; start: { path: string; name: string } | null; onOpen: (path: string) => void; onNotice: (text: string) => void }) {
  const [root, setRoot] = useState<string | null>(null)
  const [counting, setCounting] = useState<{ files: number; bytes: number } | null>(null)
  const [at, setAt] = useState<Measured | null>(null)
  const [trail, setTrail] = useState<{ name: string; path: string }[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [clearing, setClearing] = useState<SpaceItem | null>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      void api.cancel('scan')
    }
  }, [])

  const scan = useCallback(async (path: string, name: string) => {
    setRoot(path)
    setProblem(null)
    setAt(null)
    setCounting({ files: 0, bytes: 0 })
    try {
      const measured = await api.scan(path, (now) => alive.current && setCounting(now))
      if (!alive.current) return
      setAt(measured)
      setTrail([{ name, path }])
    } catch (error) {
      if (!alive.current) return
      const failure = asFailure(error)
      if (failure.kind === 'cancelled') setRoot(null)
      else setProblem(failure.message)
    } finally {
      if (alive.current) setCounting(null)
    }
  }, [])

  useEffect(() => { if (start) void scan(start.path, start.name) }, [start, scan])

  const look = async (path: string, name: string) => {
    const inside = await api.children(path)
    if (!inside) return
    setAt(inside)
    setTrail((old) => {
      const known = old.findIndex((step) => step.path === path)
      return known >= 0 ? old.slice(0, known + 1) : [...old, { name, path }]
    })
  }

  const clear = async (item: SpaceItem) => {
    setClearing(null)
    try {
      const result = await api.clear(item.path)
      onNotice(`Moved ${count(result.cleared, 'item')} to the bin. Empty the bin to get the space back.${result.kept ? ` ${count(result.kept, 'item')} in use or too new stayed.` : ''}`)
      if (root) await scan(root, trail[0]!.name)
    } catch (error) {
      onNotice(asFailure(error).message)
    }
  }

  if (!root) {
    return (
      <section className="space start" aria-label="What takes space">
        <h2>Find out what fills your disk</h2>
        <p>Choose a place to measure. Hidden folders count too, and nothing is changed.</p>
        <ul>
          {[{ name: 'Home folder', path: places.home, note: 'Your files and app data' },
            ...places.drives.map((drive) => ({ name: drive.name, path: drive.path, note: `${size(drive.total - drive.free)} used of ${size(drive.total)}` }))]
            .map((place) => (
              <li key={place.path}>
                <button onClick={() => void scan(place.path, place.name)}>
                  <Icon name="drive" /><strong>{place.name}</strong><span>{place.note}</span>
                </button>
              </li>
            ))}
        </ul>
      </section>
    )
  }

  if (counting || problem) {
    return (
      <section className="space start" aria-label="What takes space">
        <h2>{problem ? 'This place could not be measured' : 'Measuring'}</h2>
        <p role="status">{problem ?? `${count(counting!.files, 'file')}, ${size(counting!.bytes)} so far`}</p>
        <button className="button" onClick={() => (problem ? setRoot(null) : void api.cancel('scan'))}>{problem ? 'Back' : 'Stop'}</button>
      </section>
    )
  }
  if (!at) return null

  const largest = at.items[0]?.size ?? 1
  const listed = at.items.reduce((sum, item) => sum + item.size, 0)
  return (
    <section className="space" aria-label="What takes space">
      <header>
        <nav aria-label="Measured folders">
          {trail.map((step, index) => (
            <button key={step.path} aria-current={index === trail.length - 1 ? 'page' : undefined} onClick={() => void look(step.path, step.name)}>{step.name}</button>
          ))}
        </nav>
        <button className="button" onClick={() => setRoot(null)}>Measure another place</button>
      </header>
      <h2 className="total"><strong>{size(at.size)}</strong> in {count(at.files, 'file')}</h2>
      {at.unreadable > 0 && (
        <details className="warning">
          <summary><Icon name="warning" />{count(at.unreadable, 'place')} could not be opened, so the real total is higher.</summary>
          <ul>{at.unread.map((path) => <li key={path}>{path}</li>)}</ul>
          {at.unreadable > at.unread.length && <p>{(at.unreadable - at.unread.length).toLocaleString('en')} more are not listed.</p>}
        </details>
      )}
      {/* The list below says the same in words, so the picture is hidden from screen readers. */}
      <div className="spikes" aria-hidden="true">
        {at.items.slice(0, SPIKES).map((item) => (
          <div key={item.path} className={`spike ${item.importance}`} title={`${item.name}, ${size(item.size)}`}
            onClick={() => item.isFolder && void look(item.path, item.name)}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ height: `${Math.max(4, (item.size / largest) * 100)}%` }}>
              <path d="M0 100C22 88 34 52 42 0C54 46 74 84 100 100Z" />
            </svg>
          </div>
        ))}
      </div>
      {at.items.length === 0 ? <p className="quiet">Nothing here is larger than 1 MB.</p> : (
        <ol>
          {at.items.map((item) => (
            <li key={item.path}>
              <FileArt row={{ name: item.name, kind: item.isFolder ? 'folder' : 'file' }} small />
              <div className="what">
                {item.isFolder ? <button className="link" onClick={() => void look(item.path, item.name)}>{item.name}</button> : <span>{item.name}</span>}
                <small>{item.reason}</small>
              </div>
              <span className={`label ${item.importance}`}>{LABELS[item.importance]}</span>
              <span className="number">{size(item.size)}</span>
              {item.importance === 'safeToClear' && item.isFolder
                ? <button className="button" aria-label={`Clear ${item.name}`} onClick={() => setClearing(item)}>Clear</button>
                : <button className="button" aria-label={`Show ${item.name} in files`} onClick={() => onOpen(item.isFolder ? item.path : at.path)}>Show</button>}
            </li>
          ))}
        </ol>
      )}
      {at.size > listed && at.items.length > 0 && <p className="quiet">{size(at.size - listed)} more in items smaller than 1 MB.</p>}
      {clearing && (
        <Dialog title={`Clear ${clearing.name}?`} onClose={() => setClearing(null)}>
          <p>{clearing.reason}</p>
          <p>Up to {size(clearing.size)} moves to the bin. You can put it back from there. The space comes back when you empty the bin.</p>
          <footer>
            <button className="button" onClick={() => setClearing(null)}>Cancel</button>
            <button className="button primary" onClick={() => void clear(clearing)}>Move to bin</button>
          </footer>
        </Dialog>
      )}
    </section>
  )
}
