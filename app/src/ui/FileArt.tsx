// Pictures of files and folders, drawn for Kaiju. Small ones drop the page and keep only the
// coloured tile, because a page at 18 pixels is a grey smudge.
import type { ReactNode } from 'react'
import type { Row } from '../api'
import { extensionOf, groupOf, type FileGroup } from '../fileTypes'
import { iconPath, type IconName } from './icons'

const TILES: Record<FileGroup, [top: string, bottom: string]> = {
  pdf: ['#ff5a4d', '#d21f17'], word: ['#4a9bff', '#1659c7'], sheet: ['#3ccb78', '#12803f'], slides: ['#ff9548', '#d1500b'],
  text: ['#a3a9b5', '#6c7280'], image: ['#54c9ff', '#1b86d8'], video: ['#8b7bff', '#4b3bc4'], audio: ['#ff6b9a', '#d92663'],
  archive: ['#e6b34a', '#a8740f'], code: ['#6f7a90', '#3b4457'], app: ['#6fa8ff', '#3566d6'], font: ['#3fc7bb', '#0f7a72'],
  other: ['#b9bec8', '#868c98'],
}

// Languages people know by their colour.
const LANGUAGES: Record<string, [label: string, top: string, bottom: string]> = {
  js: ['JS', '#e8b900', '#a67c00'], mjs: ['JS', '#e8b900', '#a67c00'], cjs: ['JS', '#e8b900', '#a67c00'],
  jsx: ['JSX', '#2fb3d6', '#12728c'], ts: ['TS', '#4b93dd', '#2563a8'], tsx: ['TSX', '#4b93dd', '#2563a8'],
  py: ['PY', '#5190c9', '#2b5f8f'], rs: ['RS', '#e07a4b', '#a3421a'], go: ['GO', '#25b5d9', '#067792'],
  java: ['JV', '#ec7a3c', '#b04a10'], kt: ['KT', '#a472f0', '#6a35bd'], swift: ['SW', '#ff7d50', '#d1431a'],
  c: ['C', '#6d8fd1', '#3d5c9c'], h: ['H', '#6d8fd1', '#3d5c9c'], cpp: ['C++', '#5a86cf', '#2f5896'], cs: ['C#', '#a062c9', '#6b2f94'],
  rb: ['RB', '#e0524f', '#9c1f1d'], php: ['PHP', '#8a90cc', '#555b9c'], html: ['<>', '#f3754b', '#c23f16'],
  css: ['#', '#4d8df0', '#1f55b3'], scss: ['#', '#e07aa8', '#a83c70'], json: ['{ }', '#8f98a8', '#565f70'],
  sh: ['>_', '#59616f', '#2b303a'], ps1: ['>_', '#4a78c4', '#254a86'], bat: ['>_', '#59616f', '#2b303a'],
  sql: ['SQL', '#4fa3b8', '#226778'], vue: ['VUE', '#43c08a', '#1d7a51'], svelte: ['SV', '#ff6a42', '#c43612'],
}

// White shapes inside a 32px tile.
const GLYPHS: Record<FileGroup, ReactNode> = {
  pdf: <path className="line" d="M9 24c5-3 9-9 8.5-15-.3-2.5-3-2-2.7.4.7 5.6 5 10 10.2 11 2.3.4 2.3-2.2 0-2.3-5.5-.2-11 1.5-16 5.9Z" />,
  word: <path className="line" d="M8 10h16M8 14.7h16M8 19.3h16M8 24h9" />,
  sheet: <path className="line" d="M8 8.5h16v15H8zM8 13.5h16M8 18.5h16M14 8.5v15" />,
  slides: <><path className="line" d="M7.5 8.5h17v12h-17zM16 20.5V24M12 25h8" /><path className="line" d="M12 17v-2.5M16 17v-5M20 17v-3.5" /></>,
  text: <path className="line" d="M8 10h16M8 14.7h16M8 19.3h16M8 24h9" />,
  image: <><path className="fill" d="m6 24 7-10 5 6.5 3-3.5 5 7z" /><circle className="fill" cx="21.5" cy="10.5" r="2.5" /></>,
  video: <path className="fill" d="M12 9.2c0-1 1-1.5 1.8-1l10 6.9c.7.5.7 1.4 0 1.9l-10 6.8c-.8.5-1.8 0-1.8-1z" />,
  audio: <path className="fill" d="M13 9.5 23 7.2v12.6a3.2 2.8 0 1 1-2.2-2.7v-6L15.2 12.3v9.5A3.2 2.8 0 1 1 13 19.1z" />,
  archive: <path className="zip" d="M16 5v18" />,
  code: <path className="line" d="m12.5 11-5 5 5 5M19.5 11l5 5-5 5" />,
  app: <><path className="line" d="M7 8.5h18v15H7zM7 13h18" /><path className="line" d="M10 10.8h.01M13 10.8h.01" /></>,
  font: <path className="line" d="m9 24 7-16 7 16M11.6 18.5h8.8" />,
  other: <path className="line" d="M10 8h8l5 5v11H10zM18 8v5h5" />,
}

