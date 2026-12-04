import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import { ChatPanel } from './ChatPanel'
import { CinemaScene } from './CinemaScene'
import { FocusView } from './FocusView'
import { PeoplePanel, type PersonEntry } from './PeoplePanel'
import { SeatPicker } from './SeatPicker'
import { Toasts } from './Toasts'
import { VoiceAudio } from './VoiceAudio'
import { VoiceControls } from './VoiceControls'
import { MAX_USERS, QUALITY_PRESETS, REACTION_EMOJIS } from '../config'
import { uiIcons } from './icons'
import { chatColor } from '../lib/avatar'
import { inviteUrl } from '../lib/ids'
import {
  audioCaptureHint,
  CaptureError,
  captureInfo,
  describeCaptureError,
  detectAudio,
  listAudioInputs,
  nativeScreenCaptureAvailable,
  requestAudioDeviceAccess,
  screenCaptureSupported,
  type AudioInput,
  type CaptureInfo,
  type CaptureMode,
} from '../lib/media'
import type { ShareAudioSource } from '../types'
import { seatByIndex } from '../lib/seats'
import type { SalaSession, SessionEvent } from '../lib/room'
import { resumeAudioContext } from '../lib/audioLevel'
import { useDucking, useVoiceActivity } from '../lib/useVoiceActivity'
import {
  describeVoiceError,
  readStoredDuckLevel,
  shouldDuck,
  writeStoredDuckLevel,
} from '../lib/voice'
import type {
  ChatMessage,
  Profile,
  Quality,
  ReactionBurst,
  RoomState,
  Toast,
  ToastTone,
} from '../types'
import { AudioInputMeter } from './AudioInputMeter'

type Props = {
  session: SalaSession
  onLeave: () => void
}

type ViewMode = 'sala' | 'foco' | 'cheio'

const DEFAULT_ROOM_STATE: RoomState = {
  seats: {},
  sharing: false,
  quality: '1080p',
  locked: false,
  startedAt: 0,
}

function hashDrift(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return ((Math.abs(hash) % 60) - 30) * 0.6
}

function audioSourceLabel(source?: ShareAudioSource): string {
  switch (source) {
    case 'window':
      return 'áudio da janela'
    case 'tab':
      return 'áudio da aba'
    case 'cable':
      return 'áudio do app'
    case 'system':
      return 'áudio do sistema'
    default:
      return 'sem áudio'
  }
}

