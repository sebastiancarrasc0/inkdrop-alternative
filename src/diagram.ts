import mermaid from 'mermaid'

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark', suppressErrorRendering: true,
  flowchart: { htmlLabels: false }, maxTextSize: 40000 })
let version = 0
window.addEventListener('message', async event => {
  if (event.source !== parent || typeof event.data?.diagram !== 'string') return
  const current = ++version
  const drawing = document.querySelector<HTMLElement>('#drawing')!
  try {
    // A note cannot supply renderer configuration or frontmatter overrides.
    const source: string = event.data.diagram
    if (/^\s*---|%%\s*\{/m.test(source) || source.length > 40000) throw Error()
    const { svg } = await mermaid.render('folio' + current, source)
    if (current !== version) return
    drawing.innerHTML = svg
    drawing.querySelectorAll('a').forEach(link => link.replaceWith(...link.childNodes))
  } catch {
    if (current !== version) return
    drawing.textContent = 'Diagrama Mermaid inválido'
  }
  parent.postMessage({ height: document.body.scrollHeight }, '*')
})
new ResizeObserver(() => parent.postMessage({ height: document.body.scrollHeight }, '*')).observe(document.body)
parent.postMessage({ ready: true }, '*')
