// All drawn for Kaiju on a 16px grid. No Apple or third-party icons.
const paths = {
  back: 'M10 3 5 8l5 5',
  forward: 'm6 3 5 5-5 5',
  home: 'm2.5 7.5 5.5-5 5.5 5M4 6.5v7h8v-7',
  person: 'M8 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 8 8ZM3 13.5c.4-2.3 2.4-3.5 5-3.5s4.6 1.2 5 3.5',
  desktop: 'M2 3h12v8H2zM6 13.5h4',
  documents: 'M4 2h5l3 3v9H4zM9 2v3h3',
  downloads: 'M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10',
  pictures: 'M2 3h12v10H2zM2 11l3.5-3.5 3 3L10.5 9 14 12M10.5 6h.01',
  music: 'M6 12V3.5l7-1.5v8.5M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM13 10.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  videos: 'M2 4h8.5v8H2zM10.5 7 14 5v6l-3.5-2',
  folder: 'M2 12.5v-9h4L7.5 5H14v7.5z',
  drive: 'M2.5 9 4 3.5h8L13.5 9M2.5 9h11v4h-11zM11 11h.01',
  space: 'M2 13.5V9l2 1.5L5 5l2 3 1.5-6L10 7.5 12 5l.5 5 1.5-1v4.5z',
  projects: 'm5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3l-2 10',
  apps: 'M5 2.5 7.5 5 5 7.5 2.5 5zM9.5 3h4v4h-4zM3 9.5h4v4H3zM11.5 9.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Z',
  icons: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
  list: 'M2 4h12M2 8h12M2 12h12',
  columns: 'M2 3h12v10H2zM6 3v10M10 3v10',
  gallery: 'M2.5 2.5h11v7h-11zM2.5 12.5h2M7 12.5h2M11.5 12.5h2',
  search: 'M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM10 10l3.5 3.5',
  newFolder: 'M8.5 13H2V3.5h4L7.5 5H14v3M12 10v5M9.5 12.5h5',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  eyeOff: 'M3 3l10 10M6.3 3.8A6 6 0 0 1 8 3.5c4 0 6.5 4.5 6.5 4.5a12 12 0 0 1-2 2.5M4.3 5A12 12 0 0 0 1.5 8S4 12.5 8 12.5a6 6 0 0 0 2.7-.7',
  split: 'M2 3h12v10H2zM8 3v10',
  details: 'M2 3h12v10H2zM10 3v10M11.8 5.5h.5M11.8 7.5h.5',
  settings: 'M2 5h6M12 5h2M10 3.2v3.6M2 11h2M8 11h6M6 9.2v3.6',
  plus: 'M8 3v10M3 8h10',
  up: 'm4 10 4-4 4 4',
  down: 'm4 6 4 4 4-4',
  close: 'm4 4 8 8M12 4l-8 8',
  minimise: 'M3.5 8h9',
  maximise: 'M4 4h8v8H4z',
  warning: 'M8 2 1.5 13.5h13zM8 6.5v3M8 11.5h.01',
  sort: 'M5 3v10M2.5 10.5 5 13l2.5-2.5M11 13V3M8.5 5.5 11 3l2.5 2.5',
  check: 'm3 8.5 3.5 3.5L13 4.5',
  branch: 'M5 10.5a1.8 1.8 0 1 0 0 3.5 1.8 1.8 0 0 0 0-3.5ZM5 10.5v-5M5 2a1.8 1.8 0 1 0 0 3.5A1.8 1.8 0 0 0 5 2ZM11.5 4a1.8 1.8 0 1 0 0 3.5 1.8 1.8 0 0 0 0-3.5ZM11.5 7.5C11.5 10 5 8.5 5 10.5',
}

export type IconName = keyof typeof paths
export const iconPath = (name: IconName) => paths[name]

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
