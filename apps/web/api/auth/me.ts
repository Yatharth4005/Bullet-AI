import { errorMessage, jsonResponse, userFromRequest } from '../../server/auth.js'

/** GET /api/auth/me with `Authorization: Bearer <token>`: the signed-in account, or 401. */
export async function GET(request: Request): Promise<Response> {
  try {
    const user = await userFromRequest(request)
    if (!user) return jsonResponse({ error: 'Not signed in.' }, 401)
    return jsonResponse({ user })
  } catch (err) {
    return jsonResponse({ error: errorMessage(err) }, 500)
  }
}
