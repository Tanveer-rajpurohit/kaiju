import { useState } from 'react'
import type { Places } from '../api'
import { size } from '../format'
import { useSettings } from '../settings'
import { PAGES } from '../usePane'
import { dropTarget, type FilesProps } from './Files'
import { Icon, type IconName } from './icons'

interface Props {
  places: Places | null
  current: string | null
  onOpen: (path: string) => void
  onSettings: () => void
  onDrop: FilesProps['onDrop']
  onUnpin: (name: string, path: string) => void
}

function Place({ icon, name, path, current, onOpen, onDrop, onUnpin, used, note }: {
  icon: IconName; name: string; path: string; current: boolean; onOpen: (path: string) => void
  onDrop?: FilesProps['onDrop']; onUnpin?: () => void; used?: number; note?: string
}) {
  const [target, setTarget] = useState(false)
  return (
    <li className={target ? 'target' : undefined} {...(onDrop ? dropTarget(path, onDrop, setTarget) : {})}>
      <button title={note ? `${name}, ${note}` : name} aria-current={current ? 'page' : undefined} onClick={() => onOpen(path)}>
        <Icon name={icon} />
        <span className="name">{name}</span>
        {note && <span className="note">{note}</span>}
        {used !== undefined && <span className={used > 0.9 ? 'meter full' : 'meter'}><i style={{ width: `${used * 100}%` }} /></span>}
      </button>
      {onUnpin && <button className="unpin" aria-label={`Remove ${name} from the sidebar`} onClick={onUnpin}><Icon name="close" /></button>}
    </li>
  )
}

export function Sidebar({ places, current, onOpen, onSettings, onDrop, onUnpin }: Props) {
  const { pins } = useSettings()
  const page = (icon: IconName, name: string, path: string) => <Place icon={icon} name={name} path={path} current={current === path} onOpen={onOpen} />
  return (
    <nav className="sidebar" aria-label="Places">
      <div className="lists">
        <ul>{page('home', 'Home', PAGES.home)}</ul>
        <h2>Favourites</h2>
        <ul>
          {places?.favourites.map((place) => (
            <Place key={place.path} icon={place.icon === 'home' ? 'person' : place.icon} name={place.name} path={place.path} current={current === place.path} onOpen={onOpen} onDrop={onDrop} />
          ))}
          {pins.map((pin) => (
            <Place key={pin.path} icon="folder" name={pin.name} path={pin.path} current={current === pin.path} onOpen={onOpen} onDrop={onDrop} onUnpin={() => onUnpin(pin.name, pin.path)} />
          ))}
        </ul>
        <h2>Explore</h2>
        <ul>
          {page('space', 'What takes space', PAGES.space)}
          {page('apps', 'Apps', PAGES.apps)}
          {page('projects', 'Projects', PAGES.projects)}
        </ul>
        <h2>Drives</h2>
        <ul>
          {places?.drives.map((drive) => (
            <Place key={drive.path} icon="drive" name={drive.name} path={drive.path} current={current === drive.path} onOpen={onOpen} onDrop={onDrop}
              used={(drive.total - drive.free) / drive.total} note={`${size(drive.free)} free`} />
          ))}
        </ul>
      </div>
      <button className="settings" onClick={onSettings}><Icon name="settings" /><span className="name">Settings</span></button>
    </nav>
  )
}
