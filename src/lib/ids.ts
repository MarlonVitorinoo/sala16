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

/**
 * Accepts a full invite URL, a raw room id (with the `~host` suffix), or a
 * base room code. The base code alone cannot join an admin room, so callers
 * should explain that the full link is needed.
 */
export function parseRoomInput(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const hashMatch = value.match(/#\/sala\/(.+)$/)
  if (hashMatch) {
    try {
      return decodeURIComponent(hashMatch[1])
    } catch {
      return null
    }
  }
  if (value.startsWith('#/sala/')) {
    try {
      return decodeURIComponent(value.slice('#/sala/'.length))
    } catch {
      return null
    }
  }
  return value
}

export function isCompleteRoomId(roomId: string): boolean {
  return /^[A-Z0-9]{6,12}~[A-Za-z0-9]{10,30}$/.test(roomId)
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
