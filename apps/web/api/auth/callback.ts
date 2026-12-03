import { decodeState, errorMessage, fetchProfile, loopbackUrl, redirect, signInUser } from '../../server/auth.js'

/**
 * GET /api/auth/callback?code=…&state=…
 * GitHub and Google send the browser here. Exchanges the code, records the
 * account in Neon, then hands a session token to the app's loopback listener.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  let state: ReturnType<typeof decodeState>
  try {
    state = decodeState(params.get('state'))
  } catch (err) {
    // Server misconfiguration (AUTH_SECRET missing): say so instead of a bare 500.
    return new Response(errorMessage(err), { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }
  if (!state) {
    return new Response('This sign-in link has expired. Start again from the Bullet AI app.', {
      status: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const back = (extra: Record<string, string>) => redirect(loopbackUrl(state.port, { nonce: state.nonce, ...extra }))

  const denied = params.get('error')
  if (denied) return back({ error: denied === 'access_denied' ? 'Sign-in was cancelled.' : `Sign-in failed: ${denied}` })

  const code = params.get('code')
  if (!code) return back({ error: 'The provider did not return a sign-in code.' })
  try {
    const profile = await fetchProfile(request, state.provider, code)
    const token = await signInUser(state.provider, profile)
    return back({ token })
  } catch (err) {
    return back({ error: errorMessage(err) })
  }
}
