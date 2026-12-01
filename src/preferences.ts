import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { type Scope, type Mode, type SortOrder } from './api'

interface Layout { sidebar: number; list: number; showSidebar: boolean; showList: boolean; mode: Mode; sort: SortOrder; font: number; face: 'plex' | 'system' }
interface State extends Layout { scope: Scope; selectScope: (scope: Scope) => void; layout: (patch: Partial<Layout>) => void }
export const usePrefs = create<State>()(persist(set => ({
  sidebar: 218, list: 300, showSidebar: true, showList: true, mode: 'split' as Mode, sort: 'modified' as SortOrder, font: 15, face: 'plex' as const,
  scope: { kind: 'all' } as Scope, selectScope: scope => set({scope}), layout: patch => set(patch),
}), { name: 'folio-layout-v1', partialize: ({ sidebar,list,showSidebar,showList,mode,sort,font,face }) => ({ sidebar,list,showSidebar,showList,mode,sort,font,face }) }))
