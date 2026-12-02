import {
  createUserIdentity,
  exportUserIdentity,
  getRelaySockets,
  importUserIdentity,
  joinRoom,
  roles,
} from 'trystero'
import type {
  JsonValue,
  Room,
  RoomError,
  RoomErrorCode,
  RolesPluginApi,
  SelfInfo,
  SharedState,
  UserIdentityConfig,
  UserState,
} from 'trystero'
import { APP_ID, MAX_USERS, QUALITY_PRESETS, REACTION_COOLDOWN_MS } from '../config'
import type {
  ActiveShare,
  ChatMessage,
  Profile,
  Quality,
  ReactionBurst,
  ReactionPayload,
  RoomState,
  ToastTone,
} from '../types'
import { chatColor, sanitizeAvatar, sanitizeName } from './avatar'
import {
  firstFreeSeat,
  isSeatFree,
  occupiedSeats,
  SEATS,
} from './seats'
import {
  baseRoomId,
  hostIdFromRoom,
  makeId,
  makeRoomCode,
  roomPassword,
} from './ids'
import { isSeatAck, normalizeSeatRequest, SeatRequester } from './seatRequest'
import type { SeatAck, SeatAckReason, SeatRequest } from './seatRequest'
import { applyBitrate, applyContentHint, captureScreen, stopStream } from './media'
import { hasTurnServer, resolveIceServers } from './ice'

type SalaRoom = Room & RolesPluginApi

export type SessionEvent =
  | { type: 'chat'; message: ChatMessage }
  | { type: 'reaction'; burst: ReactionBurst }
  | { type: 'toast'; text: string; tone?: ToastTone }
  | { type: 'error'; code: RoomErrorCode | 'unknown'; message: string }
  | { type: 'host-left' }
  | { type: 'host-back' }
  | { type: 'peers'; count: number }

export type SessionOptions = {
  mode: 'create' | 'join'
  roomId?: string
  profile: Profile
}

const INITIAL_ROOM_STATE: RoomState = {
  seats: {},
  sharing: false,
  quality: '1080p',
  locked: false,
  startedAt: Date.now(),
}

const SEAT_RECONCILE_MS = 10_000

const HOST_ROOM_KEY = 'sala16/host-room'
const GUEST_IDENTITY_KEY = 'sala16/guest-identity'

function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeSession(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Contexto privado/embutido pode bloquear o sessionStorage.
  }
}

function clearSession(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // idem
  }
}

/**
 * Convidados usam uma identidade por aba. O default 'local' do Trystero é
 * compartilhado por todas as abas do mesmo perfil, então abrir o convite na
 * segunda aba entraria como o mesmo usuário (1/12). A chave fica em
 * sessionStorage: sobrevive a reload na mesma aba e não vaza para outra aba.
 */
async function guestIdentity(): Promise<UserIdentityConfig> {
  const stored = readSession(GUEST_IDENTITY_KEY)
  if (stored) {
    try {
      return await importUserIdentity(stored)
    } catch {
      clearSession(GUEST_IDENTITY_KEY)
    }
  }
  try {
    const identity = await createUserIdentity()
    writeSession(GUEST_IDENTITY_KEY, exportUserIdentity(identity))
    return identity
  } catch {
    // Sem WebCrypto/sessionStorage, cai para efêmero em memória.
    return 'none'
  }
}

function normalizeProfile(profile: Profile): Profile {
  return {
    name: sanitizeName(profile.name),
    avatar: sanitizeAvatar(profile.avatar),
    joinedAt: Number.isFinite(profile.joinedAt) ? profile.joinedAt : Date.now(),
  }
}

function isScreenMetadata(metadata: JsonValue | undefined): boolean {
  return (
    Boolean(metadata) &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata) &&
    metadata !== null &&
    (metadata as { [key: string]: JsonValue }).kind === 'screen'
  )
}

function isQuality(value: JsonValue | undefined): value is Quality {
  return value === '720p' || value === '1080p' || value === '4k'
}

