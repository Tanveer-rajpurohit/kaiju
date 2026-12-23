import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, asFailure, type Failure, type Folder, type Order, type Row } from './api'

const PAGE = 200
const NONE: ReadonlySet<string> = new Set()

export interface History { paths: string[]; at: number }
/** Kaiju's own pages live in the history too, so back and forward work between them and folders. */
export const PAGES = { home: 'kaiju:home', space: 'kaiju:space', projects: 'kaiju:projects', apps: 'kaiju:apps' }
export const isPage = (path: string | null) => !!path?.startsWith('kaiju:')

/** One open folder: where it is, its rows, its history and what is selected. */
export function usePane(id: string, history: History, setHistory: (change: (old: History) => History) => void, hidden: boolean, order: Order) {
  const [folder, setFolder] = useState<Folder | null>(null)
  const [problem, setProblem] = useState<Failure | null>(null)
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState(NONE)
  const [active, setActive] = useState(-1)
  const [results, setResults] = useState<Row[] | null>(null)
  const [version, setVersion] = useState(0)
  const pages = useRef(new Map<number, Row[]>())
  const asked = useRef(new Set<number>())
  const turn = useRef(0)
  const anchor = useRef(-1)
  const reveal = useRef<string | null>(null)
  const path = history.paths[history.at] ?? null
  /** The folder whose rows can be selected. The one before it may stay on screen while this one opens. */
  const ready = useRef<string | null>(null)
  const searches = useRef(0)
  const searching = useRef(false)

  /** Nothing may stay selected once it is out of sight, or Delete would act on it. */
  const stopSearch = useCallback(() => {
    if (!searching.current) return
    searching.current = false
    searches.current++
    setResults(null)
    setSelected(NONE)
    setActive(-1)
    anchor.current = -1
    void api.cancel('search')
  }, [])

  const load = useCallback(async (target: string, keep: boolean) => {
    const mine = ++turn.current
    const current = () => mine === turn.current
    setLoading(true)
    setProblem(null)
    try {
      let complete = false
      if (!keep) {
        // Fills the screen early where describing every file is slow.
        void api.firstRows(target, hidden, order).then((rows) => {
          if (!rows || !current() || complete) return
          pages.current = new Map([[0, rows]])
          setFolder((old) => ({ path: target, name: '', parent: null, trail: old?.trail ?? [], total: rows.length, unreadable: 0, rows }))
        }).catch(() => {})
      }
      const opened = await api.openFolder(id, target, hidden, order)
      complete = true
      if (!current()) return
      ready.current = target
      pages.current = new Map([[0, opened.rows]])
      asked.current = new Set([0])
      setFolder(opened)
      if (reveal.current) {
        const wanted = reveal.current
        reveal.current = null
        const all = opened.total > PAGE ? await api.paths(id, 0, opened.total) : opened.rows.map((row) => row.path)
        if (!current()) return
        setActive(all.indexOf(wanted))
        if (all.includes(wanted)) setSelected((old) => (old.has(wanted) ? old : new Set([wanted])))
        anchor.current = all.indexOf(wanted)
      }
    } catch (error) {
      const failure = asFailure(error)
      if (!current() || failure.kind === 'cancelled') return
      ready.current = null
      setFolder(null)
      setProblem(failure)
    } finally {
      if (current()) setLoading(false)
      setVersion((n) => n + 1)
    }
  }, [id, hidden, order])

  const lastPath = useRef<string | null>(null)
  useEffect(() => {
    const same = lastPath.current === path
    lastPath.current = path
    if (!same) {
      stopSearch()
      ready.current = null
      setSelected(NONE)
      setActive(-1)
      anchor.current = -1
    }
    if (!path || isPage(path)) {
      turn.current++
      setFolder(null)
      setProblem(null)
      setLoading(false)
      return
    }
    void load(path, same)
  }, [path, load, stopSearch])

  // Actions finish later, when another folder may be open, so they ask for the newest values.
  const newest = useRef({ path, load })
  newest.current = { path, load }

  const total = results ? results.length : folder?.total ?? 0
  const rowAt = useCallback(
    (index: number) => (results ? results[index] : pages.current.get(Math.floor(index / PAGE))?.[index % PAGE]),
    // `version` changes when a page arrives.
    [results, version, folder],
  )
  const need = useCallback((from: number, count: number) => {
    if (results || count <= 0) return
    const mine = turn.current
    for (let page = Math.floor(from / PAGE); page * PAGE < from + count; page++) {
      if (asked.current.has(page) || !asked.current.size) continue
      asked.current.add(page)
      void api.rows(id, page * PAGE, PAGE).then((rows) => {
        if (mine !== turn.current) return
        pages.current.set(page, rows)
        setVersion((n) => n + 1)
      })
    }
  }, [id, results, folder])

  const pathsIn = async (from: number, to: number) => {
    const [low, high] = [Math.min(from, to), Math.max(from, to)]
    return results ? results.slice(low, high + 1).map((row) => row.path) : api.paths(id, low, high - low + 1)
  }

  const canSelect = () => !!results || (!!path && ready.current === path)
  const sameView = () => {
    const [folder, search] = [newest.current.path, searches.current]
    return () => newest.current.path === folder && searches.current === search
  }

  const pick = async (index: number, how: 'one' | 'toggle' | 'range') => {
    if (index < 0 || index >= total || !canSelect()) return
    setActive(index)
    const still = sameView()
    if (how === 'range' && anchor.current >= 0) {
      const paths = await pathsIn(anchor.current, index)
      if (still()) setSelected(new Set(paths))
      return
    }
    anchor.current = index
    const [found] = rowAt(index) ? [rowAt(index)!.path] : await pathsIn(index, index)
    if (!found || !still()) return
    setSelected((old) => {
      if (how !== 'toggle') return new Set([found])
      const next = new Set(old)
      if (!next.delete(found)) next.add(found)
      return next
    })
  }

  /** Opens a folder, with one of its items selected when `select` is given. */
  const go = (to: string, select?: string) => {
    reveal.current = select ?? null
    if (to === path) {
      stopSearch()
      if (select) void load(to, true)
      return
    }
    setHistory(({ paths, at }) => ({ paths: [...paths.slice(0, at + 1), to], at: at + 1 }))
  }

  const search = async (words: string, where = path) => {
    if (!path || !where || isPage(where)) return null
    if (!words.trim()) {
      stopSearch()
      return null
    }
    const found: Row[] = []
    searching.current = true
    setSelected(NONE)
    setActive(-1)
    setResults([])
    const mine = ++searches.current
    const summary = await api.search(where, words, hidden, (rows) => {
      if (mine !== searches.current) return
      found.push(...rows)
      setResults([...found])
    })
    return mine === searches.current ? summary : null
  }
  return {
    id, path, folder, problem, loading, selected, active, total, results, rowAt, need, pick, go, search,
    canBack: history.at > 0,
    canForward: history.at < history.paths.length - 1,
    back: () => setHistory((h) => ({ ...h, at: Math.max(0, h.at - 1) })),
    forward: () => setHistory((h) => ({ ...h, at: Math.min(h.paths.length - 1, h.at + 1) })),
    clearSelection: useCallback(() => setSelected(NONE), []),
    selectAll: async () => {
      if (!total || !canSelect()) return
      const still = sameView()
      const paths = await pathsIn(0, total - 1)
      if (still()) setSelected(new Set(paths))
    },
    stopSearch,
    /** Gives up on a folder that takes too long. */
    stopLoading: () => {
      turn.current++
      setLoading(false)
      void api.cancel(`open ${id}`)
      if (history.at > 0) setHistory((h) => ({ ...h, at: h.at - 1 }))
      else setProblem({ kind: 'cancelled', message: 'You stopped opening this folder.' })
    },
    /**
     * Reads the open folder again after an action. `made` is selected when this is the folder it was
     * made in, and `gone` can no longer be selected.
     */
    refresh: async ({ made, folder: madeIn, gone }: { made?: string[]; folder?: string | null; gone?: string[] } = {}) => {
      const { path: open, load: read } = newest.current
      if (!open || isPage(open)) return
      if (gone?.length) setSelected((old) => (gone.some((item) => old.has(item)) ? new Set([...old].filter((item) => !gone.includes(item))) : old))
      if (made?.length && madeIn === open && !searching.current) {
        setSelected(new Set(made))
        reveal.current = made[0]!
      }
      await read(open, true)
    },
    selectedRow: useMemo(() => (active >= 0 ? rowAt(active) : undefined), [active, rowAt]),
  }
}
