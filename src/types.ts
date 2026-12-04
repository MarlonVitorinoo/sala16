export type Quality = '720p' | '1080p' | '4k'

export type AvatarConfig = {
  character: number
}

export type Profile = {
  name: string
  avatar: AvatarConfig
  joinedAt: number
}

export type RoomState = {
  seats: Record<string, number>
  sharing: boolean
  quality: Quality
  locked: boolean
  startedAt: number
}

/**
 * Where the audio of a screen share came from. `tab` is isolated by the
 * browser; `system` is the computer playback mix captured natively with a
 * window or the whole screen. `window` and `cable` are legacy values kept so
 * metadata from older clients still parses; new captures never use them as a
 * silent fallback.
 */
export type ShareAudioSource = 'window' | 'tab' | 'cable' | 'system' | 'none'

/**
 * A screen that is currently on air. The stream itself lives outside the
 * room state; the metadata travels with it so late joiners can label the
 * screen correctly.
 */
export type ActiveShare = {
  userId: string
  stream: MediaStream
  quality: Quality
  startedAt: number
  isLocal: boolean
  audioSource?: ShareAudioSource
}

/**
 * A microphone stream that travels separately from the screen share. Every
 * user has their own stream and their own mute state.
 */
export type VoiceStream = {
  userId: string
  stream: MediaStream
  isLocal: boolean
  muted: boolean
}

export type ChatMessage = {
  id: string
  userId: string
  name: string
  color: string
  text: string
  at: number
  system?: boolean
}

export type ReactionPayload = {
  emoji: string
  at: number
}

export type ReactionBurst = {
  id: string
  userId: string
  emoji: string
  at: number
}

export type ToastTone = 'info' | 'warn' | 'error' | 'success'

export type Toast = {
  id: string
  text: string
  tone: ToastTone
}

export type QrCode = never
