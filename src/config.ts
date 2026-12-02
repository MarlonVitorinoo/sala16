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

export const HAIR_STYLES = ['Curto', 'Longo', 'Espetado', 'Coque'] as const
export const HAIR_COLORS = [
  { name: 'Preto', hex: '#1b1b22' },
  { name: 'Castanho', hex: '#5a2d1e' },
  { name: 'Loiro', hex: '#d9a441' },
  { name: 'Rosa', hex: '#e86a92' },
  { name: 'Azul', hex: '#5aa9e6' },
  { name: 'Roxo', hex: '#8b5cf6' },
] as const
export const OUTFIT_COLORS = [
  { name: 'Vermelho', hex: '#d94f70' },
  { name: 'Verde', hex: '#3fbf8f' },
  { name: 'Azul', hex: '#4f8fd9' },
  { name: 'Amarelo', hex: '#e9c46a' },
  { name: 'Roxo', hex: '#9b5de5' },
  { name: 'Laranja', hex: '#f28c4e' },
] as const
export const SKIN_TONES = [
  { name: 'Clara', hex: '#f2c9a0' },
  { name: 'Morena', hex: '#d99a6c' },
  { name: 'Parda', hex: '#b9774f' },
  { name: 'Negra', hex: '#7a4a30' },
] as const

export const DEFAULT_AVATAR: AvatarConfig = {
  hair: 0,
  hairColor: 0,
  outfit: 0,
  skin: 0,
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
 * TURN is intentionally not configured by default. A dead or unreachable TURN
 * server makes Trystero wait for relay candidates and can break otherwise
 * healthy peer connections. If you need TURN for strict networks, point this
 * at a working server (for example a Cloudflare Realtime TURN deployment) and
 * test it before shipping. See README for details.
 */
export const TURN_CONFIG: RTCIceServer[] = []
