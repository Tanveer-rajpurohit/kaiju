export type Kind = 'folder' | 'file' | 'folderLink' | 'fileLink' | 'brokenLink'

export interface Row {
  /** Send back unchanged. It can hold a coded path that is not meant to be shown. */
  path: string
  name: string
  kind: Kind
  size: number | null
  modified: number | null
  hidden: boolean
}

export interface Order {
  by: 'name' | 'modified' | 'size' | 'kind'
  descending: boolean
  foldersFirst: boolean
}

export interface Folder {
  path: string
  name: string
  parent: string | null
  trail: { name: string; path: string }[]
  total: number
  unreadable: number
  rows: Row[]
}

export type ProblemKind =
  | 'clash' | 'refused' | 'missing' | 'noPermission' | 'inUse' | 'full' | 'cancelled' | 'other'

export interface Failure {
  kind: ProblemKind
  message: string
}

export interface Outcome {
  placed: string[]
  finished: number
  failed: (Failure & { item: string })[]
  cancelled: boolean
}

export type PlaceIcon = 'home' | 'desktop' | 'documents' | 'downloads' | 'pictures' | 'music' | 'videos'

export interface Places {
  home: string
  favourites: { icon: PlaceIcon; name: string; path: string }[]
  drives: { name: string; path: string; total: number; free: number }[]
}

export type Importance = 'safeToClear' | 'yourChoice' | 'keep'

export interface SpaceItem {
  path: string
  name: string
  size: number
  files: number
  isFolder: boolean
  importance: Importance
  reason: string
}

export interface Measured extends SpaceItem {
  items: SpaceItem[]
  unreadable: number
  /** The first of them, by name. */
  unread: string[]
}

export type OnClash = 'ask' | 'keepBoth' | 'replace'

export interface About {
  size: number
  created: number | null
  modified: number | null
  pixels: [width: number, height: number] | null
  items: number | null
  locked: boolean
}

export interface Project {
  path: string
  name: string
  language: string | null
  branch: string | null
  edited: number | null
  last_used: number | null
}

export interface InstalledApp {
  name: string
  maker: string
  path: string | null
  icon: string | null
  size: number
  data: number
  data_path: string | null
  guessed: boolean
  unreadable: number
  importance: Importance
  reason: string
}

export interface Api {
  /** True when the system can give the real icon of an app or a file type. */
  hasIcons: boolean
  /** The address of a small photo or a real icon. */
  picture(kind: 'photo' | 'icon', path: string, size: number, version?: number | null): string
  about(item: string): Promise<About>
  text(item: string): Promise<{ text: string; cut: boolean } | null>
  folderSize(folder: string, job: string): Promise<number>
  /** The next row whose name starts with `text`, from `start` and then around. */
  jump(pane: string, start: number, text: string): Promise<number | null>
  project(folder: string): Promise<Project | null>
  findProjects(roots: string[], onFound: (project: Project) => void): Promise<void>
  tools(): Promise<{ editor: string | null }>
  openIn(tool: 'editor' | 'terminal', folder: string): Promise<void>
  apps(onFound: (app: InstalledApp) => void): Promise<void>
  manageApps(): Promise<void>
  places(): Promise<Places>
  firstRows(folder: string, hidden: boolean, order: Order): Promise<Row[] | null>
  openFolder(pane: string, folder: string, hidden: boolean, order: Order): Promise<Folder>
  rows(pane: string, start: number, count: number): Promise<Row[]>
  paths(pane: string, start: number, count: number): Promise<string[]>
  newFolder(folder: string, name: string): Promise<string | null>
  rename(item: string, name: string): Promise<string | null>
  duplicate(items: string[]): Promise<Outcome>
  remove(items: string[]): Promise<Outcome>
  transfer(
    job: string, items: string[], folder: string, moving: boolean, clash: OnClash,
    onBytes: (bytes: number) => void,
  ): Promise<Outcome>
  undo(): Promise<boolean>
  cancel(job: string): Promise<void>
  search(
    folder: string, words: string, hidden: boolean, onRows: (rows: Row[]) => void,
  ): Promise<{ found: number; unreadable: number; limited: boolean; cancelled: boolean }>
  openItem(item: string): Promise<void>
  scan(folder: string, onCount: (count: { files: number; bytes: number }) => void): Promise<Measured>
  children(folder: string): Promise<Measured | null>
  clear(folder: string): Promise<{ cleared: number; kept: number }>
}

export const opensAsFolder = (row: Pick<Row, 'kind'>) => row.kind === 'folder' || row.kind === 'folderLink'

export function asFailure(error: unknown): Failure {
  if (typeof error === 'object' && error !== null && 'kind' in error && 'message' in error) return error as Failure
  return { kind: 'other', message: String(error) }
}