function readShareMeta(
  metadata: JsonValue | undefined,
  fallbackQuality: Quality,
): { quality: Quality; startedAt: number } {
  const raw = (metadata ?? {}) as { [key: string]: JsonValue }
  return {
    quality: isQuality(raw.quality) ? raw.quality : fallbackQuality,
    startedAt:
      typeof raw.startedAt === 'number' && Number.isFinite(raw.startedAt)
        ? raw.startedAt
        : Date.now(),
  }
}

function errorMessage(error: RoomError, turnConfigured: boolean): string {
  switch (error.code) {
    case 'room-full':
      return 'A sala está cheia (12/12). Peça para alguém sair ou crie outra sala.'
    case 'banned':
      return `Você foi removido da sala${error.reason ? `: ${error.reason}` : '.'}`
    case 'decrypt-failed':
      return 'Link inválido ou senha da sala incorreta.'
    case 'relay-failed':
      return 'Não foi possível alcançar os servidores de encontro. Verifique sua internet.'
    case 'peer-connect-failed':
      return turnConfigured
        ? 'Sua rede bloqueou a conexão direta. Tentando pelo relay TURN…'
        : 'Sua rede bloqueou a conexão direta. O relay TURN não está configurado; tente outra rede (ex.: hotspot do celular) ou peça ao host para ativar o TURN.'
    case 'handshake-failed':
      return 'A conexão com alguém falhou. Tente sair e entrar novamente.'
    case 'identity-failed':
      return 'Não foi possível preparar sua identidade neste navegador.'
    default:
      return error.message || 'Erro de conexão inesperado.'
  }
}

export class SalaSession {
  readonly room: SalaRoom
  readonly self: SelfInfo
  readonly profileState: UserState<Profile>
  readonly roomState: SharedState<RoomState>
  readonly hostUserId: string
  readonly isHost: boolean

  localStream: MediaStream | null = null

  private profile: Profile
  private localShareQuality: Quality | null = null
  private localShareStartedAt = 0
  private shares = new Map<string, ActiveShare>()
  private sharesSnapshot: ActiveShare[] = []
  private shareListeners = new Set<() => void>()
  private watchedStreams = new WeakSet<MediaStream>()
  private eventListeners = new Set<(event: SessionEvent) => void>()
  private seatQueue: Promise<void> = Promise.resolve()
  private seatRequester: SeatRequester | null = null
  private seatReconcileTimer: ReturnType<typeof setInterval> | null = null
  private lastReactionAt = 0
  private hostLeftTimer: ReturnType<typeof setTimeout> | null = null
  private readonly turnConfigured: boolean
  private chatAction
  private reactionAction
  private seatAction
  private seatAckAction
  private focusAction
  private readonly unsubs: Array<() => void> = []

  private constructor(
    room: SalaRoom,
    self: SelfInfo,
    profileState: UserState<Profile>,
    roomState: SharedState<RoomState>,
    profile: Profile,
    turnConfigured: boolean,
  ) {
    this.room = room
    this.self = self
    this.profileState = profileState
    this.roomState = roomState
    this.profile = profile
    this.turnConfigured = turnConfigured
    this.isHost = self.isAdmin
    this.hostUserId = self.isAdmin
      ? self.userId
      : hostIdFromRoom(self.roomId) ?? ''

    this.chatAction = room.makeAction<ChatMessage>('chat')
    this.reactionAction = room.makeAction<ReactionPayload>('reaction')
    this.seatAction = room.makeAction<SeatRequest | number>('seat-req')
    this.seatAckAction = room.makeAction<SeatAck>('seat-ack')
    this.focusAction = room.makeAction<{ at: number }>('focus-req')

    if (!this.isHost) {
      this.seatRequester = new SeatRequester({
        send: (request) => this.seatAction.send(request, { target: this.hostUserId }),
        // getPeers() is keyed by peer ID, while the host is a stable user ID.
        isHostConnected: () =>
          Object.values(this.room.getPeers()).some((peer) => peer.userId === this.hostUserId),
        subscribeAck: (handler) =>
          this.seatAckAction.onMessage((ack, { userId }) => {
            if (userId === this.hostUserId && isSeatAck(ack)) handler(ack)
          }),
        onStatus: (text, tone) => this.emit({ type: 'toast', text, tone }),
        makeId: () => makeId(12),
      })
    }

    this.wireEvents()
    if (this.isHost) this.startSeatReconciliation()
  }

