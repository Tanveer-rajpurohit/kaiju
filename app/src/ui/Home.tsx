import type { Places } from '../api'
import { placeOf, size } from '../format'
import { useSettings } from '../settings'
import { FileArt } from './FileArt'

export function Home({ places, onOpen, onSpace }: { places: Places; onOpen: (path: string) => void; onSpace: (path: string, name: string) => void }) {
  const { recent } = useSettings()
  return (
    <section className="page home" aria-label="Home">
      <h2>Drives</h2>
      <ul className="drives">
        {places.drives.map((drive) => {
          const used = drive.total - drive.free
          const full = used / drive.total
          return (
            <li key={drive.path}>
              <button className="open" onClick={() => onOpen(drive.path)}>
                <span className="title">{drive.name}</span>
                <span className="figure">{size(drive.free)}<small> free of {size(drive.total)}</small></span>
                <span className={full > 0.9 ? 'meter full' : 'meter'}><i style={{ width: `${full * 100}%` }} /></span>
              </button>
              <button className="link" aria-label={`See what fills ${drive.name}`} onClick={() => onSpace(drive.path, drive.name)}>See what fills it</button>
            </li>
          )
        })}
      </ul>
      <h2>Folders</h2>
      <ul className="tiles">
        {places.favourites.map((place) => (
          <li key={place.path}><button onClick={() => onOpen(place.path)}><FileArt row={{ name: place.icon, kind: 'folder' }} /><span className="name">{place.name}</span></button></li>
        ))}
      </ul>
      {recent.length > 0 && <>
        <h2>Recent folders</h2>
        <ul className="recent">
          {recent.map((one) => (
            <li key={one.path}>
              <button onClick={() => onOpen(one.path)}>
                <FileArt row={{ name: one.name, kind: 'folder' }} small />
                <span className="name">{one.name}</span>
                <span className="place">{placeOf(one.path, places.home).map((part, at) => <span key={at}>{part}</span>)}</span>
              </button>
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}
