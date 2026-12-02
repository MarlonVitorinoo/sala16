import type { AvatarConfig, Quality } from './types'

export const APP_ID = 'japaflow.github.io/sala16'
export const APP_NAME = 'SALA 16'
export const MAX_USERS = 12
export const MAX_SEATS = 12

export const STAGE_W = 480
export const STAGE_H = 270

/** The 16:9 screen area inside the pixel-art frame. */
export const SCREEN = { x: 128, y: 24, w: 224, h: 126 }
export const SCREEN_FRAME = { x: 120, y: 16, w: 240, h: 142 }

export const PALETTE = {
  ink: '#0b0714',
  deep: '#140d24',
  wall: '#241636',
  wallLight: '#2f1d47',
  wallLine: '#3b2857',
  velvet: '#7a1f3d',
  velvetLight: '#a62c4f',
  velvetDark: '#4f1328',
  gold: '#f2c14e',
  goldDark: '#a87924',
  cream: '#f6e7c1',
  creamDim: '#c9b795',
  red: '#d94f70',
  teal: '#6ee7d8',
  screen: '#07060d',
  screenGlow: '#8fd8e8',
  floor: '#170d22',
  floorLine: '#261334',
} as const

export const DEFAULT_AVATAR: AvatarConfig = {
  character: 0,
}

type QualityPreset = {
  label: string
  short: string
  hint: string
  width: number
  height: number
  frameRate: number
  maxBitrate: number
  contentHint: 'motion' | 'detail' | 'text'
  degradationPreference: 'balanced' | 'maintain-framerate' | 'maintain-resolution'
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  '720p': {
    label: '720p',
    short: 'HD · 60fps',
    hint: 'Mais leve, para internet fraca ou telas pequenas.',
    width: 1280,
    height: 720,
    frameRate: 60,
    maxBitrate: 6_000_000,
    contentHint: 'detail',
    degradationPreference: 'maintain-resolution',
  },
  '1080p': {
    label: '1080p',
    short: 'Full HD · 60fps',
    hint: 'O padrão: nítido e fluido para filmes, jogos e trabalho.',
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrate: 20_000_000,
    contentHint: 'detail',
    degradationPreference: 'maintain-resolution',
  },
  '4k': {
    label: '4K',
    short: 'Ultra HD · 60fps',
    hint: '4K de verdade. Precisa de monitor 4K e upload muito forte.',
    width: 3840,
    height: 2160,
    frameRate: 60,
    maxBitrate: 50_000_000,
    contentHint: 'detail',
    degradationPreference: 'maintain-resolution',
  },
}

export const REACTION_EMOJIS = ['🍿', '😂', '😱', '❤️', '👏', '🔥'] as const
export const REACTION_COOLDOWN_MS = 300

/**
 * TURN is optional and not configured by default. A dead or unreachable TURN
 * server makes Trystero wait for relay candidates and can break otherwise
 * healthy peer connections, so only enable it with a tested deployment.
 *
 * Optional static TURN fallback, for providers that issue long-lived
 * credentials (e.g. a Metered TURN account). Prefer VITE_TURN_ENDPOINT for
 * short-lived Cloudflare credentials. Format: JSON array of RTCIceServer.
 */
export const TURN_CONFIG: RTCIceServer[] = (() => {
  const raw = import.meta.env.VITE_TURN_ICE_SERVERS
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as RTCIceServer[]) : []
  } catch {
    return []
  }
})()
