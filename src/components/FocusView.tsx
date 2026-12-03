import { useEffect, useRef, useState } from 'react'
import { AvatarPortrait } from './AvatarPreview'
import { VoiceButton } from './VoiceControls'
import type { AvatarConfig } from '../types'

type FocusShare = {
  userId: string
  name: string
  isLocal: boolean
}

type Props = {
  stream: MediaStream
  avatar: AvatarConfig
  name: string
  isHost: boolean
  shares: FocusShare[]
  selectedId: string
  onSelectShare: (userId: string) => void
  fullscreen: boolean
  muted: boolean
  volume: number
  canStop: boolean
  voiceActive: boolean
  voiceMuted: boolean
  voiceBusy: boolean
  onToggleVoice: () => void
  onClose: () => void
  onToggleFullscreen: () => void
  onToggleMute: () => void
  onVolume: (value: number) => void
  onStopShare: () => void
}

export function FocusView({
  stream,
  avatar,
  name,
  isHost,
  shares,
  selectedId,
  onSelectShare,
  fullscreen,
  muted,
  volume,
  canStop,
  voiceActive,
  voiceMuted,
  voiceBusy,
  onToggleVoice,
  onClose,
  onToggleFullscreen,
  onToggleMute,
  onVolume,
  onStopShare,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hideTimer = useRef<number | null>(null)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [needsSound, setNeedsSound] = useState(false)
  const [videoStats, setVideoStats] = useState<{ width: number; height: number; fps: number } | null>(null)
  const [displayWidth, setDisplayWidth] = useState(0)
  const hasAudio = stream.getAudioTracks().length > 0

  useEffect(() => {
    const update = () => setDisplayWidth(Math.round(window.screen.width * window.devicePixelRatio))
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const upscaled = Boolean(
    videoStats && videoStats.width > 0 && displayWidth > videoStats.width * 1.15,
  )

  useEffect(() => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: (now: number) => void) => number
          cancelVideoFrameCallback?: (handle: number) => void
        })
      | null
    if (!video) return
    let frames = 0
    let started = performance.now()
    let handle = 0
    const tick = () => {
      frames += 1
      const now = performance.now()
      const elapsed = now - started
      if (elapsed >= 1000) {
        setVideoStats({
          width: video.videoWidth,
          height: video.videoHeight,
          fps: Math.round((frames * 1000) / elapsed),
        })
        frames = 0
        started = now
      }
      if (video.requestVideoFrameCallback) handle = video.requestVideoFrameCallback(tick)
    }
    if (video.requestVideoFrameCallback) {
      handle = video.requestVideoFrameCallback(tick)
      return () => video.cancelVideoFrameCallback?.(handle)
    }
    const interval = window.setInterval(() => {
      setVideoStats({ width: video.videoWidth, height: video.videoHeight, fps: 0 })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [stream])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    video.muted = muted
    video.volume = Math.max(0, Math.min(1, volume))
    void video.play().then(() => setNeedsSound(false)).catch(() => setNeedsSound(true))
  }, [stream, muted, volume])

  useEffect(() => {
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [])

  const reveal = () => {
    setControlsVisible(true)
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), 2800)
  }

  useEffect(() => {
    reveal()
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [])

  const activateSound = () => {
    const video = videoRef.current
    if (!video) return
    video.muted = false
    video.volume = Math.max(0.1, volume)
    void video.play().then(() => setNeedsSound(false)).catch(() => undefined)
  }

  return (
    <div
      className={`focus-view ${fullscreen ? 'is-fullscreen' : ''} ${controlsVisible ? 'controls-on' : 'controls-off'}`}
      onMouseMove={reveal}
      onTouchStart={reveal}
    >
      <video ref={videoRef} className="focus-video" autoPlay playsInline muted={muted} />

      <div className="focus-scanlines" aria-hidden="true" />

      <header className="focus-top">
        <button type="button" className="pbtn pbtn--ghost pbtn--small" onClick={onClose}>
          ← Voltar à sala
        </button>
        <span className="focus-badge">MODO FOCO</span>
        <div className="focus-audio">
          {videoStats && videoStats.width > 0 && (
            <span
              className={`focus-quality ${videoStats.width < 1280 ? 'is-low' : ''} ${upscaled ? 'is-upscaled' : ''}`}
              title={
                upscaled
                  ? `Seu monitor tem ${displayWidth}px de largura; o stream chega em ${videoStats.width}px e é ampliado`
                  : 'Resolução e taxa que estão chegando'
              }
            >
              {videoStats.width}×{videoStats.height}
              {videoStats.fps > 0 ? ` · ${videoStats.fps}fps` : ''}
              {upscaled ? ' · ampliado' : ''}
            </span>
          )}
          {canStop && (
            <button type="button" className="pbtn pbtn--danger pbtn--small" onClick={onStopShare}>
              ■ Parar transmissão
            </button>
          )}
          {!hasAudio && <span className="tiny muted">sem áudio</span>}
          <VoiceButton
            active={voiceActive}
            muted={voiceMuted}
            busy={voiceBusy}
            onToggle={onToggleVoice}
          />
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleMute}
            aria-label={muted ? 'Ativar som' : 'Silenciar'}
            title={muted ? 'Ativar som' : 'Silenciar'}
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
            onChange={(event) => onVolume(Number(event.target.value))}
            aria-label="Volume"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? 'Sair da tela cheia' : 'Entrar em tela cheia'}
            title={fullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}
          >
            {fullscreen ? '⤡' : '⛶'}
          </button>
        </div>

        {shares.length > 1 && (
          <div className="focus-shares" role="tablist" aria-label="Salas transmitindo">
            {shares.map((share, index) => {
              const active = share.userId === selectedId
              return (
                <button
                  key={share.userId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`share-tab ${active ? 'is-active' : ''}`}
                  onClick={() => onSelectShare(share.userId)}
                  title={`Ver a tela de ${share.isLocal ? 'você' : share.name}`}
                >
                  <span className="share-tab-num">Sala {index + 1}</span>
                  <span className="share-tab-name">
                    {share.isLocal ? 'você' : share.name}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </header>

      {needsSound && (
        <button type="button" className="activate-sound" onClick={activateSound}>
          ▶ Ativar som
        </button>
      )}

      {!fullscreen && (
        <div className="focus-seat" aria-hidden="true">
          <AvatarPortrait avatar={avatar} isHost={isHost} />
          <span className="focus-name">{name}</span>
        </div>
      )}

      <footer className="focus-bottom">
        {upscaled ? (
          <span>
            Seu monitor tem mais pixels que a transmissão ({videoStats?.width}×{videoStats?.height}).
            Para ficar nítido em tela cheia, peça a quem está transmitindo para usar o modo 4K.
          </span>
        ) : (
          <span>Você está na poltrona. Clique em “Tela cheia” para ocupar o monitor inteiro.</span>
        )}
      </footer>
    </div>
  )
}
