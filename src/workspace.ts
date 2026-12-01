import { useEffect, useReducer, useRef, useState } from 'react'
import { listen } from '@tauri-apps/api/event'
import { ActiveDraft } from './draft'
import { closeWindow, enableCloseGuard, command, scopeKey, type Catalog, type Note, type Row, type Scope, type Saved, type Relocate, type SortOrder } from './api'
import { usePrefs } from './preferences'

interface Position { id: string | null; query: string; scroll: number }
export function useWorkspace() {
  const scope = usePrefs(s => s.scope)
  const [catalog, setCatalog] = useState<Catalog>({ books: [], tags: [], total: 0, trash: 0 })
  const [rows, setRows] = useState<Row[]>([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [epoch, setEpoch] = useState(0)
  const [, redraw] = useReducer(n => n + 1, 0)
  const positions = useRef(new Map<string, Position>())
  const sequence = useRef(0)
  const queue = useRef(Promise.resolve())
  const pending = useRef(0)
  const position = (s = usePrefs.getState().scope) => {
    const key = scopeKey(s)
    if (!positions.current.has(key)) positions.current.set(key, { id: null, query: '', scroll: 0 })
    return positions.current.get(key)!
  }
  const fetchRows = async () => {
    const ticket = ++sequence.current
    const { scope, sort } = usePrefs.getState()
    const result = await command('search', {scope, query: position(scope).query, sort})
    if (sequence.current === ticket) setRows(result)
    return result
  }
  const refresh = async () => {
    const [catalog] = await Promise.all([command('catalog', {}), fetchRows()])
    setCatalog(catalog)
  }
  const info = (saved: Saved) => {
    if (saved.conflict || saved.warning) setNotice([saved.conflict && 'Se conservaron ambas versiones del conflicto.', saved.warning].filter(Boolean).join(' '))
  }
  const [draft] = useState(() => new ActiveDraft(redraw, saved => {
    position().id = saved.doc.id
    info(saved)
    void refresh().catch(e => setError(String(e)))
  }))

  const select = (note: Note | null) => {
    position().id = note?.id ?? null
    if (note?.id === draft.note?.id && note?.revision === draft.note?.revision && note?.deleted === draft.note?.deleted && note?.notebook === draft.note?.notebook) return
    draft.select(note)
    setEpoch(key => key + 1)
  }

  const change = (work: () => Promise<void>) => {
    pending.current++
    setBusy(true)
    const job = queue.current.then(async () => {
      setError('')
      await draft.flush()
      await work()
    }).catch(e => setError(String(e))).finally(() => {
      if (--pending.current === 0) setBusy(false)
    })
    queue.current = job
    return job
  }
  const pickContext = async () => {
    const pos = position()
    const result = await fetchRows()
    const id = result.some(row => row.id === pos.id) ? pos.id : result[0]?.id
    select(id ? await command('open', {id}) : null)
  }
  const switchScope = (next: Scope) => {
    usePrefs.getState().selectScope(next)
    setQuery(position(next).query)
  }
  const navigate = (next: Scope) => change(async () => { switchScope(next); await pickContext() })
  const open = (id: string) => change(async () => select(await command('open', {id})))
  const search = (text: string) => {
    position().query = text
    position().scroll = 0
    setQuery(text)
    const current = position()
    void change(async () => { if (current === position() && text === current.query) await pickContext() })
  }
  const newNote = (importing = false) => change(async () => {
    const scope = usePrefs.getState().scope
    const args = {book: scope.kind === 'notebook' ? scope.value : null, tags: scope.kind === 'tag' ? [scope.value] : []}
    const saved = importing ? await command('import', args) : await command('create', args)
    if (!saved) return
    if (scope.kind === 'trash' || (importing && scope.kind === 'tag')) switchScope({ kind:'notebook', value:saved.doc.notebook })
    position().query = ''
    setQuery('')
    select(saved.doc)
    info(saved)
    await refresh()
  })
  const duplicate = () => change(async () => {
    if (!draft.note) return
    const saved = await command('duplicate', {id:draft.note.id})
    switchScope({kind:'notebook',value:saved.doc.notebook})
    position().query = ''
    setQuery('')
    select(saved.doc)
    info(saved)
    await refresh()
  })
  const relocate = (action: Relocate) => change(async () => {
    if (!draft.note) return
    const saved = await command('relocate', {id:draft.note.id,action})
    info(saved)
    if (action.kind !== 'trash') {
      switchScope({kind:'notebook',value:saved.doc.notebook})
      position().query = ''
      setQuery('')
      select(saved.doc)
    }
    setCatalog(await command('catalog', {}))
    await pickContext()
  })
  const addBook = (name: string, parent: string | null) => change(async () => {
    const id = await command('newBook', {name, parent})
    switchScope({kind:'notebook',value:id})
    await refresh()
    await pickContext()
  })
  const renameBook = (id: string, name: string) => change(async () => {
    await command('renameBook', {id, name})
    setCatalog(await command('catalog', {}))
    setNotice('Notebook renombrado.')
  })
  const deleteBook = (id: string) => change(async () => {
    await command('deleteBook', {id})
    const active = usePrefs.getState().scope
    if (active.kind === 'notebook' && active.value === id) switchScope({kind:'all'})
    setCatalog(await command('catalog', {}))
    await pickContext()
    setNotice('Notebook eliminado.')
  })
  const purgeNote = () => change(async () => {
    if (!draft.note || draft.note.deleted === null) return
    await command('purge', {id:draft.note.id})
    setCatalog(await command('catalog', {}))
    await pickContext()
    setNotice('Nota eliminada definitivamente.')
  })
  const emptyTrash = () => change(async () => {
    const count = await command('emptyTrash', {})
    setCatalog(await command('catalog', {}))
    await pickContext()
    if (count > 0) setNotice(count === 1 ? 'Se eliminó 1 nota de la papelera.' : 'Se eliminaron ' + count + ' notas de la papelera.')
  })
  const exportNote = () => change(async () => {
    if (!draft.note) return
    const path = await command('export', {id:draft.note.id})
    if (path) setNotice('Exportado a ' + path)
  })
  const changeSort = (sort: SortOrder) => {
    usePrefs.getState().layout({ sort })
    void change(async () => { await fetchRows() })
  }
  const copyMarkdown = async () => {
    if (!draft.note) return
    try {
      await navigator.clipboard.writeText(draft.note.body)
      setNotice('Markdown copiado al portapapeles.')
    } catch {
      setError('No se pudo copiar al portapapeles.')
    }
  }
  const reconcile = () => change(async () => {
    setCatalog(await command('reconcile', {}))
    await pickContext()
  })
  useEffect(() => {
    const focus = () => { void reconcile() }
    const displayError = (event: Event) => setError(String((event as CustomEvent).detail))
    window.addEventListener('focus', focus)
    window.addEventListener('folio-error', displayError)
    const unlisten = listen('folio-close', () => { void change(async () => { await closeWindow() }) })
    void unlisten.then(enableCloseGuard).then(reconcile).catch(e => setError(String(e)))
    return () => {
      window.removeEventListener('focus', focus)
      window.removeEventListener('folio-error', displayError)
      void unlisten.then(stop => stop()).catch(() => {})
    }
  }, [])
  return { scope, catalog, rows, query, busy, error, notice, draft, epoch, position, navigate, open, search,
    newNote, duplicate, relocate, addBook, renameBook, deleteBook, purgeNote, emptyTrash, exportNote, changeSort, copyMarkdown, reconcile,
    dismiss: () => { setNotice(''); setError(''); draft.clearError() },
    retry: () => draft.state === 'error' ? change(async () => {}) : reconcile() }
}
