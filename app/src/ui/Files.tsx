import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { opensAsFolder, type Order, type Row } from '../api'
import { kindOf } from '../fileTypes'
import { date, size, stemLength } from '../format'
import { FileArt, Icon } from './icons'

export type View = 'icons' | 'list'

const ROW = 24
const TILE = { width: 112, height: 116 }

export interface FilesProps {
  view: View
  total: number
  /** `undefined` while the row is still loading. */
  rowAt: (index: number) => Row | undefined
  need: (start: number, count: number) => void
  active: number
  selected: ReadonlySet<string>
  cut: ReadonlySet<string>
  renaming: string | null
  order: Order
  /** Search results come in the order they are found and show their folder. */
  searching: boolean
  onOrder: (by: Order['by']) => void
  onPick: (index: number, how: 'one' | 'toggle' | 'range') => void
  onClear: () => void
  onOpen: (row: Row) => void
  onRename: (row: Row, name: string) => void
  onRenameEnd: () => void
  onMenu: (at: { x: number; y: number }) => void
  onDrop: (items: string[], folder: string, copy: boolean) => void
  onColumns: (columns: number) => void
}

/** Draws only the rows on screen, so a folder with 100,000 files scrolls like one with ten. */
export function Files(props: FilesProps) {
  const { view, total, rowAt, need, active, selected } = props
  const box = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState({ top: 0, width: 800, height: 600 })
  const [target, setTarget] = useState<string | null>(null)
  const list = view === 'list'
  const columns = list ? 1 : Math.max(1, Math.floor((frame.width - 16) / TILE.width))
  const height = list ? ROW : TILE.height
  const lines = Math.ceil(total / columns)
  const firstLine = Math.max(0, Math.floor(frame.top / height) - 4)
  const lastLine = Math.min(lines, Math.ceil((frame.top + frame.height) / height) + 4)
  const start = firstLine * columns
  const end = Math.min(total, lastLine * columns)

  useEffect(() => need(start, end - start), [need, start, end])
  useEffect(() => props.onColumns(columns), [columns, props.onColumns])

  useLayoutEffect(() => {
    const element = box.current!
    const measure = () => setFrame({ top: element.scrollTop, width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = box.current!
    if (active < 0) return
    const top = Math.floor(active / columns) * height
    if (top < element.scrollTop) element.scrollTop = top
    else if (top + height > element.scrollTop + element.clientHeight) element.scrollTop = top + height - element.clientHeight
  }, [active, columns, height])

  const items = []
  for (let index = start; index < end; index++) {
    const row = rowAt(index)
    const style = list
      ? { top: index * ROW, height: ROW }
      : { top: Math.floor(index / columns) * TILE.height, left: 8 + (index % columns) * TILE.width, width: TILE.width, height: TILE.height }
    if (!row) {
      items.push(<div key={index} className="item loading" style={style} />)
      continue
    }
    const chosen = selected.has(row.path)
    const folder = opensAsFolder(row)
    const details = [kindOf(row.name, row.kind), row.size !== null && size(row.size)].filter(Boolean).join(', ')
    items.push(
      <div key={row.path} id={`item-${index}`} role="option" aria-selected={chosen} aria-setsize={total} aria-posinset={index + 1}
        aria-label={`${row.name}, ${details}`}
        className={['item', index === active && 'active', row.hidden && 'faint', props.cut.has(row.path) && 'faint', target === row.path && 'target'].filter(Boolean).join(' ')}
        style={style}
        draggable={props.renaming !== row.path}
        onPointerDown={(event) => {
          event.stopPropagation()
          if (event.button === 2 && chosen) return
          // Keep the whole selection until the button is released, so it can be dragged.
          if (chosen && !event.shiftKey && !event.ctrlKey && !event.metaKey) return
          props.onPick(index, event.shiftKey ? 'range' : event.ctrlKey || event.metaKey ? 'toggle' : 'one')
        }}
        onClick={(event) => {
          if (chosen && selected.size > 1 && !event.shiftKey && !event.ctrlKey && !event.metaKey) props.onPick(index, 'one')
        }}
        onDoubleClick={() => props.onOpen(row)}
        onDragStart={(event) => {
          event.dataTransfer.setData('application/x-kaiju', JSON.stringify(chosen ? [...selected] : [row.path]))
          event.dataTransfer.effectAllowed = 'copyMove'
        }}
        onDragOver={folder && !chosen ? (event) => {
          if (!event.dataTransfer.types.includes('application/x-kaiju')) return
          event.preventDefault()
          event.dataTransfer.dropEffect = event.ctrlKey || event.altKey ? 'copy' : 'move'
          setTarget(row.path)
        } : undefined}
        onDragLeave={() => setTarget(null)}
        onDrop={folder ? (event) => {
          event.preventDefault()
          setTarget(null)
          const data = event.dataTransfer.getData('application/x-kaiju')
          if (data) props.onDrop(JSON.parse(data), row.path, event.ctrlKey || event.altKey)
        } : undefined}>
        <FileArt row={row} />
        {props.renaming === row.path
          ? <NameField row={row} onSave={(name) => props.onRename(row, name)} onEnd={props.onRenameEnd} />
          : <span className="name" title={row.name}>{row.name}</span>}
        {list && <>
          <span className="cell">{row.modified === null ? '' : date(row.modified)}</span>
          <span className="cell number">{row.size === null ? '' : size(row.size)}</span>
          <span className="cell">{kindOf(row.name, row.kind)}</span>
        </>}
      </div>,
    )
  }

  const heading = (by: Order['by'], label: string) => {
    const on = props.order.by === by && !props.searching
    return (
      <button key={by} disabled={props.searching} onClick={() => props.onOrder(by)}
        aria-label={`Sort by ${label.toLowerCase()}${on ? (props.order.descending ? ', now descending' : ', now ascending') : ''}`}>
        {label}{on && <Icon name={props.order.descending ? 'down' : 'up'} />}
      </button>
    )
  }

  return (
    <div className={`files ${view}`}>
      {list && <div className="headings">{heading('name', 'Name')}{heading('modified', 'Date modified')}{heading('size', 'Size')}{heading('kind', 'Kind')}</div>}
      <div ref={box} className="scroll" role="listbox" aria-label="Files" aria-multiselectable="true" tabIndex={0}
        aria-activedescendant={active >= 0 ? `item-${active}` : undefined}
        onScroll={(event) => setFrame({ top: event.currentTarget.scrollTop, width: event.currentTarget.clientWidth, height: event.currentTarget.clientHeight })}
        onPointerDown={props.onClear}
        onContextMenu={(event) => { event.preventDefault(); props.onMenu({ x: event.clientX, y: event.clientY }) }}>
        <div className="canvas" role="presentation" style={{ height: lines * height }}>{items}</div>
      </div>
    </div>
  )
}

function NameField({ row, onSave, onEnd }: { row: Row; onSave: (name: string) => void; onEnd: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    ref.current!.focus()
    ref.current!.setSelectionRange(0, stemLength(row.name, opensAsFolder(row)))
  }, [row])
  const finish = (save: boolean) => {
    if (finished.current) return
    finished.current = true
    const name = ref.current!.value
    if (save && name !== row.name) onSave(name)
    onEnd()
  }
  return (
    <input ref={ref} className="rename" aria-label={`New name for ${row.name}`} defaultValue={row.name} spellCheck={false}
      onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') finish(true)
        if (event.key === 'Escape') finish(false)
      }} />
  )
}