export function Cinema({ session, onLeave }: Props) {
  const profilesSnapshot = useSyncExternalStore(
    session.profileState.onChange,
    session.profileState.getAll,
  )
  const roomState = useSyncExternalStore(session.roomState.onChange, session.roomState.get) ?? DEFAULT_ROOM_STATE
  const shares = useSyncExternalStore(session.subscribeShares, session.getShares)
  const voiceStreams = useSyncExternalStore(session.subscribeVoice, session.getVoiceStreams)

  const allProfiles = useMemo(() => {
    const next: Record<string, Profile> = { ...profilesSnapshot }
    if (!next[session.self.userId]) next[session.self.userId] = session.currentProfile
    return next
  }, [profilesSnapshot, session])

  const [viewMode, setViewMode] = useState<ViewMode>('sala')
  const [fullscreen, setFullscreen] = useState(false)
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null)
  const [shareQuality, setShareQuality] = useState<Quality>(roomState.quality)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [duckLevel, setDuckLevel] = useState(readStoredDuckLevel)
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      userId: 'system',
      name: 'Sistema',
      color: '#f2c14e',
      text: session.isHost
        ? 'Sala criada. Copie o link ou o código, chame a galera e coloque a tela na tela.'
        : 'Você entrou na sala. Escolha um lugar e bom filme.',
      at: Date.now(),
      system: true,
    },
  ])
  const [reactions, setReactions] = useState<ReactionBurst[]>([])
  const [toasts, setToasts] = useState<Toast[]>([])
  const [chatOpen, setChatOpen] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)
  const [seatOpen, setSeatOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [unread, setUnread] = useState(0)
  const [busyShare, setBusyShare] = useState(false)
  const [audioWarning, setAudioWarning] = useState<string | null>(null)
  const [fatal, setFatal] = useState<{ title: string; message: string } | null>(null)
  const [hostLeft, setHostLeft] = useState(false)
  const [captureMode, setCaptureMode] = useState<CaptureMode>('cable')
  const [audioInputs, setAudioInputs] = useState<AudioInput[]>([])
  const [cableId, setCableId] = useState('')
  const [audioInputsBusy, setAudioInputsBusy] = useState(false)
  const [audioAccessError, setAudioAccessError] = useState<string | null>(null)
  const [monitorLocal, setMonitorLocal] = useState(false)

  const refreshAudioInputs = useCallback(async () => {
    setAudioInputsBusy(true)
    try {
      const inputs = await listAudioInputs()
      setAudioInputs(inputs)
      setCableId((current) => {
        if (current && inputs.some((input) => input.deviceId === current)) return current
        return inputs.find((input) => input.isCable)?.deviceId ?? ''
      })
    } finally {
      setAudioInputsBusy(false)
    }
  }, [])

  const unlockAudioDevices = useCallback(async () => {
    setAudioInputsBusy(true)
    setAudioAccessError(null)
    try {
      await requestAudioDeviceAccess()
      await refreshAudioInputs()
    } catch (error) {
      setAudioAccessError(describeCaptureError(error))
    } finally {
      setAudioInputsBusy(false)
    }
  }, [refreshAudioInputs])

  useEffect(() => {
    if (!shareOpen) return
    void refreshAudioInputs()
    const media = navigator.mediaDevices
    if (!media?.addEventListener) return
    const onChange = () => void refreshAudioInputs()
    media.addEventListener('devicechange', onChange)
    return () => media.removeEventListener('devicechange', onChange)
  }, [shareOpen, refreshAudioInputs])

  /**
   * All active screens, host first, then by start time. The Salas tabs use
   * this order and the stage falls back to the first share whenever the
   * selected one ends or the selected user leaves.
   */
  const sharesOrdered = useMemo(() => {
    return [...shares].sort((a, b) => {
      const aHost = a.userId === session.hostUserId ? 0 : 1
      const bHost = b.userId === session.hostUserId ? 0 : 1
      return aHost - bHost || a.startedAt - b.startedAt || a.userId.localeCompare(b.userId)
    })
  }, [shares, session.hostUserId])

  const selectedShare = useMemo(() => {
    if (sharesOrdered.length === 0) return null
    return sharesOrdered.find((share) => share.userId === selectedShareId) ?? sharesOrdered[0]
  }, [sharesOrdered, selectedShareId])

  const localShare = useMemo(
    () => sharesOrdered.find((share) => share.isLocal) ?? null,
    [sharesOrdered],
  )

  const localVoice = useMemo(
    () => voiceStreams.find((voice) => voice.isLocal) ?? null,
    [voiceStreams],
  )
  const remoteVoiceStreams = useMemo(
    () => voiceStreams.filter((voice) => !voice.isLocal),
    [voiceStreams],
  )
  const voiceActive = Boolean(localVoice)
  const voiceMuted = localVoice?.muted ?? false
  // Join-to-hear: the same button enters voice, so leaving also stops remote
  // playback and clears every speaking tremor.
  const speaking = useVoiceActivity(voiceActive ? voiceStreams : [])
  const ducked = useDucking(
    selectedShare?.stream ?? null,
    shouldDuck({
      hasShare: Boolean(selectedShare),
      movieMuted: muted,
      volume,
      voiceActive,
      remoteVoiceCount: remoteVoiceStreams.length,
    }),
  )

  const screenStream = selectedShare?.stream ?? null
  const selectedIsLocal = Boolean(selectedShare?.isLocal)
  const sharing = Boolean(screenStream)
  const [selectedInfo, setSelectedInfo] = useState<CaptureInfo | null>(null)
  const [localInfo, setLocalInfo] = useState<CaptureInfo | null>(null)

  // The remote track reports its real resolution a moment after negotiation.
  // Poll it so the "recebendo" badge appears and stays current without
  // requiring the user to click something else.
  useEffect(() => {
    if (!screenStream) {
      setSelectedInfo(null)
      return
    }
    const update = () => {
      const next = captureInfo(screenStream)
      setSelectedInfo((prev) =>
        prev &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.frameRate === next.frameRate
          ? prev
          : next,
      )
    }
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [screenStream])

  useEffect(() => {
    if (!localShare) {
      setLocalInfo(null)
      return
    }
    const update = () => {
      const next = captureInfo(localShare.stream)
      setLocalInfo((prev) =>
        prev &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.frameRate === next.frameRate
          ? prev
          : next,
      )
    }
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [localShare])
  const shareNumber = (userId: string) =>
    sharesOrdered.findIndex((share) => share.userId === userId) + 1
  const localShareNumber = localShare ? shareNumber(localShare.userId) : 0

  const requestSelectedQuality = useCallback(() => {
    if (selectedShare) void session.requestFocusQuality(selectedShare.userId)
  }, [selectedShare, session])

  const selectShare = useCallback(
    (userId: string) => {
      setSelectedShareId(userId)
      void session.requestFocusQuality(userId)
    },
    [session],
  )

  const focusRef = useRef<HTMLDivElement>(null)
  const reactionTimers = useRef<Map<string, number>>(new Map())
  const toastTimers = useRef<Map<string, number>>(new Map())
  const voiceBlockedNotified = useRef(false)
  const chatOpenRef = useRef(chatOpen)

  useEffect(() => {
    chatOpenRef.current = chatOpen
  }, [chatOpen])

  useEffect(() => {
    const timer = window.setTimeout(() => writeStoredDuckLevel(duckLevel), 150)
    return () => window.clearTimeout(timer)
  }, [duckLevel])

  useEffect(() => {
    const unlock = () => {
      void resumeAudioContext()
    }
    window.addEventListener('pointerdown', unlock)
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    if (import.meta.env.DEV) {
      ;(window as unknown as { __sala?: SalaSession }).__sala = session
    }
    return () => {
      if (import.meta.env.DEV) {
        delete (window as unknown as { __sala?: SalaSession }).__sala
      }
    }
  }, [session])

  const pushToast = useCallback((text: string, tone: ToastTone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((current) => [...current.slice(-3), { id, text, tone }])
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
      toastTimers.current.delete(id)
    }, tone === 'error' || tone === 'warn' ? 7000 : 4500)
    toastTimers.current.set(id, timer)
  }, [])

  const notifyVoiceBlocked = useCallback(() => {
    if (voiceBlockedNotified.current) return
    voiceBlockedNotified.current = true
    pushToast('Clique em qualquer lugar para ouvir a voz.', 'info')
  }, [pushToast])

  const dismissToast = (id: string) => {
    const timer = toastTimers.current.get(id)
    if (timer) window.clearTimeout(timer)
    toastTimers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }

  useEffect(() => {
    const unsubscribe = session.onEvent((event: SessionEvent) => {
      switch (event.type) {
        case 'chat':
          setMessages((current) => [...current.slice(-199), event.message])
          if (!chatOpenRef.current) setUnread((value) => Math.min(99, value + 1))
          break
        case 'reaction': {
          const burst = event.burst
          setReactions((current) => [...current, burst])
          const timer = window.setTimeout(() => {
            setReactions((current) => current.filter((item) => item.id !== burst.id))
            reactionTimers.current.delete(burst.id)
          }, 3200)
          reactionTimers.current.set(burst.id, timer)
          break
        }
        case 'toast':
          pushToast(event.text, event.tone ?? 'info')
          break
        case 'error':
          if (['room-full', 'banned', 'decrypt-failed', 'relay-failed'].includes(event.code)) {
            setFatal({
              title:
                event.code === 'room-full'
                  ? 'SALA CHEIA'
                  : event.code === 'banned'
                    ? 'VOCÊ FOI REMOVIDO'
                    : event.code === 'decrypt-failed'
                      ? 'LINK INVÁLIDO'
                      : 'SEM CONEXÃO',
              message: event.message,
            })
          } else {
            pushToast(event.message, 'warn')
          }
          break
        case 'host-left':
          setHostLeft(true)
          break
        case 'host-back':
          setHostLeft(false)
          pushToast('O host voltou para a sala.', 'success')
          break
        default:
          break
      }
    })
    return unsubscribe
  }, [session, pushToast])

  useEffect(() => {
    const timers = reactionTimers.current
    const toastsMap = toastTimers.current
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer)
      for (const timer of toastsMap.values()) window.clearTimeout(timer)
      timers.clear()
      toastsMap.clear()
    }
  }, [])

  useEffect(() => {
    const onChange = () => {
      const isFull = Boolean(focusRef.current && document.fullscreenElement === focusRef.current)
      setFullscreen(isFull)
      if (!isFull) setViewMode((mode) => (mode === 'cheio' ? 'foco' : mode))
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // If the last screen goes offline, there is nothing left to focus on.
  useEffect(() => {
    if (shares.length > 0) return
    setViewMode((mode) => (mode === 'sala' ? mode : 'sala'))
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  }, [shares.length])

  const closeFocus = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    setViewMode('sala')
  }, [])

  const enterFullscreen = useCallback(async () => {
    const element = focusRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null
    if (!element) return false
    try {
      if (element.requestFullscreen) await element.requestFullscreen()
      else if (element.webkitRequestFullscreen) await element.webkitRequestFullscreen()
      else throw new Error('unsupported')
      setViewMode('cheio')
      requestSelectedQuality()
      return true
    } catch {
      pushToast('Tela cheia não está disponível neste navegador. O modo foco continua.', 'warn')
      setViewMode('foco')
      requestSelectedQuality()
      return false
    }
  }, [pushToast, requestSelectedQuality])

  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        // ignore
      }
      setViewMode('foco')
      return
    }
    if (!focusRef.current) {
      setViewMode('foco')
      window.setTimeout(() => {
        void enterFullscreen()
      }, 80)
      return
    }
    await enterFullscreen()
  }, [enterFullscreen])

  const openFocus = useCallback(() => {
    if (!screenStream) {
      pushToast('A tela ainda não está sendo transmitida.', 'warn')
      return
    }
    setViewMode('foco')
    requestSelectedQuality()
  }, [screenStream, pushToast, requestSelectedQuality])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (typing) return
      const key = event.key.toLowerCase()
      if (event.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => undefined)
        } else if (viewMode === 'foco' || viewMode === 'cheio') {
          closeFocus()
        } else if (chatOpen) {
          setChatOpen(false)
        } else if (peopleOpen) {
          setPeopleOpen(false)
        }
        return
      }
      if (key === 'f' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        if (viewMode === 'sala') openFocus()
        else closeFocus()
      }
      if (key === 'c' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        setChatOpen((open) => !open)
        setUnread(0)
      }
      if (key === 'm' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        setMuted((value) => !value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chatOpen, peopleOpen, viewMode, openFocus, closeFocus])

  const people: PersonEntry[] = useMemo(() => {
    const list: PersonEntry[] = []
    for (const [userId, profile] of Object.entries(allProfiles)) {
      const isHost = userId === session.hostUserId
      list.push({
        userId,
        name: profile.name,
        color: chatColor(profile.avatar, isHost),
        isHost,
        isSelf: userId === session.self.userId,
        seat: roomState.seats[userId] ?? null,
      })
    }
    return list.sort((a, b) => {
      if (a.seat === null && b.seat === null) return a.name.localeCompare(b.name)
      if (a.seat === null) return 1
      if (b.seat === null) return -1
      return a.seat - b.seat
    })
  }, [allProfiles, roomState.seats, session.hostUserId, session.self.userId])

  const areHost = session.isHost
  const nativeShare = nativeScreenCaptureAvailable()
  const selectedAudioInput = audioInputs.find((input) => input.deviceId === cableId) ?? null
  const needsAudioAccess = audioInputs.some((input) => !input.label)
  const canStartShare =
    screenCaptureSupported() &&
    !busyShare &&
    (nativeShare || captureMode !== 'cable' || Boolean(cableId))
  const startShareLabel = nativeShare
    ? 'Transmitir tela do celular'
    : captureMode === 'cable'
      ? 'Escolher aplicativo'
      : captureMode === 'tab'
        ? 'Escolher aba'
        : captureMode === 'system'
          ? 'Escolher tela inteira'
          : 'Escolher janela'

  const copyText = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      try {
        document.execCommand('copy')
        return true
      } catch {
        return false
      } finally {
        textarea.remove()
      }
    }
  }

  const copyLink = async () => {
    const copied = await copyText(inviteUrl(session.self.roomId))
    pushToast(
      copied
        ? 'Link copiado. Mande para a galera!'
        : 'Não foi possível copiar. Selecione o link na barra de endereço.',
      copied ? 'success' : 'warn',
    )
  }

  const copyCode = async () => {
    const copied = await copyText(session.self.roomId)
    pushToast(
      copied
        ? 'Código copiado. Quem for entrar, use o link ou o código.'
        : 'Não foi possível copiar. Use o botão "copiar link" ou copie da barra de endereço.',
      copied ? 'success' : 'warn',
    )
  }

  const startShare = async () => {
    if (!screenCaptureSupported()) {
      pushToast(
        nativeShare
          ? 'O app do celular não liberou a transmissão de tela. Confira a permissão de captura.'
          : 'Este navegador não permite capturar a tela. Atualize o navegador ou, no celular, use o app Android.',
        'error',
      )
      return
    }
    if (captureMode === 'cable' && !cableId) {
      setShareOpen(true)
      pushToast('Escolha o cabo virtual para isolar o som do app.', 'warn')
      return
    }

    setBusyShare(true)
    setShareOpen(false)
    setAudioWarning(null)
    try {
      const result = await session.startShare(shareQuality, {
        mode: captureMode,
        audioDeviceId: captureMode === 'cable' ? cableId : undefined,
      })
      setSelectedShareId(session.self.userId)
      setMonitorLocal(result.audioSource === 'cable')
      const info = captureInfo(result.stream)
      if (info.frameRate > 0 && info.frameRate < 50) {
        pushToast(
          nativeShare
            ? `A tela do celular está chegando a ${Math.round(info.frameRate)}fps. Aproxime o celular do roteador para melhorar.`
            : `A captura ficou em ${Math.round(info.frameRate)}fps. Para 60fps em jogos, compartilhe a janela do jogo em vez da guia.`,
          'warn',
        )
      }
      if (nativeShare && result.stream.getAudioTracks().length === 0) {
        // The Android POC is video-only; do not warn about audio the native shell
        // does not expose yet.
        setAudioWarning(null)
      } else {
        const hasAudio = await detectAudio(result.stream)
        if (!hasAudio) {
          const hint =
            result.notice ??
            audioCaptureHint(result.stream, captureMode) ??
            'Nenhum som foi capturado. Confira a saída do aplicativo e tente de novo.'
          setAudioWarning(hint)
          pushToast(
            captureMode === 'cable'
              ? 'O cabo está conectado, mas nenhum som chegou agora. Dê play no jogo e veja o aviso no topo.'
              : 'Nenhum áudio foi capturado. Veja o aviso no topo.',
            'warn',
          )
        } else {
          setAudioWarning(result.notice)
        }
      }
    } catch (error) {
      if (error instanceof CaptureError && error.kind === 'cancelled') return
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (error instanceof CaptureError && error.kind === 'device') {
        // Let the user pick/fix the cable without starting from scratch.
        setShareOpen(true)
      }
      pushToast(
        nativeShare && error instanceof Error && error.message
          ? error.message
          : describeCaptureError(error),
        'error',
      )
    } finally {
      setBusyShare(false)
    }
  }

  const stopShare = async () => {
    await session.stopShare()
    setMonitorLocal(false)
    setAudioWarning(null)
  }

  const changeQuality = async (quality: Quality) => {
    await session.setQuality(quality)
    pushToast(`Resolução ${QUALITY_PRESETS[quality].label} ativada.`, 'info')
  }

  const toggleLock = async () => {
    await session.setLocked(!roomState.locked)
    pushToast(roomState.locked ? 'Entrada liberada.' : 'Sala trancada. Só quem já está dentro fica.', 'info')
  }

  const kick = async (userId: string) => {
    const person = people.find((entry) => entry.userId === userId)
    if (!person) return
    if (!window.confirm(`Remover ${person.name} da sala?`)) return
    await session.kick(userId)
    pushToast(`${person.name} foi removido.`, 'info')
  }

  const sendChat = (text: string) => {
    void session.sendChat(text)
  }

  const sendReaction = (emoji: string) => {
    void session.sendReaction(emoji)
  }

  const toggleVoice = useCallback(async () => {
    if (voiceActive) {
      session.setVoiceMuted(!voiceMuted)
      return
    }
    setVoiceBusy(true)
    try {
      await resumeAudioContext()
      await session.joinVoice()
      pushToast('Voz ativada. Fale à vontade.', 'success')
    } catch (error) {
      pushToast(describeVoiceError(error), 'error')
    } finally {
      setVoiceBusy(false)
    }
  }, [pushToast, session, voiceActive, voiceMuted])

  const leaveVoice = useCallback(async () => {
    await session.leaveVoice()
    pushToast('Você saiu da voz.', 'info')
  }, [pushToast, session])

  const selfSeat = roomState.seats[session.self.userId]
  const selfSeatInfo = selfSeat !== undefined ? seatByIndex(selfSeat) : null

  const reactionNodes = reactions.map((burst) => {
    const seatIndex = roomState.seats[burst.userId]
    const seat = seatIndex !== undefined ? seatByIndex(seatIndex) : null
    const left = seat ? (seat.x / 480) * 100 : 50
    const top = seat ? ((seat.y - seat.charH - 44) / 270) * 100 : 70
    const style = {
      left: `${left}%`,
      top: `${top}%`,
      '--drift': `${hashDrift(burst.id)}px`,
    } as CSSProperties
    return (
      <span key={burst.id} className="reaction-float" style={style} aria-hidden="true">
        {burst.emoji}
      </span>
    )
  })

  return (
    <div className="cinema-page">
      <header className="cinema-topbar">
        <div className="cinema-brand">
          <img className="brand-mark small" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          <span className="brand-name small">
            SALA<span>16</span>
          </span>
        </div>

        <button
          type="button"
          className="room-chip"
          onClick={() => void copyLink()}
          title={`Copiar link da sala. Código: ${session.self.roomId}`}
        >
          <span className="room-chip-label">SALA</span>
          <span className="room-chip-code">{session.baseRoomId}</span>
          <span className="room-chip-copy">copiar link</span>
        </button>
        <button
          type="button"
          className="room-chip-code-copy"
          onClick={() => void copyCode()}
          title="Copiar código da sala"
        >
          código
        </button>

        <div className="topbar-meta">
          <span className="people-count" title="Pessoas na sala">
            ● {people.length}/{MAX_USERS}
          </span>
          {roomState.locked && <span className="lock-badge">trancada</span>}
        </div>

        <div className="topbar-actions">
          {localShare ? (
            <>
              <button
                type="button"
                className="pbtn pbtn--ghost pbtn--small"
                onClick={() => selectShare(session.self.userId)}
                aria-pressed={selectedIsLocal}
              >
                <img className="btn-icon" src={uiIcons.play} alt="" />
                Minha tela
              </button>
              <button type="button" className="pbtn pbtn--danger pbtn--small" onClick={() => void stopShare()}>
                ■ Parar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pbtn pbtn--gold pbtn--small"
              onClick={() => {
                setShareQuality(roomState.quality)
                setShareOpen(true)
              }}
              disabled={busyShare}
            >
              <img className="btn-icon" src={uiIcons.play} alt="" />
              {busyShare ? 'Abrindo...' : nativeShare ? 'Transmitir celular' : 'Compartilhar tela'}
            </button>
          )}
          {areHost && (
            <>
              <label className="quality-picker">
                <span className="sr-only">Resolução da transmissão</span>
                <img className="quality-picker-icon" src={uiIcons.fourK} alt="" />
                <select
                  value={roomState.quality}
                  onChange={(event) => void changeQuality(event.target.value as Quality)}
                >
                  {(Object.keys(QUALITY_PRESETS) as Quality[]).map((quality) => (
                    <option key={quality} value={quality}>
                      {QUALITY_PRESETS[quality].label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className={`icon-btn topbar-lock ${roomState.locked ? 'is-locked' : 'is-open'}`}
                onClick={() => void toggleLock()}
                aria-label={roomState.locked ? 'Destrancar sala' : 'Trancar sala'}
                title={roomState.locked ? 'Destrancar entrada' : 'Trancar entrada'}
              >
                <span className="lock-glyph" aria-hidden="true">
                  {roomState.locked ? '🔒' : '🔓'}
                </span>
                <img className="btn-icon lock-icon" src={uiIcons.lock} alt="" />
              </button>
            </>
          )}
          {!areHost && (
            <span className={`watch-badge ${sharing ? 'is-live' : ''}`}>
              {sharing ? '● AO VIVO' : 'aguardando'}
            </span>
          )}

          <button
            type="button"
            className="pbtn pbtn--ghost pbtn--small"
            onClick={() => {
              setPeopleOpen((open) => !open)
              setChatOpen(false)
            }}
            aria-pressed={peopleOpen}
          >
            <img className="btn-icon" src={uiIcons.people} alt="" />
            Pessoas
          </button>
          <button
            type="button"
            className="pbtn pbtn--ghost pbtn--small chat-toggle"
            onClick={() => {
              setChatOpen((open) => !open)
              setPeopleOpen(false)
              setUnread(0)
            }}
            aria-pressed={chatOpen}
          >
            Chat
            {unread > 0 && <span className="unread-badge">{unread}</span>}
          </button>
          <button type="button" className="pbtn pbtn--ghost pbtn--small pbtn--leave" onClick={onLeave}>
            Sair
          </button>
        </div>
      </header>

      {audioWarning && (
        <div className="audio-warning" role="status">
          <span>{audioWarning}</span>
          <button type="button" className="icon-btn" onClick={() => setAudioWarning(null)} aria-label="Fechar aviso">
            ✕
          </button>
        </div>
      )}

      <main className="cinema-main">
        <div className="stage-column">
          {sharesOrdered.length > 1 && (
            <div className="share-tabs" role="tablist" aria-label="Salas transmitindo">
              {sharesOrdered.map((share, index) => {
                const person = allProfiles[share.userId]
                const active = selectedShare?.userId === share.userId
                return (
                  <button
                    key={share.userId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`share-tab ${active ? 'is-active' : ''}`}
                    onClick={() => selectShare(share.userId)}
                    title={`Ver a tela de ${share.isLocal ? 'você' : person?.name ?? 'alguém'}`}
                  >
                    <span className="share-tab-num">Sala {index + 1}</span>
                    <span className="share-tab-name">
                      {share.isLocal ? 'você' : person?.name ?? 'alguém'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          <div className="stage-wrap">
            <CinemaScene
              profiles={allProfiles}
              seats={roomState.seats}
              selfId={session.self.userId}
              hostId={session.hostUserId}
              sharing={sharing}
              stream={screenStream}
              muted={selectedIsLocal || viewMode !== 'sala' || muted}
              volume={volume}
              speaking={speaking}
              onSeatClick={(seat) => void session.requestSeat(seat)}
              onScreenClick={openFocus}
            />
            {localShare && (
              <div className="live-banner" role="status">
                <span className="live-banner-dot" aria-hidden="true" />
                <span className="live-banner-text">
                  SUA SALA {localShareNumber} ESTÁ NO AR
                </span>
                {localShare.audioSource === 'cable' && (
                  <button
                    type="button"
                    className="pbtn pbtn--ghost pbtn--small"
                    onClick={() => setMonitorLocal((value) => !value)}
                    aria-pressed={monitorLocal}
                    title="O cabo tira o som do jogo dos alto-falantes; ouça aqui no seu fone."
                  >
                    {monitorLocal ? '🔊 Ouvindo o jogo' : '🔇 Sem som local'}
                  </button>
                )}
                {!selectedIsLocal && (
                  <button
                    type="button"
                    className="pbtn pbtn--gold pbtn--small"
                    onClick={() => selectShare(session.self.userId)}
                  >
                    Ver minha tela
                  </button>
                )}
                <button
                  type="button"
                  className="pbtn pbtn--danger pbtn--small"
                  onClick={() => void stopShare()}
                >
                  ■ Parar
                </button>
              </div>
            )}
            <div className="reaction-layer">{reactionNodes}</div>
          </div>

          <div className="control-strip">
            <div className="control-group">
              <button
                type="button"
                className="pbtn pbtn--ghost pbtn--small"
                onClick={openFocus}
                disabled={!sharing}
              >
                ⛶ Modo foco
              </button>
              <button
                type="button"
                className="pbtn pbtn--ghost pbtn--small"
                onClick={() => void toggleFullscreen()}
                disabled={!sharing}
              >
                Tela cheia
              </button>
              <button
                type="button"
                className="pbtn pbtn--ghost pbtn--small"
                onClick={() => setSeatOpen(true)}
              >
                <img className="btn-icon" src={uiIcons.people} alt="" />
                {selfSeatInfo ? `Assento ${selfSeatInfo.col + 1}` : 'Escolher assento'}
              </button>
            </div>

            <div className="control-group reactions" aria-label="Reações">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="reaction-btn"
                  onClick={() => sendReaction(emoji)}
                  aria-label={`Reagir com ${emoji}`}
                  title="Reagir"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="control-group audio-controls">
              {localShare && localInfo && localInfo.width > 0 && (
                <span
                  className={`capture-badge ${localInfo.frameRate > 0 && localInfo.frameRate < 50 ? 'is-warn' : ''}`}
                  title="Resolução e taxa de captura da sua tela"
                >
                  sua tela {localInfo.width}×{localInfo.height} · {Math.round(localInfo.frameRate)}fps
                </span>
              )}
              {localShare && (
                <span
                  className={`audio-source-badge ${localShare.audioSource === 'none' ? 'is-warn' : ''}`}
                  title="Origem do áudio que está sendo transmitido"
                >
                  {audioSourceLabel(localShare.audioSource)}
                </span>
              )}
              {selectedShare && !selectedIsLocal && selectedInfo && selectedInfo.width > 0 && (
                <span
                  className={`capture-badge ${selectedInfo.width < 1280 ? 'is-warn' : ''}`}
                  title="Resolução e taxa que estão chegando até você"
                >
                  recebendo {selectedInfo.width}×{selectedInfo.height} · {Math.round(selectedInfo.frameRate)}fps
                </span>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMuted((value) => !value)}
                aria-label={muted ? 'Ativar som' : 'Silenciar'}
                title={muted ? 'Ativar som (M)' : 'Silenciar (M)'}
              >
                {muted ? '🔇' : '🔊'}
              </button>
              <input
                className="volume-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setVolume(value)
                  setMuted(value === 0)
                }}
                aria-label="Volume da transmissão"
              />
              <VoiceControls
                active={voiceActive}
                muted={voiceMuted}
                ducked={ducked}
                duckLevel={duckLevel}
                busy={voiceBusy}
                onToggle={() => void toggleVoice()}
                onLeave={() => void leaveVoice()}
                onDuckLevel={setDuckLevel}
              />
            </div>
          </div>

          <p className="stage-hint tiny muted">
            Clique na tela grande para focar · F alterna o foco · C abre o chat · M silencia o filme · balão entra na voz
          </p>
          <p className="stage-credit tiny">SALA 16 · criado por Marlon Vitorino</p>
        </div>
      </main>

      {localShare && (
        <LocalAudioMonitor
          stream={localShare.stream}
          enabled={monitorLocal && !muted}
          volume={volume}
        />
      )}

      {voiceActive && (
        <VoiceAudio
          streams={remoteVoiceStreams}
          ducked={ducked}
          duckLevel={duckLevel}
          onBlocked={notifyVoiceBlocked}
        />
      )}

      {chatOpen && (
        <ChatPanel
          messages={messages}
          onSend={sendChat}
          onClose={() => setChatOpen(false)}
        />
      )}

      {peopleOpen && (
        <PeoplePanel
          people={people}
          isHost={areHost}
          onKick={(userId) => void kick(userId)}
          onPickSeat={() => {
            setPeopleOpen(false)
            setSeatOpen(true)
          }}
          onClose={() => setPeopleOpen(false)}
        />
      )}

      {seatOpen && (
        <SeatPicker
          seats={roomState.seats}
          selfId={session.self.userId}
          onSelect={(seat) => {
            void session.requestSeat(seat).then((ok) => {
              if (ok) setSeatOpen(false)
            })
          }}
          onClose={() => setSeatOpen(false)}
        />
      )}

      {shareOpen && (
        <div className="modal-backdrop" role="presentation" onClick={() => setShareOpen(false)}>
          <div
            className="modal panel share-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="panel-head">
              <h2 id="share-title">{nativeShare ? 'TELA DO CELULAR' : 'COLOCAR NA TELA'}</h2>
              <button type="button" className="icon-btn" onClick={() => setShareOpen(false)} aria-label="Fechar">
                ✕
              </button>
            </header>

            {nativeShare ? (
              <ol className="share-steps">
                <li>
                  <span className="step-num">1</span>
                  <div>
                    <strong>Transmita a tela do celular.</strong>
                    <p>Toque em “Transmitir tela do celular” e autorize a captura no Android.</p>
                  </div>
                </li>
                <li>
                  <span className="step-num">2</span>
                  <div>
                    <strong>Mantenha o SALA 16 aberto.</strong>
                    <p>Se o Android colocar o app em segundo plano, a transmissão pode ser pausada.</p>
                  </div>
                </li>
              </ol>
            ) : (
              <>
                <p className="share-intro">
                  O navegador sozinho não entrega áudio por aplicativo. Escolha um modo isolado
                  (aba ou cabo virtual) ou assuma a tela inteira com todo o som do PC.
                </p>

                <div className="share-modes" role="radiogroup" aria-label="Modo de captura">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={captureMode === 'cable'}
                    className={`share-mode ${captureMode === 'cable' ? 'is-active' : ''}`}
                    onClick={() => setCaptureMode('cable')}
                  >
                    <span className="share-mode-top">
                      <strong>App + cabo</strong>
                      <span className="share-mode-tag">recomendado</span>
                    </span>
                    <span>Som isolado do jogo ou aplicativo.</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={captureMode === 'tab'}
                    className={`share-mode ${captureMode === 'tab' ? 'is-active' : ''}`}
                    onClick={() => setCaptureMode('tab')}
                  >
                    <span className="share-mode-top">
                      <strong>Aba do navegador</strong>
                      <span className="share-mode-tag share-mode-tag--easy">sem instalar</span>
                    </span>
                    <span>Áudio isolado da aba. Ideal para vídeos e jogos web.</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={captureMode === 'window'}
                    className={`share-mode ${captureMode === 'window' ? 'is-active' : ''}`}
                    onClick={() => setCaptureMode('window')}
                  >
                    <span className="share-mode-top">
                      <strong>Janela sem áudio</strong>
                    </span>
                    <span>Só vídeo, para quem não precisa de som.</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={captureMode === 'system'}
                    className={`share-mode ${captureMode === 'system' ? 'is-active' : ''}`}
                    onClick={() => setCaptureMode('system')}
                  >
                    <span className="share-mode-top">
                      <strong>Tela inteira</strong>
                      <span className="share-mode-tag share-mode-tag--warn">todo o PC</span>
                    </span>
                    <span>Transmite o áudio do sistema inteiro.</span>
                  </button>
                </div>

                {captureMode === 'cable' && (
                  <div className="share-panel">
                    <strong>Áudio só do aplicativo</strong>
                    <p>
                      Mande o jogo para o cabo virtual e escolha esse cabo aqui. Depois clique em{' '}
                      <b>Escolher aplicativo</b> e selecione a janela do jogo no seletor do
                      navegador. O site transmite somente o som que passar pelo cabo.
                    </p>
                    <div className="device-row">
                      <label className="device-field">
                        <span>CABO VIRTUAL</span>
                        <select
                          value={cableId}
                          onChange={(event) => setCableId(event.target.value)}
                          disabled={audioInputsBusy}
                        >
                          <option value="">
                            {audioInputs.length ? 'Escolha o dispositivo' : 'Nenhum cabo encontrado'}
                          </option>
                          {audioInputs.map((input, index) => (
                            <option key={input.deviceId} value={input.deviceId}>
                              {input.label || `Dispositivo ${index + 1}`}
                              {input.isCable ? ' · cabo' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="pbtn pbtn--ghost pbtn--small"
                        onClick={() => void refreshAudioInputs()}
                        disabled={audioInputsBusy}
                      >
                        {audioInputsBusy ? 'Procurando…' : 'Atualizar'}
                      </button>
                    </div>

                    {needsAudioAccess && (
                      <div className="share-note">
                        <span>O navegador esconde os nomes até você liberar a lista.</span>
                        <button
                          type="button"
                          className="pbtn pbtn--ghost pbtn--small"
                          onClick={() => void unlockAudioDevices()}
                          disabled={audioInputsBusy}
                        >
                          Liberar dispositivos
                        </button>
                      </div>
                    )}

                    {audioAccessError && (
                      <p className="form-error" role="alert">
                        {audioAccessError}
                      </p>
                    )}

                    {cableId && <AudioInputMeter deviceId={cableId} />}

                    {selectedAudioInput && !selectedAudioInput.isCable && (
                      <p className="share-note warn">
                        Esse dispositivo não parece um cabo virtual. Se for um microfone, ele
                        também captura o som da sala.
                      </p>
                    )}

                    {!cableId && (
                      <p className="share-note warn">
                        Sem cabo selecionado. Siga o passo a passo abaixo ou escolha outro modo.
                      </p>
                    )}

                    <details className="share-setup">
                      <summary>Como configurar o cabo virtual (uma vez)</summary>
                      <ol>
                        <li>
                          Instale o{' '}
                          <a href="https://vb-audio.com/Cable/" target="_blank" rel="noreferrer">
                            VB-CABLE
                          </a>{' '}
                          e reinicie o navegador se ele não aparecer.
                        </li>
                        <li>
                          No jogo ou app, escolha a saída <b>CABLE Input (VB-Audio Virtual Cable)</b>.
                        </li>
                        <li>
                          Aqui, escolha <b>CABLE Output (VB-Audio Virtual Cable)</b> e clique em{' '}
                          <b>Testar áudio</b>.
                        </li>
                        <li>
                          O site toca o som para você. Não precisa marcar “Ouvir este dispositivo”
                          no Windows.
                        </li>
                      </ol>
                    </details>
                  </div>
                )}

                {captureMode === 'tab' && (
                  <div className="share-panel">
                    <strong>Áudio isolado da aba</strong>
                    <p>
                      No seletor do navegador, escolha a aba e marque{' '}
                      <b>Compartilhar áudio da aba</b>. Funciona para YouTube, Twitch, players e
                      jogos que rodam no navegador.
                    </p>
                  </div>
                )}

                {captureMode === 'window' && (
                  <div className="share-panel">
                    <strong>Janela só com vídeo</strong>
                    <p>
                      O navegador atual ainda não entrega áudio isolado de janela. Para ouvir o
                      jogo, use <b>App + cabo</b> ou compartilhe a aba dele.
                    </p>
                  </div>
                )}

                {captureMode === 'system' && (
                  <div className="share-panel share-panel--warn">
                    <strong>Todo o som do computador</strong>
                    <p>
                      Notificações, chamadas e outros apps também vão para a sala. Use só quando
                      quiser compartilhar o PC inteiro.
                    </p>
                  </div>
                )}
              </>
            )}

            <p className="quality-label">RESOLUÇÃO · TODAS A 60FPS</p>
            <div className="quality-options">
              {(Object.keys(QUALITY_PRESETS) as Quality[]).map((quality) => (
                <button
                  key={quality}
                  type="button"
                  className={`quality-option ${shareQuality === quality ? 'is-active' : ''}`}
                  onClick={() => setShareQuality(quality)}
                  aria-pressed={shareQuality === quality}
                >
                  <strong>{QUALITY_PRESETS[quality].label}</strong>
                  <span>{QUALITY_PRESETS[quality].short}</span>
                  <small>{QUALITY_PRESETS[quality].hint}</small>
                </button>
              ))}
            </div>

            {nativeShare ? (
              <p className="tiny muted">
                A tela do celular entra na sala como uma transmissão normal e aparece nas abas
                Sala 1, Sala 2… O modo foco, a tela cheia e o botão Parar continuam iguais. Nesta
                versão o áudio do celular ainda não é capturado; por enquanto a transmissão é só
                de vídeo.
              </p>
            ) : (
              <div className="share-summary tiny muted">
                <p>
                  <b>App + cabo</b> e <b>Aba</b> isolam o áudio. <b>Tela inteira</b> transmite
                  todo o som do PC. Quem assiste não instala nada.
                </p>
                <p>
                  Quando mais de uma pessoa transmite, aparecem as abas Sala 1, Sala 2… até 12.
                  Conteúdo com DRM (Netflix, Disney+, etc.) pode aparecer preto: o navegador
                  bloqueia a captura.
                </p>
              </div>
            )}

            <div className="modal-actions">
              {captureMode === 'cable' && !cableId && !nativeShare && (
                <span className="share-cta-hint tiny muted">Escolha o cabo para liberar</span>
              )}
              <button type="button" className="pbtn pbtn--ghost" onClick={() => setShareOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="pbtn pbtn--gold"
                onClick={() => void startShare()}
                disabled={!canStartShare}
                title={
                  captureMode === 'cable' && !cableId
                    ? 'Escolha o cabo virtual para isolar o áudio do aplicativo.'
                    : undefined
                }
              >
                <img className="btn-icon" src={uiIcons.play} alt="" />
                {screenCaptureSupported() ? startShareLabel : 'Captura indisponível'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewMode !== 'sala' && screenStream && selectedShare && (
        <div ref={focusRef} className="focus-portal">
          <FocusView
            stream={screenStream}
            shares={sharesOrdered.map((share) => ({
              userId: share.userId,
              name: allProfiles[share.userId]?.name ?? 'Alguém',
              isLocal: share.isLocal,
            }))}
            selectedId={selectedShare.userId}
            onSelectShare={selectShare}
            fullscreen={fullscreen}
            muted={muted || selectedIsLocal}
            volume={volume}
            canStop={selectedIsLocal && localShare !== null}
            voiceActive={voiceActive}
            voiceMuted={voiceMuted}
            voiceBusy={voiceBusy}
            onToggleVoice={() => void toggleVoice()}
            onClose={closeFocus}
            onToggleFullscreen={() => void toggleFullscreen()}
            onToggleMute={() => setMuted((value) => !value)}
            onVolume={(value) => {
              setVolume(value)
              setMuted(value === 0)
            }}
            onStopShare={() => void stopShare()}
          />
        </div>
      )}

      {fatal && (
        <div className="fatal-overlay">
          <div className="modal panel fatal-card" role="alertdialog" aria-modal="true" aria-labelledby="fatal-title">
            <h2 id="fatal-title" className="pixel-title small">{fatal.title}</h2>
            <p>{fatal.message}</p>
            <button type="button" className="pbtn pbtn--gold" onClick={onLeave}>
              Voltar ao início
            </button>
          </div>
        </div>
      )}

      {hostLeft && !areHost && (
        <div className="fatal-overlay">
          <div className="modal panel fatal-card" role="alertdialog" aria-modal="true" aria-labelledby="host-left-title">
            <h2 id="host-left-title" className="pixel-title small">O HOST SAIU</h2>
            <p>A sessão terminou. Você pode abrir o seu próprio cinema e chamar a galera.</p>
            <div className="modal-actions">
              <button type="button" className="pbtn pbtn--ghost" onClick={() => setHostLeft(false)}>
                Continuar aqui
              </button>
              <button type="button" className="pbtn pbtn--gold" onClick={onLeave}>
                Sair
              </button>
            </div>
          </div>
        </div>
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

/**
 * The cable routes the game away from the normal speakers, so the host needs
 * a local monitor to keep hearing it. The visible stage stays muted for local
 * shares to avoid playing the same track twice.
 */
function LocalAudioMonitor({
  stream,
  enabled,
  volume,
}: {
  stream: MediaStream
  enabled: boolean
  volume: number
}) {
  const ref = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.muted = true
    element.srcObject = stream
    void element.play().catch(() => undefined)
    return () => {
      element.pause()
      element.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.muted = !enabled
    element.volume = Math.max(0, Math.min(1, volume))
  }, [enabled, volume])

  return (
    <audio
      ref={ref}
      autoPlay
      playsInline
      aria-hidden="true"
      style={{ display: 'none' }}
    />
  )
}
