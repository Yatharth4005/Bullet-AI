import { neon, type NeonQueryFunction } from '@neondatabase/serverless'

let client: NeonQueryFunction<false, false> | null = null
let schemaReady: Promise<void> | null = null

/** Neon over HTTP: one round trip per query, no connection pool to manage in a serverless function. */
export function sql(): NeonQueryFunction<false, false> {
  if (client) return client
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set on the server.')
  client = neon(url)
  return client
}

/**
 * Creates the two tables on first use, so a fresh Neon database needs no
 * migration step. Safe to run on every cold start.
 */
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const db = sql()
    await db`
      create table if not exists users (
        id uuid primary key default gen_random_uuid(),
        provider text not null check (provider in ('github', 'google')),
        provider_user_id text not null,
        email text,
        name text,
        login text,
        avatar_url text,
        created_at timestamptz not null default now(),
        last_login_at timestamptz not null default now(),
        unique (provider, provider_user_id)
      )`
    await db`
      create table if not exists sessions (
        token_hash text primary key,
        user_id uuid not null references users(id) on delete cascade,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      )`
    await db`create index if not exists sessions_user_id on sessions (user_id)`
  })().catch((err: unknown) => {
    schemaReady = null
    throw err
  })
  return schemaReady
}