  static async create(options: SessionOptions): Promise<SalaSession> {
    const setup = options.mode === 'create'
      ? {
          roomId: makeRoomCode(),
          password: '',
          plugins: [roles({ selfAsAdmin: true })],
        }
      : {
          roomId: options.roomId ?? '',
          password: '',
          plugins: [roles()],
        }
    setup.password = roomPassword(setup.roomId)

    const iceServers = await resolveIceServers()
    const turnConfigured = hasTurnServer(iceServers)

    // Um reload do host entra por 'join' por causa do hash, mas mantém a
    // identidade persistente e o papel de admin. Convidados ganham uma
    // identidade própria por aba.
    const isHostReload =
      options.mode === 'join' && readSession(HOST_ROOM_KEY) === setup.roomId
    const identity =
      options.mode === 'join' && !isHostReload ? await guestIdentity() : undefined

    const relayConfig = { redundancy: 8, warnOnRelayFailure: false }
    const room = joinRoom(
      {
        appId: APP_ID,
        maxUsers: MAX_USERS,
        password: setup.password,
        use: setup.plugins,
        turnConfig: iceServers.length > 0 ? iceServers : undefined,
        relayConfig,
        ...(identity ? { identity } : {}),
      },
      setup.roomId,
    ) as SalaRoom

    await room.ready
    const self = await room.getSelf()

    if (options.mode === 'create') writeSession(HOST_ROOM_KEY, self.roomId)

    // Rede de segurança: se um convidado ainda terminou como admin (ex.:
    // identidade compartilhada pelo navegador), não finge que conectou.
    if (options.mode === 'join' && !isHostReload && self.isAdmin) {
      await room.leave().catch(() => undefined)
      throw new Error(
        'Este navegador já é o host desta sala. Abra o link ou o código em outra aba anônima, outro navegador ou outro dispositivo.',
      )
    }

    const profile = normalizeProfile({ ...options.profile, joinedAt: Date.now() })

    const profileState = room.makeUserState<Profile>('profile', profile, {
      validate: (next) =>
        Boolean(next) &&
        typeof next.name === 'string' &&
        next.name.length > 0 &&
        next.name.length <= 18 &&
        Boolean(next.avatar),
    })

    const roomState = room.makeState<RoomState>('sala', INITIAL_ROOM_STATE, {
      validate: (next) =>
        Boolean(next) &&
        typeof next.seats === 'object' &&
        (next.quality === '720p' ||
          next.quality === '1080p' ||
          next.quality === '4k') &&
        Object.values(next.seats).every(
          (seat) => Number.isInteger(seat) && seat >= 0 && seat < SEATS.length,
        ),
    })

    const session = new SalaSession(room, self, profileState, roomState, profile, turnConfigured)
    await profileState.set(profile)

    if (session.isHost) {
      const current = roomState.get()
      const seats = current?.seats ?? {}
      const missingHostSeat = seats[self.userId] === undefined
      if (!current || missingHostSeat) {
        const seat = firstFreeSeat(seats)
        await roomState.set({
          ...INITIAL_ROOM_STATE,
          ...current,
          seats: seat === null ? seats : { ...seats, [self.userId]: seat },
          startedAt: current?.startedAt ?? Date.now(),
        })
      }
      session.ensureAllSeats()
    }

    return session
  }

  /**
   * Every screen currently on air, including the local one. The array is a
   * stable snapshot so React can subscribe with useSyncExternalStore.
   */
  getShares = (): ActiveShare[] => this.sharesSnapshot

