import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { opensAsFolder, type Order, type Row } from '../api'
import { kindOf } from '../fileTypes'
import { date, marked, placeOf, size, stemLength } from '../format'
import { useSettings } from '../settings'
import { useFolderSize } from '../sizes'
import { Icon } from './icons'
import { Picture } from './Picture'

const DRAGGED = 'application/x-kaiju'

export interface FilesProps {
  /** Different for each pane, so items never share an id. */
  id: string
  label: string
  total: number
  /** `undefined` while the row is still loading. */
  rowAt: (index: number) => Row | undefined
  need: (start: number, count: number) => void
  active: number
  selected: ReadonlySet<string>
  cut: ReadonlySet<string>
  renaming: string | null
  order: Order
  /** The searched words. Results show where each one is. */
  words: string | null
  home: string
  folder: string | null
  onOrder: (by: Order['by']) => void
  onPick: (index: number, how: 'one' | 'toggle' | 'range') => void
  onClear: () => void
  onOpen: (row: Row) => void
  onRename: (row: Row, name: string) => void
  onRenameEnd: () => void
  onMenu: (at: { x: number; y: number }) => void
  onDrop: (items: string[], folder: string, copy: boolean) => void
  /** How far the up and down keys move. */
  onColumns: (columns: number) => void
}

/** What a folder needs to accept dragged files. */
export function dropTarget(folder: string | null, onDrop: FilesProps['onDrop'], mark: (on: boolean) => void) {
  if (!folder) return {}
  return {
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAGGED)) return
      event.preventDefault()
      event.stopPropagation()
      event.dataTransfer.dropEffect = event.ctrlKey || event.altKey ? 'copy' : 'move'
      mark(true)
    },
    onDragLeave: () => mark(false),
    onDrop: (event: React.DragEvent) => {
      const data = event.dataTransfer.getData(DRAGGED)
      mark(false)
      if (!data) return
      event.preventDefault()
      event.stopPropagation()
      onDrop(JSON.parse(data), folder, event.ctrlKey || event.altKey)
    },
  } as const
}

/** One file or folder: selecting, opening, dragging and dropping are the same in every view. */
export function Item({ props, row, index, style, className, children }: {
  props: FilesProps; row: Row; index: number; style: CSSProperties; className?: string; children: ReactNode
}) {
  const [target, setTarget] = useState(false)
  const chosen = props.selected.has(row.path)
  const folder = opensAsFolder(row)
  const plain = (event: React.MouseEvent) => !event.shiftKey && !event.ctrlKey && !event.metaKey
  const details = [kindOf(row.name, row.kind), row.size !== null && size(row.size), props.words !== null && `in ${placeOf(row.path, props.home).join(', ')}`]
  return (
    <div id={`${props.id}-${index}`} role="option" aria-selected={chosen} aria-setsize={props.total} aria-posinset={index + 1}
      aria-label={`${row.name}, ${details.filter(Boolean).join(', ')}`}
      className={['item', className, index === props.active && 'active', (row.hidden || props.cut.has(row.path)) && 'faint', target && 'target'].filter(Boolean).join(' ')}
      style={style}
      draggable={props.renaming !== row.path}
      onPointerDown={(event) => {
        event.stopPropagation()
        if (event.button === 2 && chosen) return
        // Keep the whole selection until the button is released, so it can be dragged.
        if (chosen && plain(event)) return
        props.onPick(index, event.shiftKey ? 'range' : plain(event) ? 'one' : 'toggle')
      }}
      onClick={(event) => {
        if (chosen && props.selected.size > 1 && plain(event)) props.onPick(index, 'one')
      }}
      onDoubleClick={() => props.onOpen(row)}
      onDragStart={(event) => {
        event.dataTransfer.setData(DRAGGED, JSON.stringify(chosen ? [...props.selected] : [row.path]))
        event.dataTransfer.effectAllowed = 'copyMove'
      }}
      {...dropTarget(folder && !chosen ? row.path : null, props.onDrop, setTarget)}>
      {children}
    </div>
  )
}

