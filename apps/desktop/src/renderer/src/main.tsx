import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { useStore, type Tab } from './store.ts'
import './styles.css'

window.__bulletNav = (projectId) => void useStore.getState().openProject(projectId)
window.__bulletTab = (tab) => useStore.getState().setTab(tab as Tab)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