const FOLDER_MARKS: Record<string, IconName> = {
  desktop: 'desktop', documents: 'documents', downloads: 'downloads', pictures: 'pictures', music: 'music', videos: 'videos',
  movies: 'videos', onedrive: 'folder', code: 'projects', projects: 'projects', applications: 'apps',
}

/** One set of colours for the whole window. Each picture points here. */
export function ArtColours() {
  const blend = (id: string, [top, bottom]: string[]) => (
    <linearGradient key={id} id={id} x2="0" y2="1"><stop stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient>
  )
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        {Object.entries(TILES).map(([group, colours]) => blend(`t-${group}`, colours))}
        {Object.entries(LANGUAGES).map(([name, [, ...colours]]) => blend(`l-${name}`, colours))}
        {blend('f-back', ['#5fb4f2', '#2f8ddb'])}
        {blend('f-front', ['#94d3ff', '#52abf0'])}
        {blend('p-page', ['#ffffff', '#f1f2f5'])}
      </defs>
    </svg>
  )
}

export function FileArt({ row, small }: { row: Pick<Row, 'name' | 'kind'>; small?: boolean }): ReactNode {
  const link = row.kind.endsWith('Link') && <LinkMark />
  if (row.kind === 'folder' || row.kind === 'folderLink') {
    const mark = !small && FOLDER_MARKS[row.name.toLowerCase()]
    return (
      <svg className="art" viewBox="0 0 64 64" aria-hidden="true">
        <path className="shade" d="M5 24h54v28a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z" />
        <path fill="url(#f-back)" d="M4 14.5A5.5 5.5 0 0 1 9.5 9h11c1.7 0 3.3.7 4.4 1.9l2.8 3.1h26.8a5.5 5.5 0 0 1 5.5 5.5V34H4z" />
        <path fill="url(#f-front)" d="M4 25.5A4.5 4.5 0 0 1 8.5 21h47a4.5 4.5 0 0 1 4.5 4.5v24a5.5 5.5 0 0 1-5.5 5.5h-45A5.5 5.5 0 0 1 4 49.5z" />
        <path className="shine" d="M5 25.5A3.5 3.5 0 0 1 8.5 22h47a3.5 3.5 0 0 1 3.5 3.5" />
        {mark && <path className="emboss" transform="translate(20.5 26.5) scale(1.45)" d={iconPath(mark)} />}
        {link}
      </svg>
    )
  }
  const group = groupOf(row.name)
  const extension = extensionOf(row.name)
  const language = LANGUAGES[extension]
  const tile = (
    <>
      <rect width="32" height="32" rx="7.5" fill={`url(#${language ? `l-${extension}` : `t-${group}`})`} />
      {language
        ? <text className="letters" x="16" y={language[0].length > 2 ? 20 : 21} textAnchor="middle" fontSize={language[0].length > 2 ? 11.5 : 15}>{language[0]}</text>
        : GLYPHS[group]}
    </>
  )
  // Pictures, video, music and apps are not paper.
  const paper = !['image', 'video', 'audio', 'app'].includes(group)
  if (small || !paper) {
    return (
      <svg className="art" viewBox={small ? '-1 -1 34 34' : '-5 -5 42 42'} aria-hidden="true">
        {!small && <rect className="shade" x="0.5" y="2" width="31" height="31.5" rx="7.5" />}
        {tile}
        {link && <g transform="scale(.55) translate(0 -4)">{link}</g>}
      </svg>
    )
  }
  return (
    <svg className="art" viewBox="0 0 64 64" aria-hidden="true">
      <path className="shade" d="M10 10h44v47a4.5 4.5 0 0 1-4.5 4.5h-35A4.5 4.5 0 0 1 10 57z" />
      <path className="paper" d="M10 8a4.5 4.5 0 0 1 4.5-4.5H39l15 15V56a4.5 4.5 0 0 1-4.5 4.5h-35A4.5 4.5 0 0 1 10 56z" />
      <path className="fold" d="M39 3.5l15 15H43.5A4.5 4.5 0 0 1 39 14z" />
      {group === 'other' ? null : <g transform="translate(18.5 19) scale(.85)">{tile}</g>}
      {extension && extension.length <= 6 && (
        <text className="tag" x="32" y={group === 'other' ? 42 : 56} textAnchor="middle">{extension.toUpperCase()}</text>
      )}
      {link}
    </svg>
  )
}

const LinkMark = () => (
  <g className="link-mark">
    <circle cx="14" cy="50" r="10" />
    <path d="m10 54 7-7M12 47h5v5" />
  </g>
)
