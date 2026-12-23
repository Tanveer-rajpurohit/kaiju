import type { Places } from '../api'
import { size } from '../format'
import { Icon, type IconName } from './icons'

interface Props {
  places: Places | null
  current: string | null
  onOpen: (path: string) => void
  onSpace: () => void
}

export function Sidebar({ places, current, onOpen, onSpace }: Props) {
  const link = (icon: IconName, name: string, path: string, note?: string) => (
    <li key={path}>
      <button title={name} aria-current={current === path ? 'page' : undefined} onClick={() => onOpen(path)}>
        <Icon name={icon} />
        <span className="name">{name}</span>
        {note && <span className="note">{note}</span>}
      </button>
    </li>
  )
  return (
    <nav className="sidebar" aria-label="Places">
      <h2>Favourites</h2>
      <ul>{places?.favourites.map((place) => link(place.icon, place.name, place.path))}</ul>
      <h2>Disk</h2>
      <ul>
        <li>
          <button title="What takes space" aria-current={current === null ? 'page' : undefined} onClick={onSpace}>
            <Icon name="space" />
            <span className="name">What takes space</span>
          </button>
        </li>
        {places?.drives.map((drive) => link('drive', drive.name, drive.path, `${size(drive.free)} free`))}
      </ul>
    </nav>
  )
}
