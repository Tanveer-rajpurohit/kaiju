import { useEffect, useState } from 'react'
import { api, opensAsFolder, type About, type Project, type Row } from '../api'
import { kindOf } from '../fileTypes'
import { count, date, size } from '../format'
import { useFolderSize } from '../sizes'
import { Place } from './Files'
import { Icon } from './icons'
import { Preview } from './Preview'

/** Everything worth knowing about one item. */
export function Facts({ row, home }: { row: Row; home: string }) {
  const folder = opensAsFolder(row)
  const [about, setAbout] = useState<{ path: string; facts: About } | null>(null)
  const [project, setProject] = useState<Project | null>(null)
  const measured = useFolderSize(row.kind === 'folder' ? row.path : null, row.modified)
  useEffect(() => {
    let current = true
    // Moving through a list with the arrow keys should not read every file on the way.
    const timer = setTimeout(() => {
      api.about(row.path).then((facts) => { if (current) setAbout({ path: row.path, facts }) }).catch(() => {})
      if (row.kind === 'folder') api.project(row.path).then((found) => { if (current) setProject(found) }).catch(() => {})
    }, 80)
    return () => { current = false; clearTimeout(timer) }
  }, [row.path, row.modified, row.kind])
  const facts = about?.path === row.path ? about.facts : null
  const bytes = folder ? measured : row.size
  const line = (name: string, value: React.ReactNode) => value ? <div key={name}><dt>{name}</dt><dd>{value}</dd></div> : null
  return (
    <div className="facts-body">
      <Preview row={row} size={256} />
      <h2>{row.name}</h2>
      <p className="quiet">{kindOf(row.name, row.kind)}{bytes !== null ? `, ${size(bytes)}` : folder ? ', measuring' : ''}</p>
      {project?.path === row.path && <ProjectFacts project={project} />}
      <dl>
        {line('Where', <span className="place" title={row.path}><Place path={row.path} home={home} /></span>)}
        {line('Contains', facts?.items != null && count(facts.items, 'item'))}
        {line('Dimensions', facts?.pixels && `${facts.pixels[0]} × ${facts.pixels[1]}`)}
        {line('Changed', row.modified !== null && date(row.modified))}
        {line('Created', facts?.created != null && date(facts.created))}
        {line('Locked', facts?.locked && !folder && 'Yes, it cannot be changed')}
      </dl>
    </div>
  )
}

export const ProjectFacts = ({ project }: { project: Project }) => (
  <p className="project-facts">
    {project.language && <span>{project.language}</span>}
    {project.branch && <span><Icon name="branch" />{project.branch}</span>}
    {project.edited !== null && <span>{project.edited ? count(project.edited, 'edited file') : 'No edited files'}</span>}
  </p>
)

export function Details({ row, selected, bytes, home, onLook, onOpen, onTool, editor }: {
  row: Row | undefined; selected: number; bytes: number; home: string; onLook: () => void; onOpen: () => void
  onTool: (tool: 'editor' | 'terminal') => void; editor: string | null
}) {
  return (
    <aside className="details" aria-label="Details">
      {selected === 1 && row ? <>
        <Facts key={row.path} row={row} home={home} />
        <footer>
          <button className="button primary" onClick={onOpen}>Open</button>
          {opensAsFolder(row)
            ? <>
                {editor && <button className="button" onClick={() => onTool('editor')}>{editor}</button>}
                <button className="button" onClick={() => onTool('terminal')}>Terminal</button>
              </>
            : <button className="button" onClick={onLook}>Quick look</button>}
        </footer>
      </> : (
        <p className="nothing">{selected ? <><strong>{count(selected, 'item')} selected</strong>{bytes > 0 && <span>{size(bytes)} in files</span>}</> : 'Select a file to see its details.'}</p>
      )}
    </aside>
  )
}
