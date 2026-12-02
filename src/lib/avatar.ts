import {
  DEFAULT_AVATAR,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '../config'
import type { AvatarConfig } from '../types'

export function randomAvatar(): AvatarConfig {
  return {
    hair: Math.floor(Math.random() * HAIR_STYLES.length),
    hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
    outfit: Math.floor(Math.random() * OUTFIT_COLORS.length),
    skin: Math.floor(Math.random() * SKIN_TONES.length),
  }
}

export function defaultAvatar(): AvatarConfig {
  return { ...DEFAULT_AVATAR }
}

export function sanitizeAvatar(value: unknown): AvatarConfig {
  const input = (value ?? {}) as Partial<AvatarConfig>
  const pick = (n: unknown, max: number, fallback: number) => {
    const parsed = typeof n === 'number' && Number.isFinite(n) ? Math.floor(n) : fallback
    return Math.max(0, Math.min(max - 1, parsed))
  }
  return {
    hair: pick(input.hair, HAIR_STYLES.length, DEFAULT_AVATAR.hair),
    hairColor: pick(input.hairColor, HAIR_COLORS.length, DEFAULT_AVATAR.hairColor),
    outfit: pick(input.outfit, OUTFIT_COLORS.length, DEFAULT_AVATAR.outfit),
    skin: pick(input.skin, SKIN_TONES.length, DEFAULT_AVATAR.skin),
  }
}

export function sanitizeName(value: unknown): string {
  const raw = typeof value === 'string' ? value : ''
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 18)
  return clean || 'Convidado'
}

export function avatarOutfitColor(avatar: AvatarConfig): string {
  return OUTFIT_COLORS[avatar.outfit]?.hex ?? OUTFIT_COLORS[0].hex
}

export function avatarHairColor(avatar: AvatarConfig): string {
  return HAIR_COLORS[avatar.hairColor]?.hex ?? HAIR_COLORS[0].hex
}

export function avatarSkinColor(avatar: AvatarConfig): string {
  return SKIN_TONES[avatar.skin]?.hex ?? SKIN_TONES[0].hex
}
