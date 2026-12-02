import { sanitizeAvatar, sanitizeName } from './avatar'
import type { AvatarConfig } from '../types'

const KEY = 'sala16:profile:v1'

export type StoredProfile = {
  name: string
  avatar: AvatarConfig
}

export function loadProfile(): StoredProfile | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredProfile>
    return {
      name: sanitizeName(parsed.name),
      avatar: sanitizeAvatar(parsed.avatar),
    }
  } catch {
    return null
  }
}

export function saveProfile(profile: StoredProfile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile))
  } catch {
    // Private mode may block storage; the app still works without it.
  }
}
