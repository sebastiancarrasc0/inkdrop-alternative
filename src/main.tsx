import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { StateCommand } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { ArchiveRestore, Bold, BookMarked, BookOpen, Check, ChevronRight, ClipboardCopy, Code, Columns2, Copy, Download,
  FilePenLine, FileText, Folder, FolderPlus, Hash, Heading2, Italic, Layers2, Link2, List, ListChecks, ListTree, Maximize2, Minimize2, MoreHorizontal, PanelLeft,
  Pencil, Plus, Quote, Search, Settings2, Strikethrough, Trash2, Upload, X } from 'lucide-react'
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import { Editor } from './Editor'
import { Preview } from './Preview'
import { BookTree, Divider, IconButton, NoteList } from './Panels'
import { inbox, scopeKey, type Mode } from './api'
import { insertLink, toggleBold, toggleHeading, toggleInlineCode, toggleItalic, toggleQuote, toggleStrike, toggleTaskAtIndex, toggleTaskList } from './markdown'
import { extractHeadings, type Heading } from './outline'
import { usePrefs } from './preferences'
import { useWorkspace } from './workspace'
import './style.css'

const modes: {id:Mode;label:string;icon:ReactNode}[] = [
  {id:'editor',label:'Editor',icon:<Pencil/>},{id:'split',label:'Dividido',icon:<Columns2/>},{id:'preview',label:'Lectura',icon:<BookOpen/>},
]
function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><div className="dialog-card">
    <div className="dialog-head"><h2>{title}</h2><IconButton label="Cerrar" onClick={close}><X/></IconButton></div>{children}</div></dialog>
}
function Tags({tags,change,disabled}:{tags:string[];change:(tags:string[])=>void;disabled:boolean}) {
  const [value,setValue]=useState(tags.join(', '))
  return <label className="tags"><Hash/><input aria-label="Etiquetas separadas por comas" placeholder="Añadir etiquetas…" value={value} readOnly={disabled}
    onChange={e=>{setValue(e.target.value);change(e.target.value.split(',').map(s=>s.trim()).filter(Boolean))}}
    onBlur={()=>setValue(value.split(',').map(s=>s.trim()).filter(Boolean).join(', '))}/></label>
}
function App() {
  const w = useWorkspace()
  const p = usePrefs()
  const doc = w.draft.note
  const [modal,setModal] = useState<'book'|'manage-book'|'settings'|'actions'|'confirm-purge'|'confirm-empty-trash'|null>(null)
  const [showOutline,setShowOutline] = useState(false)
  const [bookName,setBookName] = useState('')
  const [bookParent,setBookParent] = useState('')
  const editor = useRef<EditorView|null>(null)
  const savedPanels = useRef({ showSidebar: true, showList: true })
  const focusMode = !p.showSidebar && !p.showList
  const toggleFocusMode = () => {
    if (focusMode) p.layout(savedPanels.current)
    else { savedPanels.current = { showSidebar: p.showSidebar, showList: p.showList }; p.layout({ showSidebar: false, showList: false }) }
  }
  const runFormat = (cmd: StateCommand) => { const view = editor.current; if (!view) return; cmd(view); view.focus() }
  const toggleTask = useCallback((index: number) => {
    const view = editor.current
    if (!view) return
    toggleTaskAtIndex(index)(view)
  }, [])
  const headings = doc ? extractHeadings(doc.body) : []
  const jumpToHeading = (heading: Heading, index: number) => {
    if (p.mode !== 'preview' && editor.current) {
      editor.current.dispatch({ selection: { anchor: heading.offset }, scrollIntoView: true })
      editor.current.focus()
    }
    if (p.mode !== 'editor') {
      document.querySelector(`.preview [data-heading-index="${index}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
  const catalogBook = (id:string) => w.catalog.books.find(b=>b.id===id)?.name ?? 'Inbox'
  const scope = w.scope
  const currentBook = scope.kind==='notebook' ? w.catalog.books.find(b=>b.id===scope.value) ?? null : null
  const canDeleteBook = Boolean(currentBook && currentBook.id!==inbox && currentBook.count===0 && !w.catalog.books.some(b=>b.parent===currentBook.id))
  const section = scope.kind==='all'?'Todas las notas':scope.kind==='trash'?'Papelera':scope.kind==='tag'?'# '+scope.value:scope.kind==='notebook'?catalogBook(scope.value):''
  const listAction = currentBook && currentBook.id!==inbox
    ? <IconButton label="Administrar notebook" onClick={()=>{setBookName(currentBook.name);setModal('manage-book')}}><MoreHorizontal/></IconButton>
    : scope.kind==='trash' && w.catalog.trash>0
      ? <button type="button" className="danger-button list-action" onClick={()=>setModal('confirm-empty-trash')}>Vaciar</button>
      : undefined
  const status = {saved:'Guardado',saving:'Guardando…',pending:'Cambios pendientes',error:'Error al guardar'}[w.draft.state]
  const focusSearch = () => { p.layout({showList:true}); requestAnimationFrame(()=>document.getElementById('note-search')?.focus()) }
  const newBook = () => { setBookName(''); setBookParent(scope.kind==='notebook'?scope.value:'');setModal('book') }
  const focusEditor = () => { if(p.mode==='preview')document.querySelector<HTMLElement>('.preview')?.focus();else editor.current?.focus() }
  useEffect(()=>{
    const keys=(e:KeyboardEvent)=>{
      if (e.isComposing || e.defaultPrevented || modal) return
      if (e.ctrlKey || e.metaKey) {
        if(e.key.toLowerCase()==='n'){e.preventDefault();void w.newNote();return}
        if(e.key.toLowerCase()==='k'){e.preventDefault();focusSearch();return}
        if(e.key.toLowerCase()==='s'){e.preventDefault();void w.draft.flush().catch(()=>{});return}
        if(e.shiftKey && (e.code==='Backslash' || e.key==='|')){e.preventDefault();toggleFocusMode();return}
        if(!e.shiftKey && e.key==='\\'){e.preventDefault();p.layout({mode:modes[(modes.findIndex(m=>m.id===p.mode)+1)%modes.length].id});return}
      }
      if(e.key==='F6'){
        e.preventDefault()
        const active=document.activeElement?.closest('[data-pane]')?.getAttribute('data-pane')
        const panes=[...(p.showSidebar?['library']:[]),...(p.showList?['list']:[]),'document']
        const current=panes.indexOf(active??'')
        const next=current===-1?panes[e.shiftKey?panes.length-1:0]:panes[(current+(e.shiftKey?-1:1)+panes.length)%panes.length]
        if(next==='document' && doc) focusEditor()
        else document.querySelector<HTMLElement>(next==='document'?'[data-pane="document"] button':next==='list'?'#notes-list':'.nav-row')?.focus()
      }
    }
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  })
  const close=()=>setModal(null)
  const sideRow=(active:boolean)=>'nav-row'+(active?' selected':'')
  const editorStyle={'--font-size':p.font+'px','--editor-font':p.face==='plex'?'"IBM Plex Mono",monospace':'monospace',
    '--side-width':p.sidebar+'px','--list-width':p.list+'px'} as CSSProperties
  return <div className="app" style={editorStyle}>
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span>Folio</div>
      <span className="top-rule"/><span className="workspace-name">Biblioteca local</span>
      <div className="shell-tools"><IconButton label="Mostrar u ocultar biblioteca" active={p.showSidebar} onClick={()=>p.layout({showSidebar:!p.showSidebar})}><PanelLeft/></IconButton>
      <IconButton label="Mostrar u ocultar lista" active={p.showList} onClick={()=>p.layout({showList:!p.showList})}><List/></IconButton>
      <IconButton label={focusMode?'Salir de modo enfoque':'Modo enfoque'} active={focusMode} onClick={toggleFocusMode}>{focusMode?<Minimize2/>:<Maximize2/>}</IconButton>
      <IconButton label="Preferencias" onClick={()=>setModal('settings')}><Settings2/></IconButton></div>
    </header>
    <div className="panels">
      {p.showSidebar && <><aside className="sidebar" data-pane="library"><button className="primary create" onClick={()=>void w.newNote()}><Plus/>Nueva nota<kbd>Ctrl N</kbd></button>
        <nav aria-label="Biblioteca"><button className={sideRow(scope.kind==='all')} onClick={()=>void w.navigate({kind:'all'})}><Layers2/><span>Todas las notas</span><small>{w.catalog.total}</small></button>
          <div className="section-head">Notebooks<IconButton label="Crear notebook" onClick={newBook}><FolderPlus/></IconButton></div>
          <BookTree books={w.catalog.books} selected={scope.kind==='notebook'?scope.value:''} onPick={value=>void w.navigate({kind:'notebook',value})}/>
          <div className="section-head">Etiquetas</div>
          {w.catalog.tags.length ? w.catalog.tags.map(t=><button key={t} className={sideRow(scope.kind==='tag' && scope.value===t)} onClick={()=>void w.navigate({kind:'tag',value:t})}><Hash/><span>{t}</span></button>)
          : <p className="muted sidebar-empty">Sin etiquetas</p>}</nav>
        <div className="sidebar-bottom"><button className="nav-row" onClick={()=>void w.newNote(true)}><Download/><span>Importar Markdown</span></button>
        <button className={sideRow(scope.kind==='trash')} onClick={()=>void w.navigate({kind:'trash'})}><Trash2/><span>Papelera</span><small>{w.catalog.trash}</small></button></div></aside>
        <Divider label="Ancho de biblioteca" width={p.sidebar} min={155} max={340} set={sidebar=>p.layout({sidebar})}/></>}
      {p.showList && <><section className="note-list" data-pane="list"><NoteList title={section} headerAction={listAction} rows={w.rows} query={w.query} sort={p.sort} onSort={w.changeSort} selected={doc?.id} setQuery={w.search}
        open={id=>void w.open(id)} context={scopeKey(scope)} storedScroll={()=>w.position().scroll} onScroll={v=>{w.position().scroll=v}}
        onDelete={()=>{if(doc?.deleted===null)void w.relocate({kind:'trash'})}}/></section>
        <Divider label="Ancho de lista" width={p.list} min={205} max={460} set={list=>p.layout({list})}/></>}
      <main data-pane="document"><div className="document-bar"><div className="breadcrumb"><Folder/><span>{doc?catalogBook(doc.notebook):section}</span>{doc&&<><ChevronRight/><FileText/></>}</div>
        <div className="mode-group" aria-label="Modo de vista">{modes.map(m=><button key={m.id} title={m.label} aria-pressed={p.mode===m.id} className={p.mode===m.id?'chosen':''} onClick={()=>p.layout({mode:m.id})}>{m.icon}<span>{m.label}</span></button>)}</div>
        <IconButton label="Esquema de encabezados" active={showOutline} disabled={!doc} onClick={()=>setShowOutline(v=>!v)}><ListTree/></IconButton>
        <IconButton label="Acciones de nota" disabled={!doc} onClick={()=>setModal('actions')}><MoreHorizontal/></IconButton></div>
        {doc?<><section className="note-meta" inert={w.busy}><input className="title" aria-label="Título de la nota" value={doc.title} readOnly={doc.deleted!==null} onChange={e=>w.draft.edit({title:e.target.value})}/>
          <Tags key={w.epoch} tags={doc.tags} disabled={doc.deleted!==null} change={tags=>w.draft.edit({tags})}/></section>
          {doc.deleted!==null&&<div className="trash-banner"><Trash2/>En papelera · {new Date(doc.deleted).toLocaleDateString('es-CL')}
            <div className="trash-banner-actions"><button onClick={()=>void w.relocate({kind:'restore'})}>Restaurar</button>
              <button className="danger-button" onClick={()=>setModal('confirm-purge')}>Eliminar definitivamente</button></div></div>}
          <div className={'writing '+p.mode} inert={w.busy}><section className="source" hidden={p.mode==='preview'}><div className="pane-caption"><FilePenLine/>Markdown
            <div className="format-tools" role="toolbar" aria-label="Formato Markdown">
              <IconButton label="Negrita (Ctrl B)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleBold)}><Bold/></IconButton>
              <IconButton label="Cursiva (Ctrl I)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleItalic)}><Italic/></IconButton>
              <IconButton label="Código en línea (Ctrl E)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleInlineCode)}><Code/></IconButton>
              <IconButton label="Tachado (Ctrl Mayús X)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleStrike)}><Strikethrough/></IconButton>
              <IconButton label="Encabezado (Ctrl Mayús H)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleHeading)}><Heading2/></IconButton>
              <IconButton label="Cita (Ctrl Mayús .)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleQuote)}><Quote/></IconButton>
              <IconButton label="Lista de tareas (Ctrl Mayús L)" disabled={doc.deleted!==null} onClick={()=>runFormat(toggleTaskList)}><ListChecks/></IconButton>
              <IconButton label="Enlace (Ctrl Mayús K)" disabled={doc.deleted!==null} onClick={()=>runFormat(insertLink)}><Link2/></IconButton>
            </div></div>
            <Editor key={w.epoch} initial={doc.body} readOnly={doc.deleted!==null} onChange={body=>w.draft.edit({body})} onView={view=>{editor.current=view}}/></section>
            {p.mode!=='editor'&&<section className="rendered"><div className="pane-caption"><BookOpen/>Vista previa</div><Preview body={doc.body} readOnly={doc.deleted!==null} onToggleTask={toggleTask}/></section>}
            {showOutline&&<aside className="outline-pane" aria-label="Esquema de encabezados">
              <div className="pane-caption"><span>Esquema</span><IconButton label="Cerrar esquema" onClick={()=>setShowOutline(false)}><X/></IconButton></div>
              {headings.length
                ? <nav className="outline-list">{headings.map((h,i)=><button key={`${h.line}-${h.offset}`} type="button" className="outline-item"
                    style={{paddingLeft:12+(h.level-1)*12}} onClick={()=>jumpToHeading(h,i)}>{h.text}</button>)}</nav>
                : <p className="muted outline-empty">Sin encabezados</p>}
            </aside>}</div>
          <footer className="status"><span className={'save-status '+w.draft.state}><Check/>{status}</span><span>{doc.body.trim()?doc.body.trim().split(/\s+/).length:0} palabras · {doc.body.length} caracteres</span></footer></>
          :<div className="empty-document"><div className="empty-mark"><BookMarked/></div><h2>{w.busy?'Abriendo biblioteca…':w.query?'Sin resultados':scope.kind==='trash'?'Papelera vacía':'Una página en blanco'}</h2>
          {!w.busy&&<button className="primary" onClick={()=>w.query?w.search(''):void w.newNote()}>{w.query?<Search/>:<Plus/>}{w.query?'Limpiar búsqueda':'Crear una nota'}</button>}</div>}
      </main>
    </div>
    {(w.error||w.draft.error||w.notice)&&<div className="message" role={w.error||w.draft.error?'alert':'status'}><span>{w.draft.error||w.error||w.notice}</span>
      {(w.error||w.draft.error)&&<button onClick={()=>void w.retry()}>Reintentar</button>}<IconButton label="Cerrar aviso" onClick={w.dismiss}><X/></IconButton></div>}
    {modal==='book'&&<Modal title="Crear notebook" close={close}><form onSubmit={e=>{e.preventDefault();if(bookName.trim()){close();void w.addBook(bookName,bookParent||null)}}}>
      <label>Nombre<input autoFocus required value={bookName} onChange={e=>setBookName(e.target.value)}/></label>
      <label>Ubicación<select value={bookParent} onChange={e=>setBookParent(e.target.value)}><option value="">Biblioteca</option>{w.catalog.books.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <button className="primary">Crear notebook</button></form></Modal>}
    {modal==='settings'&&<Modal title="Preferencias" close={close}><label>Tipografía del editor<select value={p.face} onChange={e=>p.layout({face:e.target.value==='plex'?'plex':'system'})}><option value="plex">IBM Plex Mono</option><option value="system">Monoespaciada del sistema</option></select></label>
      <label>Tamaño de letra · {p.font} px<input type="range" min="12" max="24" value={p.font} onChange={e=>p.layout({font:Number(e.target.value)})}/></label>
      <h3>Atajos</h3><dl>{[['Nueva nota','Ctrl N'],['Buscar','Ctrl K'],['Guardar','Ctrl S'],['Cambiar panel','F6 / Mayús F6'],['Cambiar vista','Ctrl '+String.fromCharCode(92)],['Modo enfoque','Ctrl Mayús '+String.fromCharCode(92)],['Negrita / Cursiva / Código','Ctrl B / Ctrl I / Ctrl E'],['Lista de tareas / Enlace','Ctrl Mayús L / K'],['Papelera desde la lista','Supr']].map(([name,key])=><div key={name}><dt>{name}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
      <button onClick={()=>{close();void w.reconcile()}}>Reconstruir índice</button></Modal>}
    {modal==='actions'&&doc&&<Modal title="Acciones de nota" close={close}><div className="actions">
      <button onClick={()=>{close();void w.duplicate()}}><Copy/>Duplicar nota</button>
      <button onClick={()=>{close();void w.copyMarkdown()}}><ClipboardCopy/>Copiar Markdown</button>
      <button onClick={()=>{close();void w.exportNote()}}><Upload/>Exportar Markdown</button>
      {doc.deleted===null&&<label>Mover a notebook<select value={doc.notebook} onChange={e=>{close();void w.relocate({kind:'move',value:e.target.value})}}>{w.catalog.books.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
      <button onClick={()=>{close();void w.relocate({kind:doc.deleted===null?'trash':'restore'})}}>{doc.deleted===null?<Trash2/>:<ArchiveRestore/>}{doc.deleted===null?'Enviar a papelera':'Restaurar nota'}</button>
      {doc.deleted!==null&&<button className="danger-action" onClick={()=>setModal('confirm-purge')}><Trash2/>Eliminar definitivamente</button>}
    </div></Modal>}
    {modal==='manage-book'&&currentBook&&currentBook.id!==inbox&&<Modal title="Administrar notebook" close={close}>
      <form onSubmit={e=>{e.preventDefault();if(bookName.trim()){close();void w.renameBook(currentBook.id,bookName)}}}>
        <label>Nombre<input autoFocus required value={bookName} onChange={e=>setBookName(e.target.value)}/></label>
        <button className="primary">Guardar nombre</button>
      </form>
      <div className="dialog-danger-zone">
        {!canDeleteBook&&<p>Vacía el notebook y elimina sus sub-notebooks para poder borrarlo.</p>}
        <button type="button" className="danger-button" disabled={!canDeleteBook} onClick={()=>{close();void w.deleteBook(currentBook.id)}}>Eliminar notebook</button>
      </div>
    </Modal>}
    {modal==='confirm-purge'&&doc&&doc.deleted!==null&&<Modal title="Eliminar nota definitivamente" close={close}>
      <p>Se eliminará «{doc.title}» del disco y no podrá recuperarse.</p>
      <div className="dialog-actions"><button type="button" onClick={close}>Cancelar</button>
        <button type="button" className="danger-button" onClick={()=>{close();void w.purgeNote()}}>Eliminar definitivamente</button></div>
    </Modal>}
    {modal==='confirm-empty-trash'&&<Modal title="Vaciar papelera" close={close}>
      <p>Se eliminarán del disco {w.catalog.trash===1?'1 nota':'todas las '+w.catalog.trash+' notas'} de la papelera sin posibilidad de recuperación.</p>
      <div className="dialog-actions"><button type="button" onClick={close}>Cancelar</button>
        <button type="button" className="danger-button" onClick={()=>{close();void w.emptyTrash()}}>Vaciar papelera</button></div>
    </Modal>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
