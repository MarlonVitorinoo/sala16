import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties } from 'react'
import { ChatPanel } from './ChatPanel'
import { CinemaScene } from './CinemaScene'
import { FocusView } from './FocusView'
import { PeoplePanel, type PersonEntry } from './PeoplePanel'
import { SeatPicker } from './SeatPicker'
import { Toasts } from './Toasts'
import { QUALITY_PRESETS, REACTION_EMOJIS } from '../config'
import { avatarOutfitColor } from '../lib/avatar'
import { inviteUrl } from '../lib/ids'
import { detectAudio, captureInfo, screenCaptureSupported, type CaptureInfo } from '../lib/media'
import { seatByIndex } from '../lib/seats'
import type { SalaSession, SessionEvent } from '../lib/room'
import type {
  ChatMessage,
  Profile,
  Quality,
  ReactionBurst,
  RoomState,
  Toast,
  ToastTone,
} from '../types'

type Props = {
  session: SalaSession
  onLeave: () => void
}

type ViewMode = 'sala' | 'foco' | 'cheio'

const DEFAULT_ROOM_STATE: RoomState = {
  seats: {},
  sharing: false,
  quality: 'filme',
  locked: false,
  startedAt: 0,
}

function hashDrift(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return ((Math.abs(hash) % 60) - 30) * 0.6
}

