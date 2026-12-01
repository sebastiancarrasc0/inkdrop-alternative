import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Preview } from './Preview'
import fixture from '../docs/fixtures/Markdown.md?raw'

describe('vista previa sin conexión', () => {
  it('genera GFM, código resaltado y KaTeX con recursos locales', () => {
    const html = renderToStaticMarkup(<Preview body={fixture}/>)
    expect(html).toContain('<table>')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('hljs-')
    expect(html).toContain('class="katex"')
    expect(html).not.toContain('<img')
  })
  it('mantiene cada diagrama en un marco de origen aislado', () => {
    const html = renderToStaticMarkup(<Preview body={fixture}/>)
    expect(html.match(/<iframe /g)).toHaveLength(2)
    expect(html).toContain('sandbox="allow-scripts"')
    expect(html).not.toContain('allow-same-origin')
    expect(renderToStaticMarkup(<Preview body="Texto"/>)).not.toContain('<iframe')
  })
  it('omite HTML crudo y protocolos no admitidos', () => {
    const html = renderToStaticMarkup(<Preview body={'<script>raw()</script>\n\n[enlace](file:///etc/example)'}/>)
    expect(html).not.toContain('<script')
    expect(html).not.toContain('file:///')
  })
  it('habilita casillas interactivas solo cuando no es solo lectura y etiqueta encabezados', () => {
    const interactive = renderToStaticMarkup(<Preview body={fixture} readOnly={false} onToggleTask={() => {}}/>)
    expect(interactive).toContain('aria-label="Marcar tarea como pendiente"')
    expect(interactive).toContain('aria-label="Marcar tarea como completada"')
    expect(interactive).toContain('data-heading-index="0"')
    expect(interactive).not.toContain('disabled=""')

    const readonly = renderToStaticMarkup(<Preview body={fixture} readOnly={true} onToggleTask={() => {}}/>)
    expect(readonly).toContain('disabled=""')
  })
})
