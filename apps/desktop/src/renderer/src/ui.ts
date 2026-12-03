import { create } from 'zustand'
import { loadPref, savePref } from './lib/utils.ts'

/** Which navigator the activity bar shows in the left sidebar. */
export type SidebarView = 'builder' | 'explorer'

/** What the bottom panel shows. */
export type PanelTab = 'output' | 'terminal'

interface UiState {
  sidebar: SidebarView
  /** Collapsed when the active activity-bar item is clicked again. */
  sidebarOpen: boolean
  /** File shown in the Code tab, relative to the project folder. */
  openFile: string | null
  /** Bottom panel (Output and Terminal). */
  panelOpen: boolean
  panelTab: PanelTab
  /** Opens the bottom panel on a tab. */
  showPanel(tab: PanelTab): void
  showSidebar(view: SidebarView): void
  setOpenFile(path: string | null): void
  togglePanel(open?: boolean): void
}

export const useUi = create<UiState>((set, get) => ({
  sidebar: 'builder',
  sidebarOpen: true,
  openFile: null,
  panelOpen: loadPref('panelOpen', false),
  panelTab: loadPref<PanelTab>('panelTab', 'output'),
  showPanel: (tab) => {
    savePref('panelOpen', true)
    savePref('panelTab', tab)
    set({ panelOpen: true, panelTab: tab })
  },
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
