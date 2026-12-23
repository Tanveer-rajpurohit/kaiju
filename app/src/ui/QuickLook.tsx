import { useEffect, useRef } from 'react'
import { type Row } from '../api'
import { kindOf } from '../fileTypes'
import { size } from '../format'
import { Icon } from './icons'
import { Preview } from './Preview'

/** Grows from the selected file, as if the file itself opened. */
export function QuickLook({ row, from, onClose, onStep, onOpen }: {
  row: Row; from: DOMRect | null; onClose: () => void; onStep: (step: number) => void; onOpen: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Space and the arrows work at once, and no button looks chosen.
    dialog.focus()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const box = dialog.getBoundingClientRect()
    const start = from && !still
      ? `translate(${from.x + from.width / 2 - box.x - box.width / 2}px, ${from.y + from.height / 2 - box.y - box.height / 2}px) scale(${Math.max(0.05, from.width / box.width)})`
      : 'none'
    dialog.animate([{ transform: start, opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="quick-look" tabIndex={-1} aria-label={`Quick look at ${row.name}`}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === ref.current) onClose() }}
      onKeyDown={(event) => {
        const inText = (event.target as HTMLElement).closest('.preview.text')
        if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); onClose() }
        if (event.key === 'ArrowRight' || (event.key === 'ArrowDown' && !inText)) { event.preventDefault(); onStep(1) }
        if (event.key === 'ArrowLeft' || (event.key === 'ArrowUp' && !inText)) { event.preventDefault(); onStep(-1) }
        event.stopPropagation()
      }}>
      <header>
        <button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        <h2>{row.name}</h2>
        <span>{kindOf(row.name, row.kind)}{row.size !== null && `, ${size(row.size)}`}</span>
        <button className="button" onClick={onOpen}>Open</button>
      </header>
      <Preview key={row.path} row={row} size={1600} />
    </dialog>
  )
}
