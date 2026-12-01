import { EditorSelection, type StateCommand } from '@codemirror/state'
import type { KeyBinding } from '@codemirror/view'
import { extractTasks } from './outline'

export function toggleWrap(marker: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const len = marker.length
    const tr = state.changeByRange(range => {
      const text = state.sliceDoc(range.from, range.to)
      const before = state.sliceDoc(Math.max(0, range.from - len), range.from)
      const after = state.sliceDoc(range.to, Math.min(state.doc.length, range.to + len))
      if (before === marker && after === marker) {
        return {
          changes: [
            { from: range.from - len, to: range.from, insert: '' },
            { from: range.to, to: range.to + len, insert: '' },
          ],
          range: EditorSelection.range(range.from - len, range.to - len),
        }
      }
      if (!range.empty && text.length >= len * 2 && text.startsWith(marker) && text.endsWith(marker)) {
        return {
          changes: [
            { from: range.from, to: range.from + len, insert: '' },
            { from: range.to - len, to: range.to, insert: '' },
          ],
          range: EditorSelection.range(range.from, range.to - len * 2),
        }
      }
      if (range.empty) {
        return {
          changes: { from: range.from, insert: marker + marker },
          range: EditorSelection.cursor(range.from + len),
        }
      }
      return {
        changes: [
          { from: range.from, insert: marker },
          { from: range.to, insert: marker },
        ],
        range: EditorSelection.range(range.from + len, range.to + len),
      }
    })
    dispatch(tr)
    return true
  }
}

export function toggleLinePrefix(prefix: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const tr = state.changeByRange(range => {
      const startLine = state.doc.lineAt(range.from)
      const endPos = range.to > range.from && state.doc.lineAt(range.to).from === range.to ? range.to - 1 : range.to
      const endLine = state.doc.lineAt(endPos)
      const lines = []
      for (let number = startLine.number; number <= endLine.number; number++) {
        lines.push(state.doc.line(number))
      }
      const allPrefixed = lines.every(line => line.text.startsWith(prefix))
      const changes = lines.map(line =>
        allPrefixed
          ? { from: line.from, to: line.from + prefix.length, insert: '' }
          : { from: line.from, insert: prefix },
      )
      const deltaFirst = allPrefixed
        ? -Math.min(prefix.length, Math.max(0, range.from - startLine.from))
        : prefix.length
      const deltaTotal = allPrefixed ? -prefix.length * lines.length : prefix.length * lines.length
      const nextFrom = Math.max(startLine.from, range.from + deltaFirst)
      const nextTo = range.empty ? nextFrom : Math.max(nextFrom, range.to + deltaTotal)
      return {
        changes,
        range: EditorSelection.range(nextFrom, nextTo),
      }
    })
    dispatch(tr)
    return true
  }
}

export const insertLink: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false
  const tr = state.changeByRange(range => {
    const selected = state.sliceDoc(range.from, range.to)
    if (range.empty) {
      return {
        changes: { from: range.from, insert: '[](https://)' },
        range: EditorSelection.cursor(range.from + 1),
      }
    }
    if (/^https?:\/\/\S+$/i.test(selected.trim())) {
      const url = selected.trim()
      const label = 'enlace'
      return {
        changes: { from: range.from, to: range.to, insert: `[${label}](${url})` },
        range: EditorSelection.range(range.from + 1, range.from + 1 + label.length),
      }
    }
    const suffix = '](https://)'
    return {
      changes: { from: range.from, to: range.to, insert: `[${selected}${suffix}` },
      range: EditorSelection.range(
        range.from + 1 + selected.length + 2,
        range.from + 1 + selected.length + suffix.length - 1,
      ),
    }
  })
  dispatch(tr)
  return true
}

export const toggleBold = toggleWrap('**')
export const toggleItalic = toggleWrap('*')
export const toggleInlineCode = toggleWrap('`')
export const toggleStrike = toggleWrap('~~')
export const toggleHeading = toggleLinePrefix('## ')
export const toggleQuote = toggleLinePrefix('> ')
export const toggleTaskList = toggleLinePrefix('- [ ] ')

export function toggleTaskAtIndex(index: number): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const task = extractTasks(state.doc.toString())[index]
    if (!task) return false
    dispatch(state.update({
      changes: { from: task.markOffset, to: task.markOffset + 1, insert: task.checked ? ' ' : 'x' },
    }))
    return true
  }
}

export const markdownKeymap: readonly KeyBinding[] = [
  { key: 'Mod-b', run: toggleBold },
  { key: 'Mod-i', run: toggleItalic },
  { key: 'Mod-e', run: toggleInlineCode },
  { key: 'Mod-Shift-x', run: toggleStrike },
  { key: 'Mod-Shift-h', run: toggleHeading },
  { key: 'Mod-Shift-.', run: toggleQuote },
  { key: 'Mod-Shift-l', run: toggleTaskList },
  { key: 'Mod-Shift-k', run: insertLink },
]
