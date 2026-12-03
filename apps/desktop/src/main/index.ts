import { app, BrowserWindow, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerIpc } from './ipc.ts'
import { ensureWorkspace } from './paths.ts'
import { setEventSink, shutdownAll } from './runtime.ts'
import { setTerminalSink } from './terminal.ts'
import { runSmoke } from './smoke.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const smoke = Boolean(process.env.BULLET_SMOKE)
// The harness screenshots the window; keep it painting even when another window covers it.
if (smoke) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// Give the harness its own settings folder so it can run beside the real app
// (separate single-instance lock) and never reads or changes saved keys.
if (smoke) {
  const userData = path.join(process.env.BULLET_SMOKE!, 'userdata')
  mkdirSync(userData, { recursive: true })
  app.setPath('userData', userData)
}
let mainWindow: BrowserWindow | null = null

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    backgroundColor: '#16181b',
    title: 'Bullet AI',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#16181b', symbolColor: '#878d95', height: 40 },
    webPreferences: {
      preload: path.join(here, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !smoke,
    },
  })
  win.removeMenu()
  // BULLET_SMOKE_HIDDEN runs the harness without putting a window on screen.
  win.once('ready-to-show', () => {
    if (!process.env.BULLET_SMOKE_HIDDEN) win.show()
  })

  // The window only ever shows the app itself; links open in the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(path.join(here, '../renderer/index.html'))
  return win
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  void app.whenReady().then(async () => {
    await ensureWorkspace()
    registerIpc()
    setEventSink((event) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('agent:event', event)
    })
    setTerminalSink((event) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('terminal:event', event)
    })
    mainWindow = createWindow()
    mainWindow.on('closed', () => (mainWindow = null))
    if (process.env.BULLET_SMOKE) void runSmoke(mainWindow, process.env.BULLET_SMOKE)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  let cleaned = false
  app.on('before-quit', (event) => {
    if (cleaned) return
    // Stop preview servers, LAN servers and data sources before the process exits.
    event.preventDefault()
    cleaned = true
    void shutdownAll().finally(() => app.quit())
  })
}
