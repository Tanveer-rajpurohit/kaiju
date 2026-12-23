import { memo, useState } from 'react'
import { api, type Row } from '../api'
import { extensionOf, groupOf } from '../fileTypes'
import { useSettings } from '../settings'
import { FileArt } from './FileArt'

const PHOTOS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico'])
const OWN_ICON = new Set(['exe', 'lnk', 'ico', 'url', 'appref-ms', 'msi'])
/** Below this a photo is a blur, and the drawn icon says more. */
const SMALLEST_PHOTO = 32

export const isPhoto = (name: string) => PHOTOS.has(extensionOf(name))

type Item = Pick<Row, 'path' | 'name' | 'kind'> & { modified?: number | null }

/** A photo shows itself, an app shows its own icon, and everything else gets a drawing. */
export const Picture = memo(function Picture({ row, size, plain }: { row: Item; size: number; plain?: boolean }) {
  const { icons } = useSettings()
  const [failed, setFailed] = useState('')
  const isFile = row.kind === 'file' || row.kind === 'fileLink'
  const extension = extensionOf(row.name)
  const sharp = Math.ceil((size * Math.max(1, devicePixelRatio)) / 32) * 32
  let source: string | null = null
  let photo = false
  if (isFile && !plain && size >= SMALLEST_PHOTO && isPhoto(row.name)) {
    photo = true
    source = api.picture('photo', row.path, sharp, row.modified)
  } else if (isFile && api.hasIcons && OWN_ICON.has(extension)) {
    source = api.picture('icon', row.path, sharp, row.modified)
  } else if (isFile && api.hasIcons && icons === 'system' && extension) {
    // One address for each type, so a thousand PDFs need one icon.
    source = api.picture('icon', `C:\\type.${extension}`, sharp)
  }
  if (!source || failed === source) return <FileArt row={row} small={size <= 32} />
  return <img className={photo ? 'art photo' : 'art'} src={source} alt="" draggable={false} decoding="async" loading="lazy" onError={() => setFailed(source)} />
})

export const canPreview = (row: Row) => row.kind === 'file' && (isPhoto(row.name) || ['text', 'code'].includes(groupOf(row.name)))
