import { memo, useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import katex from 'rehype-katex'
import highlight from 'rehype-highlight'
import 'katex/dist/katex.min.css'
import { command } from './api'

function Diagram({ source }: { source: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(100)
  const send = () => frame.current?.contentWindow?.postMessage({ diagram: source }, '*')
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data?.ready) send()
      if (Number.isFinite(event.data?.height)) setHeight(Math.max(40, Math.min(1600, event.data.height)))
    }
    window.addEventListener('message', receive)
    send()
    return () => window.removeEventListener('message', receive)
  }, [source])
  return <iframe ref={frame} sandbox="allow-scripts" src="./diagram.html" onLoad={send}
    title="Diagrama Mermaid" className="diagram" style={{height}} />
}
function safeUrl(value: string) { return /^(https?:\/\/|mailto:)/i.test(value) ? value : '' }
const baseComponents: Components = {
  a({ href, children }) {
    return href ? <a href={href} onClick={e => {
      e.preventDefault()
      void command('openLink', { url: href }).catch(e => window.dispatchEvent(new CustomEvent('folio-error', { detail: String(e) })))
    }}>{children}</a> : <span>{children}</span>
  },
  img({ alt }) { return <span className="image-alt">{alt || 'Imagen'}</span> },
  pre({ node, children }) {
    const code = node?.children[0]
    if (code?.type === 'element' && code.tagName === 'code' && Array.isArray(code.properties.className)
      && code.properties.className.includes('language-mermaid')) {
      return <Diagram source={code.children.map(c => c.type === 'text' ? c.value : '').join('')} />
    }
    return <pre>{children as ReactNode}</pre>
  },
}
export const Preview = memo(function Preview({
  body,
  readOnly = true,
  onToggleTask,
}: {
  body: string
  readOnly?: boolean
  onToggleTask?: (index: number) => void
}) {
  const deferred = useDeferredValue(body)
  let taskIndex = 0
  let headingIndex = 0
  const components: Components = {
    ...baseComponents,
    input(props) {
      if (props.type !== 'checkbox') return <input type={props.type} checked={props.checked} disabled={props.disabled} readOnly={props.readOnly} />
      const index = taskIndex++
      return (
        <input
          type="checkbox"
          checked={Boolean(props.checked)}
          disabled={readOnly || !onToggleTask}
          aria-label={props.checked ? 'Marcar tarea como pendiente' : 'Marcar tarea como completada'}
          onChange={() => onToggleTask?.(index)}
        />
      )
    },
    h1: ({ children }) => <h1 data-heading-index={headingIndex++}>{children}</h1>,
    h2: ({ children }) => <h2 data-heading-index={headingIndex++}>{children}</h2>,
    h3: ({ children }) => <h3 data-heading-index={headingIndex++}>{children}</h3>,
    h4: ({ children }) => <h4 data-heading-index={headingIndex++}>{children}</h4>,
    h5: ({ children }) => <h5 data-heading-index={headingIndex++}>{children}</h5>,
    h6: ({ children }) => <h6 data-heading-index={headingIndex++}>{children}</h6>,
  }
  return <article className="preview" aria-label="Vista previa" tabIndex={0}>
    <Markdown skipHtml remarkPlugins={[gfm, math]} rehypePlugins={[[katex, { trust: false, strict: 'warn', throwOnError: false }], [highlight, { plainText: ['mermaid'] }]]}
      urlTransform={safeUrl} components={components}>{deferred}</Markdown>
  </article>
})
