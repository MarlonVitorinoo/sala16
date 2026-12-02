const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function makeRoomCode(length = 8): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let code = ''
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET[bytes[i] % ALPHABET.length]
  }
  return code
}

export function makeId(length = 10): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let id = ''
  for (let i = 0; i < length; i += 1) {
    id += ALPHABET[bytes[i] % ALPHABET.length].toLowerCase()
  }
  return id
}

/** Reads `#/sala/<roomId>` and returns the raw room id. */
export function roomIdFromHash(hash: string = window.location.hash): string | null {
  const match = hash.match(/^#\/sala\/(.+)$/)
  if (!match) return null
  try {
    const decoded = decodeURIComponent(match[1])
    return decoded || null
  } catch {
    return null
  }
}

export function inviteUrl(roomId: string): string {
  const base = `${window.location.origin}${window.location.pathname}`
  return `${base}#/sala/${encodeURIComponent(roomId)}`
}

const BASE_PATTERN = '[A-Za-z0-9]{6,12}'
const HOST_PATTERN = '[A-Za-z0-9]{10,30}'

const TILDE_ROOM_ID = new RegExp(`^(${BASE_PATTERN})\\s*~\\s*(${HOST_PATTERN})$`)
const FLEXIBLE_ROOM_ID = new RegExp(`^(${BASE_PATTERN})\\s*[-\\s]\\s*([A-Za-z0-9]{22})$`)
const BASE_ONLY = new RegExp(`^${BASE_PATTERN}$`)
const COMPLETE_ROOM_ID = /^[A-Z0-9]{6,12}~[A-Za-z0-9]{10,30}$/

/**
 * Normaliza um código já extraído do link. A base vira maiúsculas, mas a
 * chave do host preserva o case porque o Trystero usa base62 case-sensitive.
 */
function normalizeRoomId(value: string): string | null {
  const match = value.match(TILDE_ROOM_ID)
  if (match) return `${match[1].toUpperCase()}~${match[2]}`

  // Quem digita pode trocar o ~ por - ou espaço. A chave do host continua
  // tendo os 22 caracteres gerados pelo Trystero.
  const flexible = value.match(FLEXIBLE_ROOM_ID)
  if (flexible) return `${flexible[1].toUpperCase()}~${flexible[2]}`

  if (BASE_ONLY.test(value)) return value.toUpperCase()

  return null
}

/**
 * Accepts a full invite URL, a hash, a raw room id (with the `~host` suffix),
 * or a base room code. The base code alone cannot join an admin room, so
 * callers should explain that the full link is needed.
 */
export function parseRoomInput(input: string): string | null {
  const value = input.trim()
  if (!value) return null

  const hashMatch = value.match(/#\/sala\/(.+)$/)
  if (hashMatch) {
    try {
      return normalizeRoomId(decodeURIComponent(hashMatch[1]).trim())
    } catch {
      return null
    }
  }

  return normalizeRoomId(value)
}

export function isCompleteRoomId(roomId: string): boolean {
  return COMPLETE_ROOM_ID.test(roomId)
}

export function baseRoomId(roomId: string): string {
  return roomId.split('~')[0]
}

export function hostIdFromRoom(roomId: string): string | null {
  const parts = roomId.split('~')
  return parts.length === 2 ? parts[1] : null
}

export function roomPassword(roomId: string): string {
  return `sala16/${baseRoomId(roomId)}`
}
