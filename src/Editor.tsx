import { useLayoutEffect, useRef } from 'react'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap, drawSelection, highlightActiveLine } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { markdownKeymap } from './markdown'

const colors = HighlightStyle.define([
  { tag: tags.heading, color: '#c4e7a5', fontWeight: 'bold' },
  { tag: [tags.keyword,tags.meta,tags.processingInstruction], color: '#cdb6ec' },
  { tag: [tags.string,tags.link,tags.url], color: '#9ed3c4' },
  { tag: [tags.number,tags.bool,tags.atom], color: '#edc28d' },
  { tag: tags.comment, color: '#a4b2aa', fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: 'bold' }, { tag: tags.emphasis, fontStyle: 'italic' },
])

interface Props { initial: string; readOnly: boolean; onChange: (body: string) => void; onView: (view: EditorView | null) => void }
export function Editor({ initial, readOnly, onChange, onView }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onChange, onView })
  callbacks.current = { onChange, onView }
  const view = useRef<EditorView | null>(null)
  const compartment = useRef(new Compartment())
  useLayoutEffect(() => {
    const instance = new EditorView({ parent: host.current!, state: EditorState.create({
      doc: initial, extensions: [
        EditorState.lineSeparator.of(initial.includes('\r\n') ? '\r\n' : '\n'),
        history(), drawSelection(), highlightActiveLine(), EditorView.lineWrapping,
        keymap.of([...markdownKeymap,...defaultKeymap,...historyKeymap,indentWithTab]), markdown({ codeLanguages: languages }),
        syntaxHighlighting(colors), EditorView.theme({}, { dark: true }),
        compartment.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
        EditorView.contentAttributes.of({ 'aria-label': 'Cuerpo Markdown', spellcheck: 'true' }),
        EditorView.updateListener.of(update => { if (update.docChanged) callbacks.current.onChange(update.state.sliceDoc()) }),
      ],
    }) })
    view.current = instance
    callbacks.current.onView(instance)
    return () => { callbacks.current.onView(null); instance.destroy(); view.current = null }
  }, [])
  useLayoutEffect(() => {
    view.current?.dispatch({ effects: compartment.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) })
  }, [readOnly])
  return <div className="editor-host" ref={host} />
}
