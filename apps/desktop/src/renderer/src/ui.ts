import { create } from 'zustand'
import { loadPref, savePref } from './lib/utils.ts'

/** Which navigator the activity bar shows in the left sidebar. */
export type SidebarView = 'builder' | 'explorer'

interface UiState {
  sidebar: SidebarView
  /** Collapsed when the active activity-bar item is clicked again. */
  sidebarOpen: boolean
  /** File shown in the Code tab, relative to the project folder. */
  openFile: string | null
  /** Bottom Output panel. */
  panelOpen: boolean
  showSidebar(view: SidebarView): void
  setOpenFile(path: string | null): void
  togglePanel(open?: boolean): void
}

export const useUi = create<UiState>((set, get) => ({
  sidebar: 'builder',
  sidebarOpen: true,
  openFile: null,
  panelOpen: loadPref('panelOpen', false),
  showSidebar: (view) => {
    const { sidebar, sidebarOpen } = get()
    set(view === sidebar ? { sidebarOpen: !sidebarOpen } : { sidebar: view, sidebarOpen: true })
  },
  setOpenFile: (path) => set({ openFile: path }),
  togglePanel: (open) => {
    const next = open ?? !get().panelOpen
    savePref('panelOpen', next)
    set({ panelOpen: next })
  },
}))
