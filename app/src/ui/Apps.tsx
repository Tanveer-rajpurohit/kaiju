import { useEffect, useState } from 'react'
import { api, asFailure, type InstalledApp } from '../api'
import { count, size } from '../format'
import { Picture } from './Picture'
import { LABELS } from './Space'

const total = (app: InstalledApp) => app.size + app.data

export function Apps({ onOpen, onNotice }: { onOpen: (path: string) => void; onNotice: (text: string) => void }) {
  const [found, setFound] = useState<InstalledApp[]>([])
  const [measuring, setMeasuring] = useState(true)
  useEffect(() => {
    let current = true
    const all: InstalledApp[] = []
    api.apps((app) => {
      if (!current) return
      all.push(app)
      setFound([...all].sort((a, b) => total(b) - total(a)))
    }).catch((error) => onNotice(asFailure(error).message)).finally(() => current && setMeasuring(false))
    return () => { current = false; void api.cancel('apps') }
  }, [])
  const largest = Math.max(1, ...found.map(total))
  const sum = found.reduce((all, app) => all + total(app), 0)
  return (
    <section className="page apps" aria-label="Apps">
      <header>
        <p className="lead" role="status"><strong>{size(sum)}</strong> in {count(found.length, 'app')}{measuring && ', still measuring'}</p>
        <button className="button" onClick={() => void api.manageApps().catch((error) => onNotice(asFailure(error).message))}>Remove apps</button>
      </header>
      <p className="key"><span className="app-part">The app</span><span className="data-part">Its hidden settings and caches</span></p>
      <ol>
        {found.map((app) => (
          <li key={app.name}>
            <Picture row={app.icon ? { path: app.icon, name: app.icon, kind: 'file' } : { path: app.name, name: 'app.app', kind: 'file' }} size={36} />
            <div className="what">
              <strong className="name">{app.name}</strong>
              <small>{[app.maker, app.importance === 'keep' && app.reason, app.guessed && 'Size given by its installer', app.unreadable > 0 && 'Some of its folders could not be opened, so it is larger'].filter(Boolean).join('. ')}</small>
              <span className="bar" aria-hidden="true">
                <i className="app-part" style={{ width: `${(app.size / largest) * 100}%` }} />
                {app.data > 0 && <i className="data-part" style={{ width: `${(app.data / largest) * 100}%` }} />}
              </span>
            </div>
            <span className={`label ${app.importance}`} title={app.reason}>{LABELS[app.importance]}</span>
            <span className="number"><strong>{total(app) ? size(total(app)) : 'Unknown'}</strong>{app.data > 0 && <small>{size(app.data)} hidden</small>}</span>
            <button className="button" disabled={!app.path} aria-label={`Show the folder of ${app.name}`} onClick={() => app.path && onOpen(app.path)}>Show</button>
          </li>
        ))}
      </ol>
    </section>
  )
}
