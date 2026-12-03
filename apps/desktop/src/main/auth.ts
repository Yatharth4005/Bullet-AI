import { app, safeStorage, shell } from 'electron'
import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import type { AuthProvider, AuthSession, AuthUser } from '../shared/types.ts'
import { setWorkspaceUser } from './paths.ts'

/**
 * Sign-in with GitHub or Google.
 *
 * The OAuth exchange runs on the Bullet AI website (apps/web/api), which keeps the
 * OAuth secrets and the Neon connection string. The app opens the system browser
 * and listens once on a loopback port for the session token, the same pattern the
 * GitHub and Google command-line tools use. The token is stored encrypted with the
 * OS keychain (DPAPI on Windows).
 *
 * Each account gets its own projects folder (see paths.ts), so people sharing a
 * PC never see each other's projects.
 */

/** Base URL of the auth API. Set MAIN_VITE_AUTH_URL in apps/desktop/.env.local for builds. */
export function authServer(): string {
  const configured = import.meta.env.MAIN_VITE_AUTH_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  return app.isPackaged ? '' : 'http://localhost:5300'
}

interface Stored {
  /** Session token encrypted with safeStorage, base64. */
  token: string
  user: AuthUser
}

let current: AuthUser | null = null
let pending: { cancel(): void } | null = null

function file(): string {
  return path.join(app.getPath('userData'), 'account.json')
}

async function load(): Promise<{ token: string; user: AuthUser } | null> {
  try {
    const stored = JSON.parse(await fs.readFile(file(), 'utf8')) as Stored
    if (!safeStorage.isEncryptionAvailable()) return null
    return { token: safeStorage.decryptString(Buffer.from(stored.token, 'base64')), user: stored.user }
  } catch {
    return null
  }
}

async function save(token: string, user: AuthUser): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer cannot store the sign-in securely (OS encryption is unavailable).')
  const stored: Stored = { token: safeStorage.encryptString(token).toString('base64'), user }
  await fs.mkdir(path.dirname(file()), { recursive: true })
  await fs.writeFile(file(), JSON.stringify(stored, null, 2), 'utf8')
}

async function forget(): Promise<void> {
  await fs.rm(file(), { force: true })
}

type MeResult = { ok: true; user: AuthUser } | { ok: false; unauthorized: boolean; message: string }

async function fetchMe(token: string): Promise<MeResult> {
  try {
    const response = await fetch(`${authServer()}/api/auth/me`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 401) return { ok: false, unauthorized: true, message: 'Your sign-in has expired.' }
    const body = (await response.json().catch(() => ({}))) as { user?: AuthUser; error?: string }
    if (!response.ok || !body.user) return { ok: false, unauthorized: false, message: body.error ?? `Sign-in server error (${response.status}).` }
    return { ok: true, user: body.user }
  } catch {
    return { ok: false, unauthorized: false, message: 'Could not reach the sign-in server.' }
  }
}

async function activate(user: AuthUser | null): Promise<void> {
  current = user
  await setWorkspaceUser(user?.id ?? null)
}

function session(extra: Partial<AuthSession> = {}): AuthSession {
  return { user: current, server: authServer(), ...extra }
}

/** The signed-in account. Works offline with the last account seen, until the server says the session ended. */
export async function getSession(): Promise<AuthSession> {
  if (process.env.BULLET_SMOKE_SIGNIN) return session()
  if (process.env.BULLET_SMOKE) {
    // The test harness runs without an account and uses the shared projects folder.
    current = { id: 'smoke', provider: 'github', name: 'Smoke test', email: null, login: null }
    return session()
  }
  if (current) return session()
  const stored = await load()
  if (!stored) return session()
  const me = await fetchMe(stored.token)
  if (me.ok) {
    await save(stored.token, me.user)
    await activate(me.user)
    return session()
  }
  if (me.unauthorized) {
    await forget()
    return session({ message: me.message })
  }
  // Server unreachable: keep working with the account saved on this PC.
  await activate(stored.user)
  return session({ offline: true })
}

const DONE_PAGE = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;display:grid;place-items:center;height:100vh;background:#f1f2ef;color:#121517;font:16px/1.5 'Segoe UI',system-ui,sans-serif}
main{max-width:420px;padding:24px}h1{font-size:20px;margin:0 0 6px}p{margin:0;color:#474e54}</style></head>
<body><main><h1>${title}</h1><p>${body}</p></main></body></html>`

/** Opens the browser for GitHub or Google and resolves once the app has a session. */
export async function signIn(provider: AuthProvider): Promise<AuthSession> {
  const server = authServer()
  if (!server) throw new Error('This build has no sign-in server configured.')
  pending?.cancel()
  const nonce = randomBytes(24).toString('base64url')

  const token = await new Promise<string>((resolve, reject) => {
    let settled = false
    const listener = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (url.pathname !== '/callback' || url.searchParams.get('nonce') !== nonce) {
        res.writeHead(404).end()
        return
      }
      const error = url.searchParams.get('error')
      const value = url.searchParams.get('token')
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(
        error || !value
          ? DONE_PAGE('Sign-in did not finish', `${error ?? 'No session was returned.'} You can close this tab and try again in Bullet AI.`)
          : DONE_PAGE('You are signed in', 'You can close this tab and go back to Bullet AI.'),
      )
      finish(() => (error || !value ? reject(new Error(error ?? 'No session was returned.')) : resolve(value)))
    })
    const timer = setTimeout(() => finish(() => reject(new Error('Sign-in timed out. Try again.'))), 5 * 60_000)
    function finish(action: () => void): void {
      if (settled) return
      settled = true
      clearTimeout(timer)
      pending = null
      listener.close()
      action()
    }
    pending = { cancel: () => finish(() => reject(new Error('Sign-in was cancelled.'))) }
    listener.on('error', (err) => finish(() => reject(err)))
    listener.listen(0, '127.0.0.1', () => {
      const { port } = listener.address() as AddressInfo
      const start = new URL(`${server}/api/auth/start`)
      start.searchParams.set('provider', provider)
      start.searchParams.set('port', String(port))
      start.searchParams.set('nonce', nonce)
      shell.openExternal(start.toString()).catch((err: unknown) => finish(() => reject(err)))
    })
  })

  const me = await fetchMe(token)
  if (!me.ok) throw new Error(me.message)
  await save(token, me.user)
  await activate(me.user)
  return session()
}

export function cancelSignIn(): void {
  pending?.cancel()
}

/** Ends the session on the server (best effort) and on this PC. */
export async function signOut(): Promise<AuthSession> {
  const stored = await load()
  if (stored) {
    await fetch(`${authServer()}/api/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${stored.token}` },
      signal: AbortSignal.timeout(5_000),
    }).catch(() => {})
  }
  await forget()
  await activate(null)
  return session()
}
