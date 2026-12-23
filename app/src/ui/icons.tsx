// All drawn for Kaiju on a 16px grid. No Apple or third-party icons.
import type { ReactNode } from 'react'
import type { Row } from '../api'
import { extensionOf, groupOf, type FileGroup } from '../fileTypes'

const paths = {
  back: 'M10 3 5 8l5 5',
  forward: 'm6 3 5 5-5 5',
  home: 'm2.5 7.5 5.5-5 5.5 5M4 6.5v7h8v-7',
  desktop: 'M2 3h12v8H2zM6 13.5h4',
  documents: 'M4 2h5l3 3v9H4zM9 2v3h3',
  downloads: 'M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10',
  pictures: 'M2 3h12v10H2zM2 11l3.5-3.5 3 3L10.5 9 14 12M10.5 6h.01',
  music: 'M6 12V3.5l7-1.5v8.5M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM13 10.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  videos: 'M2 4h8.5v8H2zM10.5 7 14 5v6l-3.5-2',
  drive: 'M2.5 9 4 3.5h8L13.5 9M2.5 9h11v4h-11zM11 11h.01',
  space: 'M2 13.5V9l2 1.5L5 5l2 3 1.5-6L10 7.5 12 5l.5 5 1.5-1v4.5z',
  icons: 'M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z',
  list: 'M2 4h12M2 8h12M2 12h12',
  search: 'M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM10 10l3.5 3.5',
  newFolder: 'M8.5 13H2V3.5h4L7.5 5H14v3M12 10v5M9.5 12.5h5',
  up: 'm4 10 4-4 4 4',
  down: 'm4 6 4 4 4-4',
  close: 'm4 4 8 8M12 4l-8 8',
  minimise: 'M3.5 8h9',
  maximise: 'M4 4h8v8H4z',
  warning: 'M8 2 1.5 13.5h13zM8 6.5v3M8 11.5h.01',
}

export type IconName = keyof typeof paths

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

// The mark in the upper part of a page, for the types that are documents.
const MARKS: Partial<Record<FileGroup, string>> = {
  pdf: 'M22 32c7-4 11-12 10-18-1-3-4-1-3 3 2 7 7 11 14 12 3 0 3-3 0-3-7 0-15 2-21 6Z',
  word: 'M21 16h12M21 23h22M21 30h22',
  sheet: 'M21 15h22v18H21zM21 21h22M21 27h22M29 15v18',
  slides: 'M21 15h22v14H21zM32 29v5M27 34h10M26 25v-3M32 25v-6M38 25v-4',
  text: 'M21 16h12M21 22h22M21 28h22M21 34h15',
  code: 'm27 17-7 7 7 7M37 17l7 7-7 7',
  font: 'm23 33 9-19 9 19M26.5 26h11',
}

// Folders everyone has get their own mark, as people look for them by picture.
const FOLDER_MARKS: Record<string, IconName> = {
  desktop: 'desktop', documents: 'documents', downloads: 'downloads', pictures: 'pictures', music: 'music', videos: 'videos', movies: 'videos',
}

/** The picture of a file or folder, at any size. */
export function FileArt({ row }: { row: Pick<Row, 'name' | 'kind'> }): ReactNode {
  const link = row.kind.endsWith('Link') && <LinkMark />
  if (row.kind === 'folder' || row.kind === 'folderLink') {
    const mark = FOLDER_MARKS[row.name.toLowerCase()]
    return (
      <svg className="art folder" viewBox="0 0 64 64" aria-hidden="true">
        <path className="back" d="M4 15a5 5 0 0 1 5-5h13.5a5 5 0 0 1 3.6 1.5L30 15.5h25a5 5 0 0 1 5 5V30H4z" />
        <path className="front" d="M4 25a4 4 0 0 1 4-4h48a4 4 0 0 1 4 4v24a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" />
        <path className="edge" d="M5 25a3 3 0 0 1 3-3h48a3 3 0 0 1 3 3" />
        {mark && <path className="mark" transform="translate(20 25.5) scale(1.5)" d={paths[mark]} />}
        {link}
      </svg>
    )
  }
  const group = groupOf(row.name)
  const extension = extensionOf(row.name)
  return <svg className={`art type-${group}`} viewBox="0 0 64 64" aria-hidden="true">{drawing(group, extension)}{link}</svg>
}

function drawing(group: FileGroup, extension: string): ReactNode {
  switch (group) {
    case 'image':
      return <>
        <rect className="page" x="5" y="12" width="54" height="42" rx="4" />
        <path className="sky" d="M9 16h46v34H9z" />
        <circle className="sun" cx="43" cy="25" r="4.5" />
        <path className="hill far" d="m24 50 15-17 16 13v4z" />
        <path className="hill" d="M9 43l13-15 19 22H9z" />
      </>
    case 'video':
      return <>
        <rect className="body" x="5" y="12" width="54" height="42" rx="6" />
        <path className="holes" d="M12 17v32M52 17v32" />
        <path className="glyph" d="m26 23 15 10-15 10z" />
      </>
    case 'audio':
      return <>
        <rect className="body" x="8" y="8" width="48" height="48" rx="11" />
        <path className="glyph" d="M26 19.5 44 16v23.5a5.5 5 0 1 1-4-4.8V24l-10 2v17.5a5.5 5 0 1 1-4-4.8z" />
      </>
    case 'app':
      return <>
        <rect className="body" x="6" y="10" width="52" height="44" rx="7" />
        <path className="pane" d="M10 22h44v25a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" />
        <path className="dots" d="M14 16h.01M20 16h.01M26 16h.01" />
        <path className="glyph" d="m32 28 9 8-9 8-9-8z" />
      </>
  }
  return <>
    <path className="page" d="M11 8a4 4 0 0 1 4-4h23l15 15v37a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4z" />
    <path className="fold" d="M38 4l15 15H42a4 4 0 0 1-4-4z" />
    {group === 'archive' && <path className="zip" d="M27 4v34M31 7v34" />}
    {MARKS[group] && <path className="mark" d={MARKS[group]} />}
    {extension && <>
      <path className="band" d="M11 40h42v16a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4z" />
      {extension.length <= 5 && <text className="tag" x="32" y="54.5" textAnchor="middle">{extension.toUpperCase()}</text>}
    </>}
  </>
}

const LinkMark = () => (
  <g className="link-mark">
    <circle cx="14" cy="50" r="10" />
    <path d="m10 54 7-7M12 47h5v5" />
  </g>
)
