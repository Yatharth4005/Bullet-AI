import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { ensureSchema, sql } from './db.js'

/**
 * Sign-in for the Bullet AI desktop app.
 *
 * The app cannot hold OAuth secrets or the database password (its installer is
 * public), so this server does the OAuth exchange and hands the app a session
 * token over a loopback redirect, the way the GitHub and Google CLIs do:
 *
 *   app → browser → /api/auth/start → GitHub/Google → /api/auth/callback
 *       → http://127.0.0.1:<port>/callback?token=… (the app's own one-shot listener)
 *
 * Only a SHA-256 hash of each session token is stored in Neon.
 */

export type Provider = 'github' | 'google'

export interface AccountUser {
  id: string
  provider: Provider
  name: string
  email: string | null
  login: string | null
}

interface ProviderConfig {
  authorizeUrl: string
  scope: string
  clientId?: string
  clientSecret?: string
}

const SESSION_DAYS = 30

function providerConfig(provider: Provider): ProviderConfig {
  if (provider === 'github') {
    return {
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      scope: 'read:user user:email',
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    }
  }
  return {
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    scope: 'openid email profile',
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  }
}

export function isProvider(value: unknown): value is Provider {
  return value === 'github' || value === 'google'
}

const PROVIDER_NAMES: Record<Provider, string> = { github: 'GitHub', google: 'Google' }

/** The callback URL registered with both providers: this deployment's own /api/auth/callback. */
export function callbackUrl(request: Request): string {
  const configured = process.env.PUBLIC_URL?.replace(/\/+$/, '')
  return `${configured || new URL(request.url).origin}/api/auth/callback`
}

// ---------- Signed state ----------

interface State {
  provider: Provider
  /** Port of the desktop app's loopback listener. */
  port: number
  /** The app's own random value, echoed back so it can match the reply to its request. */
  nonce: string
  exp: number
}

function secret(): string {
  const value = process.env.AUTH_SECRET
  if (!value || value.length < 32) throw new Error('AUTH_SECRET must be set on the server (at least 32 characters).')
  return value
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url')
}

export function encodeState(state: State): string {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url')
  return `${payload}.${sign(payload)}`
}

export function decodeState(raw: string | null): State | null {
  if (!raw) return null
  const [payload, mac] = raw.split('.')
  if (!payload || !mac) return null
  const expected = Buffer.from(sign(payload))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const state = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as State
    if (!isProvider(state.provider) || !validPort(state.port) || typeof state.nonce !== 'string') return null
    if (Date.now() > state.exp) return null
    return state
  } catch {
    return null
  }
}

export function validPort(port: unknown): port is number {
  return typeof port === 'number' && Number.isInteger(port) && port >= 1024 && port <= 65535
}

/** Where the browser goes back to: the app's listener on this same computer. */
export function loopbackUrl(port: number, params: Record<string, string>): string {
  const url = new URL(`http://127.0.0.1:${port}/callback`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url.toString()
}

// ---------- OAuth ----------

export function authorizeUrl(request: Request, provider: Provider, state: string): string {
  const config = providerConfig(provider)
  if (!config.clientId || !config.clientSecret) throw new Error(`${PROVIDER_NAMES[provider]} sign-in is not set up on the server yet.`)
  const url = new URL(config.authorizeUrl)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', callbackUrl(request))
  url.searchParams.set('scope', config.scope)
  url.searchParams.set('state', state)
  url.searchParams.set('response_type', 'code')
  if (provider === 'google') url.searchParams.set('prompt', 'select_account')
  if (provider === 'github') url.searchParams.set('allow_signup', 'true')
  return url.toString()
}

interface Profile {
  providerUserId: string
  email: string | null
  name: string
  login: string | null
  avatarUrl: string | null
}

async function json<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) throw new Error(`${what} failed (${response.status}).`)
  return (await response.json()) as T
}

async function githubProfile(request: Request, code: string): Promise<Profile> {
  const config = providerConfig('github')
  const token = await json<{ access_token?: string; error_description?: string }>(
    await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: callbackUrl(request) }),
    }),
    'GitHub sign-in',
  )
  if (!token.access_token) throw new Error(token.error_description || 'GitHub did not return an access token.')
  const headers = { authorization: `Bearer ${token.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'bullet-ai' }
  const user = await json<{ id: number; login: string; name: string | null; email: string | null; avatar_url: string | null }>(
    await fetch('https://api.github.com/user', { headers }),
    'Reading the GitHub profile',
  )
  let email = user.email
  if (!email) {
    // A private email is only returned by the emails endpoint.
    const emails = await fetch('https://api.github.com/user/emails', { headers })
      .then((r) => (r.ok ? (r.json() as Promise<{ email: string; primary: boolean; verified: boolean }[]>) : []))
      .catch(() => [])
    email = emails.find((e) => e.primary && e.verified)?.email ?? null
  }
  return { providerUserId: String(user.id), email, name: user.name || user.login, login: user.login, avatarUrl: user.avatar_url }
}

async function googleProfile(request: Request, code: string): Promise<Profile> {
  const config = providerConfig('google')
  const token = await json<{ access_token?: string }>(
    await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.clientId ?? '',
        client_secret: config.clientSecret ?? '',
        redirect_uri: callbackUrl(request),
        grant_type: 'authorization_code',
      }),
    }),
    'Google sign-in',
  )
  if (!token.access_token) throw new Error('Google did not return an access token.')
  const user = await json<{ sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string }>(
    await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${token.access_token}` } }),
    'Reading the Google profile',
  )
  const email = user.email && user.email_verified !== false ? user.email : null
  return { providerUserId: user.sub, email, name: user.name || email || 'Google user', login: null, avatarUrl: user.picture ?? null }
}

export function fetchProfile(request: Request, provider: Provider, code: string): Promise<Profile> {
  return provider === 'github' ? githubProfile(request, code) : googleProfile(request, code)
}

// ---------- Users and sessions ----------

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Creates or updates the account, then opens a new session. Returns the raw session token. */
export async function signInUser(provider: Provider, profile: Profile): Promise<string> {
  await ensureSchema()
  const db = sql()
  const rows = (await db`
    insert into users (provider, provider_user_id, email, name, login, avatar_url)
    values (${provider}, ${profile.providerUserId}, ${profile.email}, ${profile.name}, ${profile.login}, ${profile.avatarUrl})
    on conflict (provider, provider_user_id) do update
      set email = excluded.email, name = excluded.name, login = excluded.login,
          avatar_url = excluded.avatar_url, last_login_at = now()
    returning id`) as { id: string }[]
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString()
  await db`insert into sessions (token_hash, user_id, expires_at) values (${hashToken(token)}, ${rows[0]!.id}, ${expires})`
  // Housekeeping: drop this user's expired sessions.
  await db`delete from sessions where user_id = ${rows[0]!.id} and expires_at < now()`
  return token
}

function bearer(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match ? match[1]! : null
}

export async function userFromRequest(request: Request): Promise<AccountUser | null> {
  const token = bearer(request)
  if (!token) return null
  await ensureSchema()
  const rows = (await sql()`
    select u.id, u.provider, u.name, u.email, u.login
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`) as AccountUser[]
  return rows[0] ?? null
}

export async function endSession(request: Request): Promise<void> {
  const token = bearer(request)
  if (!token) return
  await ensureSchema()
  await sql()`delete from sessions where token_hash = ${hashToken(token)}`
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } })
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