  subscribeShares = (listener: () => void): (() => void) => {
    this.shareListeners.add(listener)
    return () => {
      this.shareListeners.delete(listener)
    }
  }

  private refreshShares() {
    const next = [...this.shares.values()].sort(
      (a, b) => a.startedAt - b.startedAt || a.userId.localeCompare(b.userId),
    )
    const changed =
      next.length !== this.sharesSnapshot.length ||
      next.some((share, index) => share !== this.sharesSnapshot[index])
    if (!changed) return
    this.sharesSnapshot = next
    for (const listener of this.shareListeners) {
      try {
        listener()
      } catch {
        // A broken UI listener must not stop the media pipeline.
      }
    }
  }

  private upsertShare(share: ActiveShare) {
    this.shares.set(share.userId, share)
    this.refreshShares()
  }

  private removeShare(userId: string) {
    if (!this.shares.has(userId)) return
    this.shares.delete(userId)
    this.refreshShares()
  }

  private addRemoteShare(stream: MediaStream, userId: string, metadata: JsonValue | undefined) {
    if (!isScreenMetadata(metadata)) return
    const current = this.shares.get(userId)
    const meta = readShareMeta(metadata, this.roomState.get()?.quality ?? '1080p')
    if (current?.stream === stream) {
      this.upsertShare({ ...current, quality: meta.quality, startedAt: meta.startedAt })
      return
    }

    this.upsertShare({
      userId,
      stream,
      quality: meta.quality,
      startedAt: meta.startedAt,
      isLocal: false,
    })

    if (this.watchedStreams.has(stream)) return
    this.watchedStreams.add(stream)
    const cleanup = () => {
      if (this.shares.get(userId)?.stream === stream) this.removeShare(userId)
    }
    const video = stream.getVideoTracks()[0]
    if (video) {
      video.addEventListener('ended', cleanup)
    } else {
      stream.addEventListener(
        'addtrack',
        () => {
          const nextVideo = stream.getVideoTracks()[0]
          if (nextVideo) nextVideo.addEventListener('ended', cleanup)
        },
        { once: true },
      )
    }
    stream.addEventListener('inactive', cleanup)
  }

  private emit(event: SessionEvent) {
    for (const listener of this.eventListeners) {
      try {
        listener(event)
      } catch {
        // A UI listener must not break the session.
      }
    }
  }

