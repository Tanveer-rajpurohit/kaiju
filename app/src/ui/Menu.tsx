import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface Action {
  label: string
  keys?: string
  run: () => void
  disabled?: boolean
  /** Draws a line above. */
  group?: boolean
}

export function Menu({ at, actions, onClose }: { at: { x: number; y: number }; actions: Action[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState(at)

  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect()
    // Stay inside the window.
    setPlace({ x: Math.max(4, Math.min(at.x, innerWidth - box.width - 4)), y: Math.max(4, Math.min(at.y, innerHeight - box.height - 4)) })
    ref.current!.querySelector<HTMLElement>('button:enabled')?.focus()
  }, [at])

  useEffect(() => {
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    addEventListener('pointerdown', outside, true)
    addEventListener('blur', onClose)
    return () => {
      removeEventListener('pointerdown', outside, true)
      removeEventListener('blur', onClose)
    }
  }, [onClose])

  const onKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation()
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      return onClose()
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const buttons = [...ref.current!.querySelectorAll<HTMLElement>('button:enabled')]
    const now = buttons.indexOf(document.activeElement as HTMLElement)
    buttons[(now + step + buttons.length) % buttons.length]?.focus()
  }

  return (
    <div ref={ref} className="menu" role="menu" style={{ left: place.x, top: place.y }} onKeyDown={onKeyDown}>
      {actions.map((action) => (
        <button key={action.label} role="menuitem" className={action.group ? 'group' : undefined} disabled={action.disabled}
          onClick={() => { onClose(); action.run() }}>
          <span>{action.label}</span>
          {action.keys && <kbd>{action.keys}</kbd>}
        </button>
      ))}
    </div>
  )
}
