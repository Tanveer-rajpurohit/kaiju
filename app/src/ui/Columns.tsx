import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, opensAsFolder, type Folder, type Order, type Row } from '../api'
import { Facts } from './Details'
import { NarrowList, type FilesProps } from './Files'

const PAGE = 200
const NONE: ReadonlySet<string> = new Set()
const nothing = () => {}

/** A column beside the current folder: one above it, or a look into the selected one. */
function SideColumn({ id, folder, marked, hidden, order, home, onPick, onOpen }: {
  id: string; folder: string; marked: string | null; hidden: boolean; order: Order; home: string; onPick: (row: Row) => void; onOpen: (row: Row) => void
}) {
  const [opened, setOpened] = useState<Folder | null>(null)
  const [at, setAt] = useState(-1)
  const [, redraw] = useState(0)
  const pages = useRef(new Map<number, Row[]>())
  useEffect(() => {
    let current = true
    pages.current = new Map()
    api.openFolder(id, folder, hidden, order).then(async (next) => {
      const all = marked ? await api.paths(id, 0, next.total) : []
      if (!current) return
      pages.current.set(0, next.rows)
      setOpened(next)
      setAt(marked ? all.indexOf(marked) : -1)
    }).catch(() => current && setOpened(null))
    return () => { current = false }
  }, [id, folder, hidden, order, marked])
  const props: FilesProps = {
    id, label: opened?.name || folder, total: opened?.total ?? 0, active: at, selected: marked ? new Set([marked]) : NONE, cut: NONE, renaming: null,
    order, words: null, home, folder: null,
    rowAt: (index) => pages.current.get(Math.floor(index / PAGE))?.[index % PAGE],
    need: (from, count) => {
      for (let page = Math.floor(from / PAGE); count > 0 && page * PAGE < from + count; page++) {
        if (pages.current.has(page) || !opened) continue
        pages.current.set(page, [])
        const mine = pages.current
        void api.rows(id, page * PAGE, PAGE).then((rows) => { mine.set(page, rows); redraw((n) => n + 1) })
      }
    },
    onPick: (index) => { const row = props.rowAt(index); if (row) onPick(row) },
    onOpen, onOrder: nothing, onClear: nothing, onRename: nothing, onRenameEnd: nothing, onMenu: nothing, onDrop: nothing, onColumns: nothing,
  }
  return <div className="column side"><NarrowList {...props} /></div>
}

/** Finder's columns: the folders above on the left, and what is selected on the right. */
export function ColumnView({ files, row, trail, hidden, onGo }: {
  files: FilesProps; row: Row | undefined; trail: { path: string }[]; hidden: boolean; onGo: (folder: string, select?: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const inside = row && opensAsFolder(row) && files.selected.size === 1 ? row : null
  useLayoutEffect(() => {
    box.current!.scrollLeft = box.current!.scrollWidth
  }, [files.folder, inside?.path])
  const above = trail.slice(0, -1)
  return (
    <div className="columns" ref={box}>
      {above.map((step, at) => (
        <SideColumn key={step.path} id={`${files.id}-above-${at}`} folder={step.path} marked={trail[at + 1]!.path} hidden={hidden} order={files.order} home={files.home}
          onPick={(picked) => onGo(step.path, picked.path)} onOpen={files.onOpen} />
      ))}
      <div className="column"><NarrowList {...files} /></div>
      {inside
        ? <SideColumn key={inside.path} id={`${files.id}-inside`} folder={inside.path} marked={null} hidden={hidden} order={files.order} home={files.home}
            onPick={(picked) => onGo(inside.path, picked.path)} onOpen={files.onOpen} />
        : row && files.selected.size === 1 && <div className="column facts"><Facts row={row} home={files.home} /></div>}
    </div>
  )
}
