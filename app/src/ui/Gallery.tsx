import type { Row } from '../api'
import { kindOf } from '../fileTypes'
import { size } from '../format'
import { Filmstrip, type FilesProps } from './Files'
import { Preview } from './Preview'

export function GalleryView({ files, row }: { files: FilesProps; row: Row | undefined }) {
  const shown = row ?? files.rowAt(0)
  return (
    <div className="gallery">
      <div className="stage" onDoubleClick={() => shown && files.onOpen(shown)}>
        {shown && <>
          <Preview key={shown.path} row={shown} size={1200} />
          <p><strong>{shown.name}</strong><span>{kindOf(shown.name, shown.kind)}{shown.size !== null && `, ${size(shown.size)}`}</span></p>
        </>}
      </div>
      <Filmstrip {...files} />
    </div>
  )
}
