import { invoke } from '@tauri-apps/api/core'

export const inbox = '00000000-0000-4000-8000-000000000001'
export type Scope = { kind: 'all' | 'trash' } | { kind: 'notebook' | 'tag'; value: string }
export type Mode = 'editor' | 'split' | 'preview'
export type SortOrder = 'modified' | 'created' | 'title'
export type Relocate = { kind: 'trash' | 'restore' } | { kind: 'move'; value: string }
export interface Book { id: string; name: string; parent: string | null; count: number }
export interface Catalog { books: Book[]; tags: string[]; total: number; trash: number }
export interface Row { id: string; title: string; excerpt: string; modified: string }
export interface Draft { id: string; revision: string; title: string; tags: string[]; body: string }
export interface Note extends Draft { created: string; modified: string; notebook: string; deleted: number | null }
export interface Saved { doc: Note; conflict: boolean; warning: string | null }
type Operations = {
  catalog: [object, Catalog]; reconcile: [object, Catalog]
  search: [{ scope: Scope; query: string; sort?: SortOrder }, Row[]]; open: [{ id: string }, Note]
  create: [{ book: string | null; tags: string[] }, Saved]; save: [{ draft: Draft }, Saved]
  duplicate: [{ id: string }, Saved]; relocate: [{ id: string; action: Relocate }, Saved]
  purge: [{ id: string }, null]; emptyTrash: [object, number]
  newBook: [{ name: string; parent: string | null }, string]
  renameBook: [{ id: string; name: string }, null]; deleteBook: [{ id: string }, null]
  import: [{ book: string | null }, Saved | null]; export: [{ id: string }, string | null]
  openLink: [{ url: string }, null]
}

declare global { interface Window { readonly __FOLIO_SESSION__: string } }
export function command<K extends keyof Operations>(op: K, args: Operations[K][0]): Promise<Operations[K][1]> {
  return invoke('library_command', { token: window.__FOLIO_SESSION__, command: { op, ...args } })
}
export function closeWindow() { return invoke('finish_close', { token: window.__FOLIO_SESSION__ }) }
export function enableCloseGuard() { return invoke('enable_close_guard', { token: window.__FOLIO_SESSION__ }) }
export function scopeKey(scope: Scope) { return 'value' in scope ? scope.kind + '/' + scope.value : scope.kind }
