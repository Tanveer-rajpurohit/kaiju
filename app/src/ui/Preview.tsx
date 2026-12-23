import { useEffect, useState } from 'react'
import { api, type Row } from '../api'
import { extensionOf, groupOf } from '../fileTypes'
import { Markdown } from './Markdown'
import { isPhoto, Picture } from './Picture'

/** The inside of a file: a photo, or the start of its text. Otherwise its icon. */
export function Preview({ row, size }: { row: Row; size: number }) {
  const readable = row.kind === 'file' && ['text', 'code', 'other'].includes(groupOf(row.name)) && !isPhoto(row.name)
  const [text, setText] = useState<{ path: string; text: string; cut: boolean } | null>(null)
  useEffect(() => {
    if (!readable) return
    let current = true
    api.text(row.path).then((found) => { if (current) setText(found && { path: row.path, ...found }) }).catch(() => current && setText(null))
    return () => { current = false }
  }, [row.path, row.modified, readable])
  if (readable && text?.path === row.path) {
    const markdown = ['md', 'markdown'].includes(extensionOf(row.name))
    return (
      <div className="preview text" tabIndex={0} role="region" aria-label={`Text of ${row.name}`}>
        {markdown ? <Markdown text={text.text} /> : <pre>{text.text || 'This file is empty.'}</pre>}
        {text.cut && <p className="quiet">Only the first part is shown. Open the file to see the rest.</p>}
      </div>
    )
  }
  return <div className="preview"><Picture row={row} size={isPhoto(row.name) ? size : 128} /></div>
}
