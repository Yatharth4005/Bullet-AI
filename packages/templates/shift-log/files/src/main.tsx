import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@bullet/plant' // theme colors (light and dark) used by src/index.css
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
