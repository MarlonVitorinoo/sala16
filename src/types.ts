export type Quality = 'filme' | 'jogo' | 'trabalho' | 'ultra'

export type AvatarConfig = {
  hair: number
  hairColor: number
  outfit: number
  skin: number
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
