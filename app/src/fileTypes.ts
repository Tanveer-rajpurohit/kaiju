export type FileGroup =
  | 'pdf' | 'word' | 'sheet' | 'slides' | 'text' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'app' | 'font' | 'other'

const TYPES: Record<Exclude<FileGroup, 'other'>, { kind: string; extensions: string }> = {
  pdf: { kind: 'PDF document', extensions: 'pdf' },
  word: { kind: 'Word document', extensions: 'doc docx odt rtf pages' },
  sheet: { kind: 'Spreadsheet', extensions: 'xls xlsx ods csv tsv numbers' },
  slides: { kind: 'Presentation', extensions: 'ppt pptx odp key' },
  text: { kind: 'Text', extensions: 'txt md markdown log ini cfg conf' },
  image: { kind: 'image', extensions: 'png jpg jpeg gif webp svg heic heif avif bmp tif tiff ico psd raw' },
  video: { kind: 'video', extensions: 'mp4 mkv mov avi webm wmv m4v flv' },
  audio: { kind: 'audio', extensions: 'mp3 wav flac m4a ogg aac opus wma' },
  archive: { kind: 'archive', extensions: 'zip rar 7z gz tar xz bz2 zst iso dmg jar' },
  code: {
    kind: 'code',
    extensions: 'js mjs cjs ts tsx jsx rs go py java kt swift c cc cpp h hpp cs rb php css scss html xml json toml yml yaml sh bat ps1 sql vue svelte lock',
  },
  app: { kind: 'App', extensions: 'exe msi app apk deb rpm appimage pkg' },
  font: { kind: 'font', extensions: 'ttf otf woff woff2' },
}

const GROUPS = new Map(
  Object.entries(TYPES).flatMap(([group, { extensions }]) => extensions.split(' ').map((one) => [one, group as FileGroup] as const)),
)

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : ''
}

export const groupOf = (name: string): FileGroup => GROUPS.get(extensionOf(name)) ?? 'other'

export function kindOf(name: string, kind: string): string {
  if (kind === 'folder') return 'Folder'
  if (kind === 'folderLink') return 'Folder link'
  if (kind === 'fileLink') return 'File link'
  if (kind === 'brokenLink') return 'Broken link'
  const extension = extensionOf(name)
  const group = groupOf(name)
  if (group === 'other') return extension ? `${extension.toUpperCase()} file` : 'File'
  const label = TYPES[group].kind
  // "PNG image", but "Spreadsheet" on its own.
  return /^[a-z]/.test(label) ? `${extension.toUpperCase()} ${label}` : label
}
