import { useEffect, useState } from 'react'
import { api } from './api'

const known = new Map<string, number>()
let last: Promise<unknown> = Promise.resolve()

/** Measures one folder at a time, so the disk stays free for the user. */
export function useFolderSize(path: string | null, version: number | null): number | null {
  const key = `${path}|${version}`
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!path || known.has(key)) return
    let wanted = true
    // A folder that scrolls past quickly is never measured.
    const timer = setTimeout(() => {
      last = last.then(async () => {
        if (!wanted) return
        const size = await api.folderSize(path, 'folder size').catch(() => null)
        if (size === null) return
        known.set(key, size)
        redraw((n) => n + 1)
      })
    }, 250)
    return () => {
      wanted = false
      clearTimeout(timer)
    }
  }, [key, path])
  return known.get(key) ?? null
}
