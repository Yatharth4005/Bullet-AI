import { endSession, errorMessage, jsonResponse } from '../../server/auth.js'

/** POST /api/auth/logout with `Authorization: Bearer <token>`: ends that session. */
export async function POST(request: Request): Promise<Response> {
  try {
    await endSession(request)
    return jsonResponse({ ok: true })
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500)
  }
}
