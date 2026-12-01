import { EditorSelection, EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { insertLink, toggleBold, toggleTaskAtIndex, toggleTaskList } from './markdown'

function run(state: EditorState, command: typeof toggleBold) {
  let next = state
  const handled = command({ state, dispatch: tr => { next = tr.state } })
  return { handled, state: next }
}

describe('comandos de formato Markdown', () => {
  it('envuelve y desenvuelve negrita con selección y con cursor vacío', () => {
    const selected = EditorState.create({ doc: 'hola mundo', selection: EditorSelection.range(5, 10) })
    const wrapped = run(selected, toggleBold)
    expect(wrapped.handled).toBe(true)
    expect(wrapped.state.doc.toString()).toBe('hola **mundo**')
    expect(wrapped.state.selection.main).toMatchObject({ from: 7, to: 12 })

    const unwrapped = run(wrapped.state, toggleBold)
    expect(unwrapped.state.doc.toString()).toBe('hola mundo')
    expect(unwrapped.state.selection.main).toMatchObject({ from: 5, to: 10 })

    const empty = EditorState.create({ doc: 'nota', selection: EditorSelection.cursor(4) })
    const emptyWrapped = run(empty, toggleBold)
    expect(emptyWrapped.state.doc.toString()).toBe('nota****')
    expect(emptyWrapped.state.selection.main.from).toBe(6)

    const emptyUnwrapped = run(emptyWrapped.state, toggleBold)
    expect(emptyUnwrapped.state.doc.toString()).toBe('nota')
    expect(emptyUnwrapped.state.selection.main.from).toBe(4)
  })

  it('alterna prefijo de lista de tareas en una y varias líneas', () => {
    const multi = EditorState.create({ doc: 'primera\nsegunda', selection: EditorSelection.range(0, 15) })
    const prefixed = run(multi, toggleTaskList)
    expect(prefixed.state.doc.toString()).toBe('- [ ] primera\n- [ ] segunda')

    const cleared = run(prefixed.state, toggleTaskList)
    expect(cleared.state.doc.toString()).toBe('primera\nsegunda')
    expect(cleared.state.selection.main).toMatchObject({ from: 0, to: 15 })
  })

  it('inserta enlaces según haya texto, URL o cursor vacío', () => {
    const empty = EditorState.create({ doc: '', selection: EditorSelection.cursor(0) })
    const fromEmpty = run(empty, insertLink)
    expect(fromEmpty.state.doc.toString()).toBe('[](https://)')
    expect(fromEmpty.state.selection.main.from).toBe(1)

    const text = EditorState.create({ doc: 'Folio', selection: EditorSelection.range(0, 5) })
    const fromText = run(text, insertLink)
    expect(fromText.state.doc.toString()).toBe('[Folio](https://)')
    expect(fromText.state.sliceDoc(fromText.state.selection.main.from, fromText.state.selection.main.to)).toBe('https://')

    const url = EditorState.create({ doc: 'https://example.org', selection: EditorSelection.range(0, 19) })
    const fromUrl = run(url, insertLink)
    expect(fromUrl.state.doc.toString()).toBe('[enlace](https://example.org)')
    expect(fromUrl.state.sliceDoc(fromUrl.state.selection.main.from, fromUrl.state.selection.main.to)).toBe('enlace')
  })

  it('no modifica documentos en modo de solo lectura', () => {
    const readonly = EditorState.create({
      doc: 'en papelera',
      selection: EditorSelection.range(0, 11),
      extensions: [EditorState.readOnly.of(true)],
    })
    const result = run(readonly, toggleBold)
    expect(result.handled).toBe(false)
    expect(result.state.doc.toString()).toBe('en papelera')
  })

  it('conmuta casillas de tarea por índice ignorando bloques cercados y solo lectura', () => {
    const doc = ['- [ ] primera', '```', '- [ ] ignorada', '```', '- [X] segunda'].join('\n')
    const state = EditorState.create({ doc })

    const checkedFirst = run(state, toggleTaskAtIndex(0))
    expect(checkedFirst.handled).toBe(true)
    expect(checkedFirst.state.doc.toString()).toContain('- [x] primera')

    const uncheckedSecond = run(checkedFirst.state, toggleTaskAtIndex(1))
    expect(uncheckedSecond.handled).toBe(true)
    expect(uncheckedSecond.state.doc.toString()).toContain('- [ ] segunda')

    expect(run(uncheckedSecond.state, toggleTaskAtIndex(99)).handled).toBe(false)

    const readonly = EditorState.create({ doc, extensions: [EditorState.readOnly.of(true)] })
    expect(run(readonly, toggleTaskAtIndex(0)).handled).toBe(false)
  })
})