export function Name({ props, row }: { props: FilesProps; row: Row }) {
  if (props.renaming === row.path) return <NameField row={row} onSave={(name) => props.onRename(row, name)} onEnd={props.onRenameEnd} />
  return (
    <span className="name" title={row.name}>
      {props.words ? marked(row.name, props.words).map((part, at) => (part.hit ? <mark key={at}>{part.text}</mark> : part.text)) : row.name}
    </span>
  )
}

/** The scrolling box. It draws only what is on screen, so 100,000 files scroll like ten. */
export function Scroller({ props, cell, columns, across, children }: {
  props: FilesProps
  cell: { width: number; height: number }
  columns: (width: number) => number
  /** Scrolls sideways, in one line. */
  across?: boolean
  children: (index: number, style: CSSProperties) => ReactNode
}) {
  const { total, active, need } = props
  const box = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState({ at: 0, width: 800, height: 600 })
  const [target, setTarget] = useState(false)
  const perLine = across ? 1 : columns(frame.width)
  const step = across ? cell.width : cell.height
  const shown = across ? frame.width : frame.height
  const lines = Math.ceil(total / perLine)
  const start = Math.max(0, Math.floor(frame.at / step) - 3) * perLine
  const end = Math.min(total, (Math.ceil((frame.at + shown) / step) + 3) * perLine)

  useEffect(() => need(start, end - start), [need, start, end])
  useEffect(() => props.onColumns(perLine), [perLine, props.onColumns])

  const measure = () => {
    const element = box.current!
    setFrame({ at: across ? element.scrollLeft : element.scrollTop, width: element.clientWidth, height: element.clientHeight })
  }
  useLayoutEffect(() => {
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [across])

  useLayoutEffect(() => {
    const element = box.current!
    if (active < 0) return
    const at = Math.floor(active / perLine) * step
    const key = across ? 'scrollLeft' : 'scrollTop'
    const view = across ? element.clientWidth : element.clientHeight
    if (at < element[key]) element[key] = at
    else if (at + step > element[key] + view) element[key] = at + step - view + 8
  }, [active, perLine, step, across])

  const gap = across ? 0 : Math.max(0, (frame.width - 24 - perLine * cell.width) / perLine)
  const items = []
  for (let index = start; index < end; index++) {
    const line = Math.floor(index / perLine)
    items.push(children(index, across
      ? { left: index * step, width: step, height: cell.height }
      : perLine === 1
        ? { top: line * step, height: step }
        : { top: line * step, left: 12 + (index % perLine) * (cell.width + gap) + gap / 2, width: cell.width, height: step }))
  }
  return (
    <div ref={box} className={`scroll${target ? ' target' : ''}`} role="listbox" aria-label={props.label} aria-multiselectable="true" tabIndex={0}
      aria-orientation={across ? 'horizontal' : undefined}
      aria-activedescendant={active >= 0 ? `${props.id}-${active}` : undefined}
      onScroll={measure}
      onWheel={across ? (event) => { box.current!.scrollLeft += event.deltaY || event.deltaX } : undefined}
      onPointerDown={props.onClear}
      onContextMenu={(event) => { event.preventDefault(); props.onMenu({ x: event.clientX, y: event.clientY }) }}
      {...dropTarget(props.words === null ? props.folder : null, props.onDrop, setTarget)}>
      <div className="canvas" role="presentation" style={across ? { width: total * step, height: cell.height } : { height: lines * step }}>{items}</div>
    </div>
  )
}

const loading = (index: number, style: CSSProperties) => <div key={index} className="item loading" style={style}><i /><i /></div>

export function IconView(props: FilesProps) {
  const { iconSize } = useSettings()
  const cell = { width: iconSize + 40, height: iconSize + 56 }
  return (
    <div className="files icons" style={{ '--art': `${iconSize}px` } as CSSProperties}>
      <Scroller props={props} cell={cell} columns={(width) => Math.max(1, Math.floor((width - 24) / cell.width))}>
        {(index, style) => {
          const row = props.rowAt(index)
          return row ? (
            <Item key={row.path} props={props} row={row} index={index} style={style}>
              <Picture row={row} size={iconSize} />
              <Name props={props} row={row} />
            </Item>
          ) : loading(index, style)
        }}
      </Scroller>
    </div>
  )
}

function Size({ row }: { row: Row }) {
  const { folderSizes } = useSettings()
  const measured = useFolderSize(folderSizes && row.kind === 'folder' ? row.path : null, row.modified)
  const bytes = row.size ?? measured
  return <span className="cell number">{bytes === null ? (folderSizes && row.kind === 'folder' ? '…' : '') : size(bytes)}</span>
}

export function ListView(props: FilesProps) {
  const heading = (by: Order['by'], label: string) => {
    const on = props.order.by === by
    return (
      <button key={by} onClick={() => props.onOrder(by)}
        aria-label={`Sort by ${label.toLowerCase()}${on ? (props.order.descending ? ', now descending' : ', now ascending') : ''}`}>
        {label}{on && <Icon name={props.order.descending ? 'down' : 'up'} />}
      </button>
    )
  }
  return (
    <div className="files list">
      <div className="headings">{heading('name', 'Name')}{heading('modified', 'Date modified')}{heading('size', 'Size')}{heading('kind', 'Kind')}</div>
      <Scroller props={props} cell={{ width: 0, height: 28 }} columns={() => 1}>
        {(index, style) => {
          const row = props.rowAt(index)
          return row ? (
            <Item key={row.path} props={props} row={row} index={index} style={style} className={index % 2 ? 'odd' : ''}>
              <Picture row={row} size={20} />
              <Name props={props} row={row} />
              <span className="cell">{row.modified === null ? '' : date(row.modified)}</span>
              <Size row={row} />
              <span className="cell">{kindOf(row.name, row.kind)}</span>
            </Item>
          ) : loading(index, style)
        }}
      </Scroller>
    </div>
  )
}

/** Each result says where it is, so five files with one name can be told apart. */
export function Results(props: FilesProps) {
  return (
    <div className="files results">
      <Scroller props={props} cell={{ width: 0, height: 52 }} columns={() => 1}>
        {(index, style) => {
          const row = props.rowAt(index)
          return row ? (
            <Item key={row.path} props={props} row={row} index={index} style={style}>
              <Picture row={row} size={32} />
              <span className="what">
                <Name props={props} row={row} />
                <span className="place" title={row.path}><Place path={row.path} home={props.home} /></span>
              </span>
              <span className="cell">{row.modified === null ? '' : date(row.modified)}</span>
              <span className="cell number">{row.size === null ? 'Folder' : size(row.size)}</span>
            </Item>
          ) : loading(index, style)
        }}
      </Scroller>
    </div>
  )
}

export const Place = ({ path, home }: { path: string; home: string }) => (
  <>{placeOf(path, home).map((part, at) => <span key={at}>{part}</span>)}</>
)

/** One narrow list, as used by the column view. */
export function NarrowList(props: FilesProps) {
  return (
    <div className="files narrow">
      <Scroller props={props} cell={{ width: 0, height: 28 }} columns={() => 1}>
        {(index, style) => {
          const row = props.rowAt(index)
          return row ? (
            <Item key={row.path} props={props} row={row} index={index} style={style}>
              <Picture row={row} size={20} />
              <Name props={props} row={row} />
              {opensAsFolder(row) && <Icon name="forward" />}
            </Item>
          ) : loading(index, style)
        }}
      </Scroller>
    </div>
  )
}

export function Filmstrip(props: FilesProps) {
  return (
    <div className="files film">
      <Scroller props={props} cell={{ width: 96, height: 100 }} columns={() => 1} across>
        {(index, style) => {
          const row = props.rowAt(index)
          return row ? (
            <Item key={row.path} props={props} row={row} index={index} style={style}>
              <Picture row={row} size={56} />
              <Name props={props} row={row} />
            </Item>
          ) : loading(index, style)
        }}
      </Scroller>
    </div>
  )
}

function NameField({ row, onSave, onEnd }: { row: Row; onSave: (name: string) => void; onEnd: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    ref.current!.focus()
    ref.current!.setSelectionRange(0, stemLength(row.name, opensAsFolder(row)))
  }, [row.path])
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
