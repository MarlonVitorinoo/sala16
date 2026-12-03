import type { JsonValue } from 'trystero'

export const VOICE_KIND = 'voice'
export const VOICE_DUCK_STORAGE_KEY = 'sala16/voice-duck'

const DEFAULT_DUCK_LEVEL = 0.25

/**
 * Voice streams travel with their own metadata so they are never confused
 * with a screen share. The check is intentionally narrow: only a plain
 * object with `kind: 'voice'` counts.
 */
export function isVoiceMetadata(metadata: JsonValue | undefined): boolean {
  return (
    Boolean(metadata) &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata) &&
    (metadata as { [key: string]: JsonValue }).kind === VOICE_KIND
  )
}

/** Voice presence uses its own id; MediaStream.id is not stable across peers. */
export function readVoiceId(metadata: JsonValue | undefined): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
  const voiceId = (metadata as { [key: string]: JsonValue }).voiceId
  return typeof voiceId === 'string' && voiceId.length > 0 ? voiceId : null
}

/**
 * A leave can arrive before the matching stream finishes negotiating. The
 * tombstone only ignores the stream with that same voice id; a newer join
 * from the same user must still come through.
 */
export function shouldIgnoreVoiceStream(
  pendingVoiceId: string | undefined,
  incomingVoiceId: string,
): boolean {
  return pendingVoiceId !== undefined && pendingVoiceId !== '' && pendingVoiceId === incomingVoiceId
}

/** A delayed leave for an older join must not remove the current stream. */
export function isStaleVoiceLeave(
  currentVoiceId: string | undefined,
  leaveVoiceId: string,
): boolean {
  return leaveVoiceId !== '' && currentVoiceId !== leaveVoiceId
}

export type DuckInput = {
  hasShare: boolean
  movieMuted: boolean
  volume: number
  voiceActive: boolean
  remoteVoiceCount: number
}

/**
 * Ducking belongs to playback, not capture: the local mute is deliberately
 * absent so muting the microphone never raises the incoming voices.
 */
export function shouldDuck(input: DuckInput): boolean {
  return (
    input.hasShare &&
    !input.movieMuted &&
    input.volume > 0 &&
    input.voiceActive &&
    input.remoteVoiceCount > 0
  )
}

function errorName(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const name = (error as { name?: unknown }).name
  return typeof name === 'string' ? name : null
}

export function describeVoiceError(error: unknown): string {
  switch (errorName(error)) {
    case 'NotAllowedError':
      return 'O navegador bloqueou o microfone. Libere a permissão de microfone no cadeado da barra de endereço e tente de novo.'
    case 'SecurityError':
      return 'O microfone exige HTTPS (ou localhost). Abra o site em uma conexão segura e tente de novo.'
    case 'NotFoundError':
      return 'Nenhum microfone foi encontrado. Conecte um microfone e tente de novo.'
    case 'NotReadableError':
      return 'O microfone está em uso por outro app ou não pôde ser lido. Feche o outro app e tente de novo.'
    case 'OverconstrainedError':
      return 'O microfone não aceitou as configurações pedidas. Tente de novo ou use outro microfone.'
    case 'NotSupportedError':
      return 'Este navegador não permite usar o microfone.'
    default:
      return 'Não foi possível entrar na voz. Tente de novo.'
  }
}

export function clampDuckLevel(value: number): number {
  if (Number.isNaN(value)) return DEFAULT_DUCK_LEVEL
  return Math.min(1, Math.max(0, value))
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    // Sandboxed frames and private modes can throw on access.
    return null
  }
}

export function readStoredDuckLevel(): number {
  const store = storage()
  if (!store) return DEFAULT_DUCK_LEVEL
  try {
    const raw = store.getItem(VOICE_DUCK_STORAGE_KEY)
    if (raw === null) return DEFAULT_DUCK_LEVEL
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? clampDuckLevel(parsed) : DEFAULT_DUCK_LEVEL
  } catch {
    return DEFAULT_DUCK_LEVEL
  }
}

export function writeStoredDuckLevel(value: number): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(VOICE_DUCK_STORAGE_KEY, String(clampDuckLevel(value)))
  } catch {
    // A blocked localStorage must not stop the local ducking control.
  }
}
