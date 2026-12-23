import type { ReactNode } from 'react'

/** Bold, code and link text. Everything else, HTML included, stays plain text. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\))/).map((part, at) => {
    if (part.startsWith('`') && part.length > 2) return <code key={at}>{part.slice(1, -1)}</code>
    if (part.startsWith('**') && part.length > 4) return <strong key={at}>{part.slice(2, -2)}</strong>
    const link = /^\[([^\]]+)\]\(/.exec(part)
    return link ? <u key={at}>{link[1]}</u> : part
  })
}

/** Enough Markdown for a quick look. Links and pictures are not loaded. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.split(/\r?\n/)
  for (let at = 0; at < lines.length;) {
    const line = lines[at]!
    const take = (test: RegExp) => {
      const from = at
      while (at < lines.length && test.test(lines[at]!)) at++
      return lines.slice(from, at)
    }
    const heading = /^(#{1,6})\s+(.*)/.exec(line)
    if (/^\s*```/.test(line)) {
      at++
      const code = take(/^(?!\s*```)/)
      at++
      blocks.push(<pre key={at}>{code.join('\n')}</pre>)
    } else if (heading) {
      const Tag = `h${Math.min(6, heading[1]!.length + 1)}` as 'h2'
      blocks.push(<Tag key={at}>{inline(heading[2]!)}</Tag>)
      at++
    } else if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const items = take(/^\s*([-*+]|\d+\.)\s+/)
      const List = /^\s*\d/.test(line) ? 'ol' : 'ul'
      blocks.push(<List key={at}>{items.map((item, n) => <li key={n}>{inline(item.replace(/^\s*([-*+]|\d+\.)\s+/, ''))}</li>)}</List>)
    } else if (/^\s*>/.test(line)) {
      blocks.push(<blockquote key={at}>{inline(take(/^\s*>/).map((one) => one.replace(/^\s*>\s?/, '')).join(' '))}</blockquote>)
    } else if (!line.trim()) {
      at++
    } else {
      const start = at
      const words = take(/^(?!\s*$|#{1,6}\s|\s*```|\s*>|\s*([-*+]|\d+\.)\s)/)
      if (at === start) at++
      blocks.push(<p key={at}>{inline(words.length ? words.join(' ') : line)}</p>)
    }
  }
  return <article className="markdown">{blocks}</article>
}
