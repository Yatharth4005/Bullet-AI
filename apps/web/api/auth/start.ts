import { authorizeUrl, encodeState, errorMessage, isProvider, jsonResponse, loopbackUrl, redirect, validPort } from '../../server/auth.js'

/**
 * GET /api/auth/start?provider=github|google&port=<loopback port>&nonce=<app's random value>
 * Opened in the user's browser by the desktop app. Sends them on to GitHub or Google.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const provider = params.get('provider')
  const port = Number(params.get('port'))
  const nonce = params.get('nonce') ?? ''
  if (!validPort(port) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
    return jsonResponse({ error: 'Open this page from the Bullet AI app.' }, 400)
  }
  if (!isProvider(provider)) return redirect(loopbackUrl(port, { nonce, error: 'Unknown sign-in provider.' }))
  try {
    const state = encodeState({ provider, port, nonce, exp: Date.now() + 10 * 60_000 })
    return redirect(authorizeUrl(request, provider, state))
  } catch (err) {
    return redirect(loopbackUrl(port, { nonce, error: errorMessage(err) }))
  }
}
