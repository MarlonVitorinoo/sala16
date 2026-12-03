import { useEffect, useRef, useState } from 'react'
import { MAX_SEATS, SCREEN, STAGE_H, STAGE_W } from '../config'
import type { Profile } from '../types'
import { SEATS, seatAtPoint } from '../lib/seats'
import { drawScene, seatFullTop, type SceneCharacter } from '../pixel/draw'
import demoImage from '../assets/cinema-doom.png'

type Props = {
  profiles: Record<string, Profile>
  seats: Record<string, number>
  selfId?: string
  hostId?: string
  sharing?: boolean
  stream?: MediaStream | null
  demo?: boolean
  interactive?: boolean
  muted?: boolean
  volume?: number
  speaking?: ReadonlySet<string>
  onSeatClick?: (seat: number) => void
  onScreenClick?: () => void
}

const screenStyle = {
  left: `${(SCREEN.x / STAGE_W) * 100}%`,
  top: `${(SCREEN.y / STAGE_H) * 100}%`,
  width: `${(SCREEN.w / STAGE_W) * 100}%`,
  height: `${(SCREEN.h / STAGE_H) * 100}%`,
}

function toStagePoint(event: React.MouseEvent<HTMLCanvasElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * STAGE_W,
    y: ((event.clientY - bounds.top) / bounds.height) * STAGE_H,
  }
}

export function CinemaScene({
  profiles,
  seats,
  selfId,
  hostId,
  sharing = false,
  stream = null,
  demo = false,
  interactive = true,
  muted = false,
  volume = 1,
  speaking,
  onSeatClick,
  onScreenClick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [hoverSeat, setHoverSeat] = useState<number | null>(null)
  const [narrow, setNarrow] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(max-width: 640px)')
    const sync = () => setNarrow(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  const characters: SceneCharacter[] = []
  for (const [userId, seatIndex] of Object.entries(seats)) {
    const seat = SEATS[seatIndex]
    const profile = profiles[userId]
    if (!seat || !profile) continue
    characters.push({
      userId,
      seat,
      profile,
      isSelf: userId === selfId,
      isHost: userId === hostId,
      speaking: speaking?.has(userId) ?? false,
    })
  }
  // Keep DOM tags in the same back-to-front order as the canvas so a front
  // row's tag always paints over the row behind it.
  characters.sort((a, b) => a.seat.index - b.seat.index)

  const stateRef = useRef({ characters, hoverSeat, demo, sharing })
  stateRef.current = { characters, hoverSeat, demo, sharing }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = 0
    const loop = (time: number) => {
      if (time - last >= 1000 / 60) {
        last = time
        drawScene(ctx, { ...stateRef.current, time })
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    if (stream) {
      video.muted = muted
      video.volume = Math.max(0, Math.min(1, volume))
      void video.play().catch(() => undefined)
    }
    return () => {
      video.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = muted
    video.volume = Math.max(0, Math.min(1, volume))
  }, [muted, volume])

  const handleMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    const point = toStagePoint(event)
    const seat = seatAtPoint(point.x, point.y)
    setHoverSeat(seat && !characters.some((c) => c.seat.index === seat.index) ? seat.index : null)
  }

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    const point = toStagePoint(event)
    const insideScreen =
      point.x >= SCREEN.x &&
      point.x <= SCREEN.x + SCREEN.w &&
      point.y >= SCREEN.y &&
      point.y <= SCREEN.y + SCREEN.h
    if (insideScreen && onScreenClick) {
      onScreenClick()
      return
    }
    const seat = seatAtPoint(point.x, point.y)
    if (!seat) return
    const occupied = characters.some((c) => c.seat.index === seat.index)
    if (!occupied && seat.index < MAX_SEATS) {
      setHoverSeat(null)
      onSeatClick?.(seat.index)
    }
  }

  const occupiedCount = characters.length
  const ariaLabel =
    `Cinema em pixel art com ${occupiedCount} ${occupiedCount === 1 ? 'personagem' : 'personagens'}. ` +
    (sharing ? 'A tela grande está transmitindo.' : 'A tela grande está aguardando uma transmissão.')

  return (
    <div className={`cinema-stage ${demo ? 'is-demo' : ''}`}>
      <div className="stage-inner">
        <canvas
          ref={canvasRef}
          width={STAGE_W}
          height={STAGE_H}
          className="stage-canvas"
          role="img"
          aria-label={ariaLabel}
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverSeat(null)}
          onClick={handleClick}
        />

        <video
          ref={videoRef}
          className={`screen-video ${sharing && stream ? 'is-visible' : ''}`}
          style={screenStyle}
          autoPlay
          playsInline
          muted={muted}
        />

        {demo && (
          <div className="demo-screen" style={screenStyle} aria-hidden="true">
            <img className="demo-image" src={demoImage} alt="" />
            <span className="demo-sub">PRÉVIA</span>
            <span className="demo-scanlines" />
          </div>
        )}

        {!sharing && !demo && (
          <div className="screen-standby" style={screenStyle}>
            <span className="standby-title">AGUARDANDO TRANSMISSÃO</span>
            <span className="standby-dot" aria-hidden="true">▮</span>
            <span className="standby-sub">Ninguém colocou nada na tela ainda</span>
          </div>
        )}

        {onScreenClick && sharing && (
          <button
            type="button"
            className="screen-hit"
            style={screenStyle}
            onClick={onScreenClick}
            aria-label="Ver a tela em modo foco"
          />
        )}

        <div className="screen-glow" style={screenStyle} aria-hidden="true" />

        {characters.map((character) => {
          const seat = character.seat
          // Keep the tag just above the full sprite box so it never clips a
          // crown or hat tip; the CSS transform puts the tag's bottom edge at
          // this top. The far row gets one extra pixel of clearance so its
          // tags clear the row in front without touching.
          const tagTop = ((seatFullTop(seat) - (seat.row === 0 ? 2 : 1)) / STAGE_H) * 100
          const tagLeft = (seat.x / STAGE_W) * 100
          return (
            <span
              key={character.userId}
              className={`name-tag ${character.isSelf ? 'is-self' : ''} ${character.isHost ? 'is-host' : ''}`}
              // Keep tags narrow enough to fit between the half-seat offset
              // columns, and slightly tighter on phones so twelve names stay
              // readable without touching. The bottom edge still sits above
              // the crown/hat.
              style={{
                left: `${tagLeft}%`,
                top: `${tagTop}%`,
                lineHeight: 1.05,
                fontSize: narrow ? '8px' : 'clamp(8px, 0.8vw, 11px)',
                padding: narrow ? '0 3px' : '1px 4px',
                gap: narrow ? 2 : 3,
                maxWidth: '16%',
              }}
            >
              {character.profile.name}
              {character.isSelf && (
                <span className="tag-you" style={{ fontSize: '0.72em' }}>
                  você
                </span>
              )}
            </span>
          )
        })}

        {interactive && hoverSeat !== null && (
          <span
            className="seat-hint"
            style={{
              left: `${(SEATS[hoverSeat].x / STAGE_W) * 100}%`,
              top: `${((SEATS[hoverSeat].y - 18) / STAGE_H) * 100}%`,
            }}
          >
            sentar aqui
          </span>
        )}

        <div className="stage-vignette" aria-hidden="true" />
        <div className="stage-scanlines" aria-hidden="true" />
      </div>
    </div>
  )
}