  onEvent(listener: (event: SessionEvent) => void): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  private wireEvents() {
    this.unsubs.push(
      this.room.onUserJoin(
        ({ userId }) => {
          if (this.isHost) this.queueSeatWork(() => this.ensureSeat(userId))
          if (this.localStream) {
            // A stream added before this peer connected is not automatically
            // synced to late joiners. Every sharer re-adds their own stream
            // for the newcomer, so multiple Salas also work after a late join.
            window.setTimeout(() => {
              const stream = this.localStream
              if (!stream) return
              const quality = this.localShareQuality ?? this.quality
              const startedAt = this.localShareStartedAt || Date.now()
              void this.room
                .addStream(stream, { metadata: { kind: 'screen', quality, startedAt } })
                .then(() => applyBitrate(this.room, stream, quality))
                .catch(() => undefined)
            }, 1500)
          }
          if (userId === this.hostUserId && !this.isHost) {
            if (this.hostLeftTimer) {
              clearTimeout(this.hostLeftTimer)
              this.hostLeftTimer = null
            }
            this.emit({ type: 'host-back' })
          }
          this.emit({ type: 'peers', count: Object.keys(this.room.getUsers()).length })
        },
        { replay: true },
      ),
    )

    this.unsubs.push(
      this.room.onUserLeave(({ userId }) => {
        if (this.isHost) this.queueSeatWork(() => this.removeSeat(userId))
        this.removeShare(userId)
        if (userId === this.hostUserId && !this.isHost) {
          this.hostLeftTimer = setTimeout(() => {
            this.emit({ type: 'host-left' })
          }, 8000)
        }
        this.emit({ type: 'peers', count: Object.keys(this.room.getUsers()).length })
      }),
    )

    this.unsubs.push(
      this.room.onPeerStream(
        (stream, { userId, metadata }) => {
          if (!userId) return
          this.addRemoteShare(stream, userId, metadata)
        },
        { replay: true },
      ),
    )

    this.unsubs.push(
      this.room.onError((error) => {
        this.emit({ type: 'error', code: error.code, message: errorMessage(error, this.turnConfigured) })
      }),
    )

    this.unsubs.push(
      this.chatAction.onMessage((message, { userId }) => {
        if (!message || typeof message.text !== 'string') return
        this.emit({
          type: 'chat',
          message: {
            ...message,
            id: message.id || makeId(12),
            userId,
            text: message.text.slice(0, 200),
            at: Number.isFinite(message.at) ? message.at : Date.now(),
          },
        })
      }),
    )

    this.unsubs.push(
      this.reactionAction.onMessage((payload, { userId }) => {
        if (!payload || typeof payload.emoji !== 'string') return
        this.emit({
          type: 'reaction',
          burst: {
            id: makeId(10),
            userId,
            emoji: payload.emoji.slice(0, 8),
            at: Date.now(),
          },
        })
      }),
    )

    this.unsubs.push(
      this.seatAction.onMessage((payload, { userId }) => {
        if (!this.isHost) return
        const request = normalizeSeatRequest(payload)
        if (!request) return
        this.queueSeatWork(async () => {
          const state = this.roomState.get()
          if (!isSeatFree(state.seats, request.seat, userId)) {
            await this.sendSeatAck(userId, request, false, 'taken')
            return
          }
          try {
            await this.roomState.set((prev) => ({
              ...prev,
              seats: { ...prev.seats, [userId]: request.seat },
            }))
            await this.sendSeatAck(userId, request, true)
          } catch {
            await this.sendSeatAck(userId, request, false, 'error')
          }
        })
      }),
    )

    this.unsubs.push(
      this.focusAction.onMessage(() => {
        if (!this.localStream) return
        void this.applyLiveQuality(this.localShareQuality ?? this.quality)
      }),
    )
  }

  private queueSeatWork(work: () => Promise<void>) {
    this.seatQueue = this.seatQueue.then(work).catch(() => undefined)
  }

  private async sendSeatAck(
    userId: string,
    request: SeatRequest,
    ok: boolean,
    reason?: SeatAckReason,
  ) {
    // A legacy client sends only the seat number, so it has nothing to match
    // an ack against; staying silent avoids a pointless round trip.
    if (!request.id) return
    const ack: SeatAck = {
      id: request.id,
      seat: request.seat,
      ok,
      ...(reason ? { reason } : {}),
    }
    await this.seatAckAction.send(ack, { target: userId }).catch(() => undefined)
  }

  private startSeatReconciliation() {
    if (!this.isHost || this.seatReconcileTimer !== null) return
    this.seatReconcileTimer = setInterval(() => {
      this.queueSeatWork(async () => {
        await this.ensureAllSeats()
        const state = this.roomState.get()
        const users = this.room.getUsers()
        const stale = Object.keys(state.seats).filter(
          (userId) => userId !== this.self.userId && users[userId] === undefined,
        )
        if (stale.length === 0) return
        await this.roomState.set((prev) => {
          const seats = { ...prev.seats }
          for (const userId of stale) delete seats[userId]
          return { ...prev, seats }
        })
      })
    }, SEAT_RECONCILE_MS)
  }

  private async ensureSeat(userId: string) {
    const state = this.roomState.get()
    if (state.seats[userId] !== undefined) return
    const seat = firstFreeSeat(state.seats)
    if (seat === null) return
    await this.roomState.set((prev) => ({
      ...prev,
      seats: { ...prev.seats, [userId]: seat },
    }))
  }

