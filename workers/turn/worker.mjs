const TURN_API_BASE = 'https://rtc.live.cloudflare.com/v1/turn/keys'
const DEFAULT_TTL_SECONDS = 3600
const MIN_TTL_SECONDS = 300
const MAX_TTL_SECONDS = 86_400

function parseAllowedOrigins(value) {
  return String(value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

function corsHeaders(allowedOrigin) {
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  }
  if (allowedOrigin) headers['Access-Control-Allow-Origin'] = allowedOrigin
  return headers
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  })
}

function normalizeTtl(value) {
  const parsed = Number(value)
  const ttl = Number.isFinite(parsed) && parsed !== 0 ? parsed : DEFAULT_TTL_SECONDS
  return Math.min(MAX_TTL_SECONDS, Math.max(MIN_TTL_SECONDS, Math.floor(ttl)))
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') ?? ''
    const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS)

    let allowedOrigin = '*'
    if (allowedOrigins.length > 0) {
      // An empty allowlist means "any origin" and is only meant for testing.
      if (!origin || !allowedOrigins.includes(origin)) {
        return json({ error: 'origin not allowed' }, 403, corsHeaders(null))
      }
      allowedOrigin = origin
    }

    const headers = corsHeaders(allowedOrigin)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers })
    }

    if (request.method !== 'GET' && request.method !== 'POST') {
      return json(
        { error: 'method not allowed' },
        405,
        { ...headers, Allow: 'GET, POST, OPTIONS' },
      )
    }

    const keyId = env.TURN_KEY_ID
    const apiToken = env.TURN_KEY_API_TOKEN
    if (!keyId || !apiToken) {
      return json({ error: 'TURN key not configured' }, 500, headers)
    }

    const ttl = normalizeTtl(env.TURN_TTL_SECONDS)

    let upstream
    try {
      upstream = await fetch(
        `${TURN_API_BASE}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl }),
        },
      )
    } catch {
      return json({ error: 'turn credential request failed' }, 502, headers)
    }

    if (!upstream.ok) {
      return json({ error: 'turn credential request failed' }, 502, headers)
    }

    let data
    try {
      data = await upstream.json()
    } catch {
      return json({ error: 'turn credential request failed' }, 502, headers)
    }

    if (!data || typeof data !== 'object') {
      return json({ error: 'turn credential request failed' }, 502, headers)
    }

    const iceServers = Array.isArray(data.iceServers) ? data.iceServers : []
    return json({ iceServers }, 200, headers)
  },
}
