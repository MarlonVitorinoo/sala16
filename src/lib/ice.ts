import { TURN_CONFIG } from '../config'

/**
 * TURN is optional. This module resolves relay credentials from a small
 * endpoint (the Cloudflare Worker in workers/turn) and falls back to the
 * static VITE_TURN_ICE_SERVERS config when the endpoint is absent or fails.
 */

export type TurnEndpointResponse = { iceServers?: RTCIceServer[] }

const CACHE_TTL_MS = 5 * 60 * 1000
const FETCH_TIMEOUT_MS = 4_000

type CacheEntry = {
  endpoint: string
  expiresAt: number
  servers: RTCIceServer[]
}

let cache: CacheEntry | null = null
let inFlight: { endpoint: string; promise: Promise<RTCIceServer[]> } | null = null
let generation = 0

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isTurnUrl(url: string): boolean {
  const lower = url.toLowerCase()
  return lower.startsWith('turn:') || lower.startsWith('turns:')
}

function normalizeUrls(value: unknown): string[] | null {
  if (typeof value === 'string') {
    const url = value.trim()
    return url ? [url] : null
  }

  if (!Array.isArray(value) || value.length === 0) return null

  const urls: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    const url = item.trim()
    if (!url) return null
    urls.push(url)
  }
  return urls
}

/**
 * Accepts an untrusted list (env JSON, endpoint payload) and returns only the
 * entries that can actually be handed to RTCPeerConnection. Invalid entries
 * are dropped instead of throwing so a bad config never blocks a room.
 */
export function normalizeIceServers(value: unknown): RTCIceServer[] {
  if (!Array.isArray(value)) return []

  const servers: RTCIceServer[] = []

  for (const entry of value) {
    if (!isRecord(entry)) continue

    const urls = normalizeUrls(entry.urls)
    if (!urls) continue

    if (entry.username !== undefined && typeof entry.username !== 'string') continue
    if (entry.credential !== undefined && typeof entry.credential !== 'string') continue

    const username = typeof entry.username === 'string' ? entry.username : ''
    const credential = typeof entry.credential === 'string' ? entry.credential : ''
    const needsCredentials = urls.some(isTurnUrl)

    // TURN servers without credentials reject every allocation, so drop them.
    if (needsCredentials && (!username.trim() || !credential.trim())) continue

    const server: RTCIceServer = {
      urls: urls.length === 1 ? urls[0] : urls,
    }
    if (username.trim()) server.username = username
    if (credential.trim()) server.credential = credential

    servers.push(server)
  }

  return servers
}

export function hasTurnServer(servers: RTCIceServer[]): boolean {
  return servers.some((server) => {
    const urls = typeof server.urls === 'string' ? [server.urls] : server.urls
    return (
      Array.isArray(urls) &&
      urls.some((url) => typeof url === 'string' && isTurnUrl(url))
    )
  })
}

/** Clears the in-memory cache. Intended for tests and manual recovery. */
export function clearIceCache(): void {
  generation += 1
  cache = null
  inFlight = null
}

function isTurnEndpointResponse(value: unknown): value is TurnEndpointResponse {
  return isRecord(value) && Array.isArray(value.iceServers)
}

async function fetchIceServers(endpoint: string): Promise<RTCIceServer[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(endpoint, {
      cache: 'no-store',
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`TURN endpoint returned HTTP ${response.status}`)
    }

    const data: unknown = await response.json()
    if (!isTurnEndpointResponse(data)) {
      throw new Error('TURN endpoint returned an invalid payload')
    }

    return normalizeIceServers(data.iceServers)
  } finally {
    clearTimeout(timer)
  }
}

async function loadIceServers(
  endpoint: string,
  fallback: RTCIceServer[],
  currentGeneration: number,
): Promise<RTCIceServer[]> {
  try {
    const servers = await fetchIceServers(endpoint)

    // An empty payload is not usable; keep the static fallback instead.
    if (servers.length === 0) return fallback

    if (currentGeneration === generation) {
      cache = {
        endpoint,
        expiresAt: Date.now() + CACHE_TTL_MS,
        servers,
      }
    }

    return servers
  } catch (error) {
    console.warn('[sala16] TURN indisponível; seguindo sem relay.', error)
    return fallback
  }
}

/**
 * Resolves the ICE servers to use. Never rejects: when TURN is not configured,
 * unreachable, slow or returns garbage, the static fallback is used.
 */
export async function resolveIceServers(endpointOverride?: string): Promise<RTCIceServer[]> {
  const fallback = normalizeIceServers(TURN_CONFIG)

  const configured = endpointOverride ?? import.meta.env.VITE_TURN_ENDPOINT
  const endpoint = typeof configured === 'string' ? configured.trim() : ''
  if (!endpoint) return fallback

  if (cache && cache.endpoint === endpoint && cache.expiresAt > Date.now()) {
    return cache.servers
  }

  // Reuse the pending request so React StrictMode does not fire two fetches.
  if (inFlight && inFlight.endpoint === endpoint) {
    return inFlight.promise
  }

  const currentGeneration = generation
  const promise = loadIceServers(endpoint, fallback, currentGeneration)
  inFlight = { endpoint, promise }

  try {
    return await promise
  } finally {
    if (inFlight?.promise === promise) inFlight = null
  }
}
