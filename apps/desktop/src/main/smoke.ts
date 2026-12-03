import { app, BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { templatesDir } from './paths.ts'
import { listProjectFiles } from './projectFiles.ts'
import { createProject, listTemplates } from './projects.ts'
import { listTerminals, writeTerminal } from './terminal.ts'
import * as runtime from './runtime.ts'
import { setModel } from './settings.ts'

/**
 * Development harness, enabled by BULLET_SMOKE=<output folder>. Creates a project
 * from every template, checks that each compiles and renders without page errors,
 * exercises publish, and saves screenshots. With BULLET_SMOKE_TEMPLATES=1 the
 * screenshots are also written back as each template's gallery preview.
 *
 * With BULLET_SMOKE_PROMPT=<request> it instead runs one real turn of the AI
 * builder on a blank project (using the provider key from the environment) and
 * records what it did — the only check here that calls a live model.
 */
export async function runSmoke(win: BrowserWindow, outDir: string): Promise<void> {
  const report: Record<string, unknown> = { startedAt: new Date().toISOString() }
  const consoleErrors: string[] = []
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  // Never leave a harness run hanging on screen.
  const prompt = process.env.BULLET_SMOKE_PROMPT
  setTimeout(() => app.exit(1), prompt ? 600_000 : 240_000).unref()
  const shot = async (target: BrowserWindow, file: string) => {
    const image = await target.webContents.capturePage()
    await fs.writeFile(file, image.toPNG())
  }

  try {
    await fs.mkdir(outDir, { recursive: true })
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error') consoleErrors.push(event.message)
    })
    if (win.webContents.isLoading()) await new Promise<void>((r) => win.webContents.once('did-finish-load', () => r()))
    if (process.env.BULLET_SMOKE_SIGNIN) {
      // Signed-out run: capture the sign-in screen and stop.
      await wait(2500)
      report.signinSession = await win.webContents.executeJavaScript('window.bullet.auth.session().then((s) => s, (e) => String(e))')
      report.signinText = await win.webContents.executeJavaScript('document.body.innerText.slice(0, 300)')
      report.consoleErrors = consoleErrors
      await fs.writeFile(path.join(outDir, 'smoke.json'), JSON.stringify(report, null, 2))
      // A hidden window keeps its first frame; show it off-screen, unfocused, to paint the current one.
      if (!win.isVisible()) {
        win.setPosition(-4000, 0)
        win.showInactive()
      }
      win.webContents.invalidate()
      await wait(800)
      await shot(win, path.join(outDir, 'signin.png'))
      app.exit(0)
      return
    }
    // Wait for the home screen itself, and record how long the app took to get there.
    const started = Date.now()
    for (let i = 0; i < 100; i++) {
      if (await win.webContents.executeJavaScript("Boolean(document.querySelector('.home'))")) break
      await wait(200)
    }
    report.homeReadyMs = Date.now() - started
    report.ipcMs = await win.webContents.executeJavaScript(`(async () => {
      const time = async (fn) => { const t = performance.now(); await fn(); return Math.round(performance.now() - t) }
      return {
        settings: await time(() => window.bullet.settings.get()),
        templates: await time(() => window.bullet.templates.list()),
        projects: await time(() => window.bullet.projects.list()),
      }
    })()`)
    await wait(800)
    await shot(win, path.join(outDir, 'home.png'))

    if (prompt) {
      // The harness has its own settings folder, so this never touches the user's choice.
      if (process.env.BULLET_SMOKE_MODEL) {
        await setModel(process.env.BULLET_SMOKE_MODEL)
        await runtime.refreshCredentials()
      }
      const manifest = await createProject({ name: 'Agent live test', templateId: 'blank' })
      const opened = await runtime.openProject(manifest.id)
      const began = Date.now()
      await runtime.sendToAgent(manifest.id, prompt)
      let state = await runtime.openProject(manifest.id)
      while (state.busy && Date.now() - began < 540_000) {
        await wait(2000)
        state = await runtime.openProject(manifest.id)
      }
      const page = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } })
      const pageErrors: string[] = []
      page.webContents.on('console-message', (event) => {
        if (event.level === 'error') pageErrors.push(event.message)
      })
      await page.loadURL(opened.previewUrl)
      await wait(5000)
      await shot(page, path.join(outDir, 'agent-result.png'))
      page.destroy()
      const data = await runtime.dataSnapshot(manifest.id)
      // Record which key the app used, and what Settings looks like in that state.
      report.settings = await win.webContents.executeJavaScript('window.bullet.settings.get()')
      await win.webContents.executeJavaScript(`document.querySelector('[aria-label="Settings"]').click()`)
      await wait(1200)
      await shot(win, path.join(outDir, 'settings.png'))
      report.agent = {
        prompt,
        model: process.env.BULLET_SMOKE_MODEL ?? 'default',
        seconds: Math.round((Date.now() - began) / 1000),
        stillBusy: state.busy,
        chat: state.chat,
        problems: await runtime.checkProject(manifest.id),
        pageErrors,
        files: await listProjectFiles(path.join(process.env.BULLET_WORKSPACE ?? '', 'projects', manifest.id)).catch(() => []),
        tags: data.tags.map((t) => t.name),
        sources: data.statuses,
      }
      report.ok = true
      return
    }

    const templates = await listTemplates()
    const results: Record<string, unknown>[] = []
    let lastId = ''
    for (const t of templates) {
      const manifest = await createProject({ name: t.name, templateId: t.id })
      const opened = await runtime.openProject(manifest.id)
      const page = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } })
      const pageErrors: string[] = []
      page.webContents.on('console-message', (event) => {
        if (event.level === 'error') pageErrors.push(event.message)
      })
      await page.loadURL(opened.previewUrl)
      await wait(5000)
      const file = path.join(outDir, `template-${t.id}.png`)
      await shot(page, file)
      if (process.env.BULLET_SMOKE_TEMPLATES) await fs.copyFile(file, path.join(templatesDir(), t.id, 'preview.png'))
      const text = (await page.webContents.executeJavaScript('document.body.innerText.slice(0, 400)')) as string
      page.destroy()
      const problems = await runtime.checkProject(manifest.id)
      const data = await runtime.dataSnapshot(manifest.id)
      results.push({
        template: t.id,
        previewUrl: opened.previewUrl,
        problems,
        pageErrors,
        tags: data.tags.length,
        liveTags: data.tags.filter((x) => x.sample?.q === 'good').length,
        statuses: data.statuses,
        text,
      })
      if (t.id === 'plant-overview' || !lastId) lastId = manifest.id
      await runtime.closeProject(manifest.id)
    }
    report.templates = results

    if (lastId) {
      await win.webContents.executeJavaScript(`window.__bulletNav(${JSON.stringify(lastId)})`)
      await wait(6000)
      await shot(win, path.join(outDir, 'workspace.png'))
      for (const tab of ['code', 'data']) {
        await win.webContents.executeJavaScript(`window.__bulletTab(${JSON.stringify(tab)})`)
        await wait(2000)
        await shot(win, path.join(outDir, `workspace-${tab}.png`))
        if (tab === 'code') {
          // The editor must fit its pane and scroll inside it, not grow to the file's height.
          report.codeScroll = await win.webContents.executeJavaScript(`(() => {
            const el = document.querySelector('.editor .cm-scroller')
            if (!el) return null
            const before = el.scrollTop
            el.scrollTop = 400
            const result = { clientHeight: el.clientHeight, scrollHeight: el.scrollHeight, windowHeight: innerHeight, scrolled: el.scrollTop > before }
            el.scrollTop = 0
            return result
          })()`)
        }
      }

      // Integrated terminal: open it with Ctrl+`, run a command in the real shell, read it back.
      await win.webContents.executeJavaScript(`window.__bulletTab('preview')`)
      await win.webContents.executeJavaScript(
        "window.dispatchEvent(new KeyboardEvent('keydown', { key: '`', code: 'Backquote', ctrlKey: true }))",
      )
      await wait(4000)
      const terminals = listTerminals()
      if (terminals[0]) writeTerminal(terminals[0], 'echo bullet-terminal-ok' + String.fromCharCode(13))
      await wait(3000)
      const terminalText = String(await win.webContents.executeJavaScript("document.querySelector('.xterm-rows')?.textContent ?? ''"))
      report.terminal = { sessions: terminals.length, echoed: terminalText.includes('bullet-terminal-ok') }
      await shot(win, path.join(outDir, 'workspace-terminal.png'))

      const published = await runtime.startPublish(lastId)
      const local = `http://localhost:${published.port}/`
      const res = await fetch(local)
      const html = await res.text()
      const asset = /(?:src|href)="(\/assets\/[^"]+)"/.exec(html)?.[1]
      const assetRes = asset ? await fetch(new URL(asset, local)) : null
      report.publish = {
        ...published,
        status: res.status,
        htmlBytes: html.length,
        asset,
        assetStatus: assetRes?.status,
        spaFallback: (await fetch(new URL('/some/route', local))).status,
        missingAsset: (await fetch(new URL('/assets/nope.js', local))).status,
      }
      const page = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } })
      await page.loadURL(local)
      await wait(4000)
      await shot(page, path.join(outDir, 'published.png'))
      page.destroy()
      await runtime.stopPublish(lastId)
    }
    report.consoleErrors = consoleErrors
    report.ok = true
  } catch (err) {
    report.ok = false
    report.error = err instanceof Error ? (err.stack ?? err.message) : String(err)
  } finally {
    report.consoleErrors = consoleErrors
    await fs.writeFile(path.join(outDir, 'smoke.json'), JSON.stringify(report, null, 2)).catch(() => {})
    app.quit()
  }
}
