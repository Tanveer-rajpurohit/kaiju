import { useEffect, useState } from 'react'
import { api, asFailure, type Places, type Project } from '../api'
import { count, date, placeOf, size } from '../format'
import { useFolderSize } from '../sizes'
import { ProjectFacts } from './Details'

export function Projects({ places, editor, onOpen, onTool, onNotice }: {
  places: Places; editor: string | null; onOpen: (path: string) => void
  onTool: (tool: 'editor' | 'terminal', folder: string) => void; onNotice: (text: string) => void
}) {
  const [found, setFound] = useState<Project[]>([])
  const [looking, setLooking] = useState(true)
  useEffect(() => {
    let current = true
    const all = new Map<string, Project>()
    // The system drive holds programs, so only the home folder is searched there.
    const others = places.drives.map((drive) => drive.path).filter((drive) => !places.home.startsWith(drive))
    api.findProjects([places.home, ...others], (project) => {
      if (!current) return
      all.set(project.path, project)
      setFound([...all.values()].sort((a, b) => (b.last_used ?? 0) - (a.last_used ?? 0)))
    }).catch((error) => onNotice(asFailure(error).message)).finally(() => current && setLooking(false))
    return () => { current = false; void api.cancel('projects') }
  }, [places.home])
  return (
    <section className="page" aria-label="Projects">
      <p className="lead" role="status">{looking ? `Looking for code projects, ${found.length} found so far` : found.length ? count(found.length, 'project') + ', last used first' : 'No code projects found in your home folder or other drives.'}</p>
      <ul className="cards">
        {found.map((project) => (
          <li key={project.path}>
            <button className="open" onClick={() => onOpen(project.path)}>
              <span className="title">{project.name}</span>
              <span className="place">{placeOf(project.path, places.home).map((part, at) => <span key={at}>{part}</span>)}</span>
            </button>
            <ProjectFacts project={project} />
            <p className="quiet">{project.last_used !== null && `Last used ${date(project.last_used)}`}<ProjectSize project={project} /></p>
            <footer>
              {editor && <button className="button" aria-label={`Open ${project.name} in ${editor}`} onClick={() => onTool('editor', project.path)}>{editor}</button>}
              <button className="button" aria-label={`Open ${project.name} in a terminal`} onClick={() => onTool('terminal', project.path)}>Terminal</button>
            </footer>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ProjectSize({ project }: { project: Project }) {
  const bytes = useFolderSize(project.path, project.last_used)
  return bytes === null ? null : <>, {size(bytes)}</>
}