  private async ensureAllSeats() {
    const users = this.room.getUsers()
    for (const userId of Object.keys(users)) {
      await this.ensureSeat(userId)
    }
    await this.ensureSeat(this.self.userId)
  }

  private async removeSeat(userId: string) {
    const state = this.roomState.get()
    if (state.seats[userId] === undefined) return
    await this.roomState.set((prev) => {
      const seats = { ...prev.seats }
      delete seats[userId]
      return { ...prev, seats }
    })
  }

  get currentProfile(): Profile {
    return this.profileState.get() ?? this.profile
  }

  get currentRoomState(): RoomState {
    return this.roomState.get() ?? INITIAL_ROOM_STATE
  }

  async updateProfile(profile: Profile) {
    this.profile = normalizeProfile(profile)
    await this.profileState.set(this.profile)
  }

  async sendChat(text: string) {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!clean) return
    const message: ChatMessage = {
      id: makeId(12),
      userId: this.self.userId,
      name: this.currentProfile.name,
      color: chatColor(this.currentProfile.avatar, this.isHost),
      text: clean,
      at: Date.now(),
    }
    this.emit({ type: 'chat', message })
    try {
      await this.chatAction.send(message)
    } catch {
      // Local echo already happened; a disconnected peer is not fatal.
    }
  }

  async sendReaction(emoji: string) {
    const now = Date.now()
    if (now - this.lastReactionAt < REACTION_COOLDOWN_MS) return
    this.lastReactionAt = now
    const payload: ReactionPayload = { emoji, at: now }
    this.emit({
      type: 'reaction',
      burst: { id: makeId(10), userId: this.self.userId, emoji, at: now },
    })
    try {
      await this.reactionAction.send(payload)
    } catch {
      // ignore
    }
  }

  async requestSeat(index: number): Promise<boolean> {
    if (!Number.isInteger(index) || index < 0 || index >= SEATS.length) return false
    if (this.isHost) {
      const state = this.roomState.get()
      if (!isSeatFree(state.seats, index, this.self.userId)) {
        this.emit({ type: 'toast', text: 'Esse assento já está ocupado.', tone: 'warn' })
        return false
      }
      try {
        await this.roomState.set((prev) => ({
          ...prev,
          seats: { ...prev.seats, [this.self.userId]: index },
        }))
        return true
      } catch {
        this.emit({
          type: 'toast',
          text: 'Não foi possível reservar o assento agora.',
          tone: 'warn',
        })
        return false
      }
    }
    return (await this.seatRequester?.request(index)) ?? false
  }

  async setQuality(quality: Quality) {
    if (!this.isHost) return
    await this.roomState.set((prev) => ({ ...prev, quality }))
    if (this.localStream) {
      await this.applyLiveQuality(quality)
      await this.room.addStream(this.localStream, {
        metadata: { kind: 'screen', quality, startedAt: this.localShareStartedAt || Date.now() },
      })
      await applyBitrate(this.room, this.localStream, quality)
    }
  }

  /**
   * Reapplies capture and encoder settings without renegotiating. Focus mode
   * calls this so the selected sharer sends the sharpest version its source
   * allows, no matter whether that sharer is the host or a guest.
   */
  async applyLiveQuality(quality: Quality) {
    const stream = this.localStream
    if (!stream) return
    this.localShareQuality = quality
    const preset = QUALITY_PRESETS[quality]
    const track = stream.getVideoTracks()[0]
    if (track) {
      try {
        await track.applyConstraints({
          width: { ideal: preset.width },
          height: { ideal: preset.height },
          frameRate: { ideal: preset.frameRate, max: preset.frameRate },
        })
      } catch {
        // Some browsers only accept resolution/fps at capture time. The
        // bitrate and content hint below still apply to the live stream.
      }
    }
    applyContentHint(stream, quality)
    await applyBitrate(this.room, stream, quality)
    const current = this.shares.get(this.self.userId)
    if (current) {
      this.upsertShare({ ...current, quality })
    }
  }

  async requestFocusQuality(sharerId?: string) {
    const target = sharerId ?? this.self.userId
    if (target === this.self.userId) {
      if (this.localStream) {
        await this.applyLiveQuality(this.localShareQuality ?? this.quality)
      }
      return
    }
    try {
      await this.focusAction.send({ at: Date.now() }, { target })
    } catch {
      // Focus still works with the current stream if the request is lost.
    }
  }

  async setLocked(locked: boolean) {
    if (!this.isHost) return
    await this.roomState.set((prev) => ({ ...prev, locked }))
  }

  async startShare(quality: Quality): Promise<MediaStream> {
    if (this.localStream) await this.stopShare()
    const stream = await captureScreen(quality)
    const videoTrack = stream.getVideoTracks()[0]
    if (videoTrack) {
      applyContentHint(stream, quality)
      videoTrack.addEventListener('ended', () => {
        void this.stopShare()
      })
    }

    const startedAt = Date.now()
    this.localStream = stream
    this.localShareQuality = quality
    this.localShareStartedAt = startedAt
    this.upsertShare({
      userId: this.self.userId,
      stream,
      quality,
      startedAt,
      isLocal: true,
    })

    try {
      await this.room.addStream(stream, { metadata: { kind: 'screen', quality, startedAt } })
    } catch (error) {
      this.localStream = null
      this.localShareQuality = null
      this.localShareStartedAt = 0
      this.removeShare(this.self.userId)
      stopStream(stream)
      throw error
    }

    await applyBitrate(this.room, stream, quality)
    const retry = () => {
      const current = this.localStream
      if (current) void applyBitrate(this.room, current, this.localShareQuality ?? quality)
    }
    window.setTimeout(retry, 1500)
    window.setTimeout(retry, 5000)

    if (this.isHost) {
      await this.roomState.set((prev) => ({ ...prev, sharing: true, quality }))
    }
    return stream
  }

  async stopShare() {
    const stream = this.localStream
    if (!stream) return
    this.localStream = null
    this.localShareQuality = null
    this.localShareStartedAt = 0
    this.removeShare(this.self.userId)
    this.room.removeStream(stream)
    stopStream(stream)
    if (this.isHost) {
      await this.roomState.set((prev) => ({ ...prev, sharing: false }))
    }
  }

  async kick(userId: string) {
    if (!this.isHost || userId === this.self.userId) return
    await this.room.ban(userId, { reason: 'Removido pelo host' })
    this.queueSeatWork(() => this.removeSeat(userId))
  }

  async leave() {
    if (this.hostLeftTimer) clearTimeout(this.hostLeftTimer)
    this.seatRequester?.dispose()
    this.seatRequester = null
    if (this.seatReconcileTimer) {
      clearInterval(this.seatReconcileTimer)
      this.seatReconcileTimer = null
    }
    await this.stopShare()
    for (const unsub of this.unsubs) {
      try {
        unsub()
      } catch {
        // ignore
      }
    }
    this.unsubs.length = 0
    this.eventListeners.clear()
    await this.room.leave()
  }

  get quality(): Quality {
    const quality = this.currentRoomState.quality
    return quality in QUALITY_PRESETS ? quality : '1080p'
  }

  get seats(): Record<string, number> {
    return this.currentRoomState.seats
  }

  get occupiedSeatCount(): number {
    return occupiedSeats(this.currentRoomState.seats).size
  }

  get baseRoomId(): string {
    return baseRoomId(this.self.roomId)
  }

  /** Development aid: connection state without opening devtools internals. */
  debugState() {
    const sockets = getRelaySockets()
    return {
      userId: this.self.userId,
      roomId: this.self.roomId,
      peers: Object.keys(this.room.getPeers()),
      users: Object.keys(this.room.getUsers()),
      turnConfigured: this.turnConfigured,
      relayCount: Object.keys(sockets).length,
      relays: Object.entries(sockets).map(([url, socket]) => ({
        url,
        state: socket.readyState,
      })),
    }
  }
}