export function Cinema({ session, onLeave }: Props) {
  const profilesSnapshot = useSyncExternalStore(
    session.profileState.onChange,
    session.profileState.getAll,
  )
  const roomState = useSyncExternalStore(session.roomState.onChange, session.roomState.get) ?? DEFAULT_ROOM_STATE

  const allProfiles = useMemo(() => {
    const next: Record<string, Profile> = { ...profilesSnapshot }
    if (!next[session.self.userId]) next[session.self.userId] = session.currentProfile
    return next
  }, [profilesSnapshot, session])

  const selfProfile = allProfiles[session.self.userId] ?? session.currentProfile

  const [viewMode, setViewMode] = useState<ViewMode>('sala')
  const [fullscreen, setFullscreen] = useState(false)
  const [screenStream, setScreenStream] = useState<MediaStream | null>(
    session.localStream ?? session.remoteStream,
  )
  const [muted, setMuted] = useState(session.isHost)
  const [volume, setVolume] = useState(1)
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      userId: 'system',
      name: 'Sistema',
      color: '#f2c14e',
      text: session.isHost
        ? 'Sala criada. Copie o link, chame a galera e coloque a tela na tela.'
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
  const [audioWarning, setAudioWarning] = useState(false)
  const [capture, setCapture] = useState<CaptureInfo | null>(null)
  const [fatal, setFatal] = useState<{ title: string; message: string } | null>(null)
  const [hostLeft, setHostLeft] = useState(false)

  const focusRef = useRef<HTMLDivElement>(null)
  const reactionTimers = useRef<Map<string, number>>(new Map())
  const toastTimers = useRef<Map<string, number>>(new Map())
  const chatOpenRef = useRef(chatOpen)

  useEffect(() => {
    chatOpenRef.current = chatOpen
  }, [chatOpen])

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
        case 'stream':
          setScreenStream(event.stream ?? session.localStream ?? null)
          if (!event.stream) setViewMode((mode) => (mode === 'sala' ? mode : 'sala'))
          break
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
      void session.requestFocusQuality()
      return true
    } catch {
      pushToast('Tela cheia não está disponível neste navegador. O modo foco continua.', 'warn')
      setViewMode('foco')
      void session.requestFocusQuality()
      return false
    }
  }, [pushToast, session])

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
    void session.requestFocusQuality()
  }, [screenStream, pushToast, session])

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
      list.push({
        userId,
        name: profile.name,
        color: avatarOutfitColor(profile.avatar),
        isHost: userId === session.hostUserId,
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

  const sharing = Boolean(roomState.sharing && screenStream)
  const areHost = session.isHost
  const receivedInfo = !areHost && screenStream ? captureInfo(screenStream) : null

  const copyLink = async () => {
    const url = inviteUrl(session.self.roomId)
    try {
      await navigator.clipboard.writeText(url)
      pushToast('Link copiado. Mande para a galera!', 'success')
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = url
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      try {
        document.execCommand('copy')
        pushToast('Link copiado. Mande para a galera!', 'success')
      } catch {
        pushToast('Não foi possível copiar. Selecione o link na barra de endereço.', 'warn')
      }
      textarea.remove()
    }
  }

  const startShare = async () => {
    if (!screenCaptureSupported()) {
      pushToast('Seu navegador não permite compartilhar a tela. Use Chrome ou Edge no computador.', 'error')
      return
    }
    setBusyShare(true)
    setShareOpen(false)
    try {
      const stream = await session.startShare(roomState.quality)
      setScreenStream(stream)
      setMuted(true)
      const info = captureInfo(stream)
      setCapture(info)
      if (info.frameRate > 0 && info.frameRate < 50) {
        pushToast(
          `A captura ficou em ${Math.round(info.frameRate)}fps. Para 60fps em jogos, compartilhe a janela do jogo em vez da guia.`,
          'warn',
        )
      }
      const hasAudio = await detectAudio(stream)
      if (!hasAudio) {
        setAudioWarning(true)
        pushToast(
          'Nenhum áudio foi capturado. Pare a transmissão e compartilhe de novo marcando “Compartilhar áudio”.',
          'warn',
        )
      } else {
        setAudioWarning(false)
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      pushToast('Não foi possível capturar a tela. Tente novamente com Chrome ou Edge.', 'error')
    } finally {
      setBusyShare(false)
    }
  }

  const stopShare = async () => {
    await session.stopShare()
    setScreenStream(null)
    setAudioWarning(false)
    setCapture(null)
    setViewMode('sala')
  }

  const changeQuality = async (quality: Quality) => {
    await session.setQuality(quality)
    pushToast(`Modo ${QUALITY_PRESETS[quality].label} ativado.`, 'info')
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
          <img className="brand-mark small" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
          <span className="brand-name small">
            SALA<span>16</span>
          </span>
        </div>

        <button type="button" className="room-chip" onClick={() => void copyLink()} title="Copiar link da sala">
          <span className="room-chip-label">SALA</span>
          <span className="room-chip-code">{session.baseRoomId}</span>
          <span className="room-chip-copy">copiar link</span>
        </button>

        <div className="topbar-meta">
          <span className="people-count" title="Pessoas na sala">
            ● {people.length}/8
          </span>
          {roomState.locked && <span className="lock-badge">trancada</span>}
        </div>

        <div className="topbar-actions">
          {areHost ? (
            <>
              {sharing ? (
                <button type="button" className="pbtn pbtn--danger pbtn--small" onClick={() => void stopShare()}>
                  ■ Parar transmissão
                </button>
              ) : (
                <button
                  type="button"
                  className="pbtn pbtn--gold pbtn--small"
                  onClick={() => setShareOpen(true)}
                  disabled={busyShare}
                >
                  {busyShare ? 'Abrindo...' : 'Compartilhar tela'}
                </button>
              )}
              <label className="quality-picker">
                <span className="sr-only">Qualidade da transmissão</span>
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
                className="icon-btn"
                onClick={() => void toggleLock()}
                aria-label={roomState.locked ? 'Destrancar sala' : 'Trancar sala'}
                title={roomState.locked ? 'Destrancar entrada' : 'Trancar entrada'}
              >
                {roomState.locked ? '🔒' : '🔓'}
              </button>
            </>
          ) : (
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
          <button type="button" className="pbtn pbtn--ghost pbtn--small" onClick={onLeave}>
            Sair
          </button>
        </div>
      </header>

      {audioWarning && (
        <div className="audio-warning" role="status">
          <span>Sem áudio capturado. Pare a transmissão e compartilhe de novo marcando “Compartilhar áudio”.</span>
          <button type="button" className="icon-btn" onClick={() => setAudioWarning(false)} aria-label="Fechar aviso">
            ✕
          </button>
        </div>
      )}

      <main className="cinema-main">
        <div className="stage-column">
          <div className="stage-wrap">
            <CinemaScene
              profiles={allProfiles}
              seats={roomState.seats}
              selfId={session.self.userId}
              hostId={session.hostUserId}
              sharing={sharing}
              stream={screenStream}
              muted={areHost || viewMode !== 'sala' || muted}
              volume={volume}
              onSeatClick={(seat) => void session.requestSeat(seat)}
              onScreenClick={openFocus}
            />
            {areHost && sharing && (
              <div className="live-banner" role="status">
                <span className="live-banner-dot" aria-hidden="true" />
                <span className="live-banner-text">VOCÊ ESTÁ TRANSMITINDO</span>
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
              {areHost && sharing && capture && (
                <span
                  className={`capture-badge ${capture.frameRate > 0 && capture.frameRate < 50 ? 'is-warn' : ''}`}
                  title="Resolução e taxa de captura da sua tela"
                >
                  {capture.width}×{capture.height} · {Math.round(capture.frameRate)}fps
                </span>
              )}
              {!areHost && sharing && receivedInfo && receivedInfo.width > 0 && (
                <span
                  className={`capture-badge ${receivedInfo.width < 1280 ? 'is-warn' : ''}`}
                  title="Resolução e taxa que estão chegando até você"
                >
                  recebendo {receivedInfo.width}×{receivedInfo.height} · {Math.round(receivedInfo.frameRate)}fps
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
            </div>
          </div>

          <p className="stage-hint tiny muted">
            Clique na tela grande para focar · F alterna o foco · C abre o chat · M silencia
          </p>
          <p className="stage-credit tiny">SALA 16 · criado por Marlon Vitorino</p>
        </div>
      </main>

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
          onSelect={(seat) => void session.requestSeat(seat)}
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
              <h2 id="share-title">COLOCAR NA TELA</h2>
              <button type="button" className="icon-btn" onClick={() => setShareOpen(false)} aria-label="Fechar">
                ✕
              </button>
            </header>

            <ol className="share-steps">
              <li>
                <span className="step-num">1</span>
                <div>
                  <strong>Use Chrome ou Edge no computador.</strong>
                  <p>É o caminho mais confiável para capturar tela + áudio.</p>
                </div>
              </li>
              <li>
                <span className="step-num">2</span>
                <div>
                  <strong>Escolha “Guia” (filmes) ou “Janela” (jogos).</strong>
                  <p>
                    Assim a barra “está compartilhando sua tela” do Chrome fica fora da
                    transmissão. Só use “Tela inteira” se precisar — nesse caso clique em “Ocultar”.
                  </p>
                </div>
              </li>
              <li>
                <span className="step-num">3</span>
                <div>
                  <strong>Marque “Compartilhar áudio”.</strong>
                  <p>Para uma guia, use “Compartilhar áudio da guia”. O app avisa se nenhum som for capturado.</p>
                </div>
              </li>
            </ol>

            <div className="quality-options">
              {(Object.keys(QUALITY_PRESETS) as Quality[]).map((quality) => (
                <button
                  key={quality}
                  type="button"
                  className={`quality-option ${roomState.quality === quality ? 'is-active' : ''}`}
                  onClick={() => void changeQuality(quality)}
                  aria-pressed={roomState.quality === quality}
                >
                  <strong>{QUALITY_PRESETS[quality].label}</strong>
                  <span>{QUALITY_PRESETS[quality].short}</span>
                  <small>{QUALITY_PRESETS[quality].hint}</small>
                </button>
              ))}
            </div>

            <p className="tiny muted">
              Todos os modos transmitem a 60fps e seguram a resolução cheia. O cinema escurece
              durante a transmissão e, no modo foco, o app pede ao host a qualidade máxima. Em
              tela cheia a imagem só ocupa o monitor: se o monitor do espectador tiver mais pixels
              que o stream, o app mostra “ampliado” e só o modo 4K resolve. O 4K só sai em 4K se a
              tela compartilhada for 4K — em malha P2P, use com 1 ou 2 pessoas. Conteúdo com DRM
              (Netflix, Disney+, etc.) pode aparecer preto: o navegador bloqueia a captura.
            </p>

            <div className="modal-actions">
              <button type="button" className="pbtn pbtn--ghost" onClick={() => setShareOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="pbtn pbtn--gold"
                onClick={() => void startShare()}
                disabled={!screenCaptureSupported() || busyShare}
              >
                {screenCaptureSupported() ? 'Escolher tela' : 'Navegador incompatível'}
              </button>
            </div>
          </div>
        </div>
      )}

      {viewMode !== 'sala' && screenStream && (
        <div ref={focusRef} className="focus-portal">
          <FocusView
            stream={screenStream}
            avatar={selfProfile.avatar}
            name={selfProfile.name}
            fullscreen={fullscreen}
            muted={muted}
            volume={volume}
            isHost={areHost}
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
