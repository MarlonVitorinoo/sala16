import { DEFAULT_AVATAR, PALETTE } from '../config'
import { CHARACTER_COUNT, characterAt } from './characters'
import type { AvatarConfig } from '../types'

export function randomAvatar(): AvatarConfig {
  return {
    character: Math.floor(Math.random() * CHARACTER_COUNT),
  }
}

export function defaultAvatar(): AvatarConfig {
  return { ...DEFAULT_AVATAR }
}

export function sanitizeAvatar(value: unknown): AvatarConfig {
  const input = (value ?? {}) as { character?: unknown }
  const raw = input.character
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ...DEFAULT_AVATAR }
  }
  const parsed = Math.floor(raw)
  if (parsed < 0 || parsed >= CHARACTER_COUNT) {
    return { ...DEFAULT_AVATAR }
  }
  return { character: parsed }
}

export function sanitizeName(value: unknown): string {
  const raw = typeof value === 'string' ? value : ''
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 18)
  return clean || 'Convidado'
}

export function avatarColor(avatar: AvatarConfig): string {
  return characterAt(avatar.character).color
}

export function chatColor(avatar: AvatarConfig, isHost: boolean): string {
  return isHost ? PALETTE.gold : avatarColor(avatar)
}
