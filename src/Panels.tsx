import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, ChevronDown, ChevronRight, Folder, Inbox, ListFilter, Search, X, ArrowDownWideNarrow } from 'lucide-react'
import { inbox, type Book, type Row, type SortOrder } from './api'

export function IconButton({label, children, onClick, active, disabled}: {label:string;children:ReactNode;onClick:()=>void;active?:boolean;disabled?:boolean}) {
  return <button type="button" className={'icon-button' + (active ? ' active' : '')} aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</button>
}
function BookBranch({ books, selected, onPick, collapsed, toggle, parent = null, depth = 0 }: {
  books: Book[]; selected:string; onPick:(id:string)=>void; collapsed:Set<string>; toggle:(id:string)=>void; parent?:string|null; depth?:number
}) {
  return <>{books.filter(b => b.parent === parent).map(b => {
    const hasChildren = books.some(c => c.parent === b.id)
    const isCollapsed = collapsed.has(b.id)
    return <div key={b.id}>
      <div className="book-row" style={{paddingLeft: 4 + depth * 14}}>
        {hasChildren
          ? <button type="button" className="book-toggle" aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? 'Expandir sub-notebooks' : 'Contraer sub-notebooks'} onClick={() => toggle(b.id)}>
              {isCollapsed ? <ChevronRight/> : <ChevronDown/>}
            </button>
          : <span className="book-toggle-spacer" aria-hidden="true"/>}
        <button className={'nav-row' + (selected === b.id ? ' selected' : '')} aria-current={selected === b.id ? 'page' : undefined}
          onClick={() => onPick(b.id)}>
          {b.id === inbox ? <Inbox/> : <Folder/>}<span>{b.name}</span>{b.count > 0 && <small>{b.count}</small>}
        </button>
      </div>
      {hasChildren && !isCollapsed && <BookBranch books={books} selected={selected} onPick={onPick} collapsed={collapsed} toggle={toggle} parent={b.id} depth={depth + 1}/>}
    </div>
  })}</>
}
export function BookTree({ books, selected, onPick }: { books: Book[]; selected:string; onPick:(id:string)=>void }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    if (!selected) return
    const ancestors: string[] = []
    let current = books.find(b => b.id === selected)?.parent ?? null
    while (current) {
      if (ancestors.includes(current)) break
      ancestors.push(current)
      current = books.find(b => b.id === current)?.parent ?? null
    }
    if (ancestors.some(id => collapsed.has(id))) {
      setCollapsed(prev => {
        const next = new Set(prev)
        ancestors.forEach(id => next.delete(id))
        return next
      })
    }
  }, [books, selected])
  const toggle = (id: string) => setCollapsed(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  return <BookBranch books={books} selected={selected} onPick={onPick} collapsed={collapsed} toggle={toggle}/>
}
export function Divider({label, width, set, min, max}: {label:string;width:number;set:(n:number)=>void;min:number;max:number}) {
  const bounded = (newWidth: number) => set(Math.min(max, Math.max(min, newWidth)))
  const start = useRef({x:0, width:0})
  return <div className="divider" role="separator" aria-label={label} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={width} tabIndex={0}
    onPointerDown={e => { start.current = {x:e.clientX,width}; e.currentTarget.setPointerCapture(e.pointerId) }}
    onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) bounded(start.current.width + e.clientX - start.current.x) }}
    onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {e.preventDefault(); bounded(width + (e.key === 'ArrowRight' ? 12 : -12))} }}/>}
export function NoteList({title, headerAction, rows, query, sort, onSort, selected, setQuery, open, storedScroll, onScroll, context, onDelete}: {
  title:string;headerAction?:ReactNode;rows:Row[];query:string;sort:SortOrder;onSort:(sort:SortOrder)=>void;selected?:string;setQuery:(s:string)=>void;open:(id:string)=>void;storedScroll:()=>number;
  onScroll:(top:number)=>void;context:string;onDelete:()=>void
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const [top,setTop] = useState(0)
  const [height,setHeight] = useState(700)
  const rowHeight = 88
  const first = Math.min(Math.max(0, Math.floor(top / rowHeight) - 4), Math.max(0, rows.length - 1))
  const last = first + Math.ceil(height / rowHeight) + 9
  useLayoutEffect(() => { if (scroll.current) { scroll.current.scrollTop = storedScroll(); setTop(scroll.current.scrollTop) } }, [context,query,rows])
  useEffect(() => {
    const node = scroll.current!
    const observer = new ResizeObserver(() => setHeight(node.clientHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <><div className="list-head"><div className="list-heading"><h1>{title}</h1><span className="count">{rows.length}</span>{headerAction}</div>
    <div className="search"><Search/><input id="note-search" type="search" aria-label="Buscar en las notas" placeholder="Buscar notas…" value={query} onChange={e => setQuery(e.target.value)}/>
    {query ? <IconButton label="Limpiar búsqueda" onClick={() => setQuery('')}><X/></IconButton> : <kbd>Ctrl K</kbd>}</div>
    <div className="sort"><ArrowDownWideNarrow/>{query ? 'Relevancia' : <select className="sort-select" aria-label="Ordenar notas" value={sort} onChange={e => onSort(e.target.value as SortOrder)}>
      <option value="modified">Última modificación</option>
      <option value="created">Fecha de creación</option>
      <option value="title">Título A–Z</option>
    </select>}</div></div>
    <div className="list-scroll" ref={scroll} id="notes-list" role="listbox" aria-label="Notas" tabIndex={0}
      aria-activedescendant={rows.slice(first,last).some(r=>r.id===selected) ? 'row-'+selected : undefined}
      onScroll={e => {const value=e.currentTarget.scrollTop;setTop(value);onScroll(value)}}
      onKeyDown={e => {
        if (e.key === 'Delete' && selected && rows.some(row => row.id === selected)) { e.preventDefault(); onDelete() }
        if (!rows.length || !['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
        e.preventDefault()
        const index = rows.findIndex(n=>n.id===selected)
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length-1 : Math.max(0,Math.min(rows.length-1,index+(e.key==='ArrowDown'?1:-1)))
        const el = e.currentTarget
        if (next*rowHeight<el.scrollTop) el.scrollTop=next*rowHeight
        else if ((next+1)*rowHeight>el.scrollTop+el.clientHeight) el.scrollTop=(next+1)*rowHeight-el.clientHeight
        open(rows[next].id)
      }}>
      {!rows.length && <div className="list-empty">{query ? <ListFilter/> : <BookOpen/>}<span>{query ? 'Sin coincidencias' : 'Sin notas'}</span></div>}
      <div style={{height: rows.length*rowHeight, position:'relative'}}>
        {rows.slice(first,last).map((n,i)=><div key={n.id} id={'row-'+n.id} role="option" aria-selected={n.id===selected} className="note-row" style={{top:(first+i)*rowHeight}}
          onClick={()=>{scroll.current?.focus();open(n.id)}}>
          <strong>{n.title}</strong><p>{n.excerpt || 'Sin contenido'}</p><time dateTime={n.modified}>{new Date(n.modified).toLocaleDateString('es-CL',{day:'numeric',month:'short',year:'numeric'})}</time>
        </div>)}
      </div>
    </div></>
}
