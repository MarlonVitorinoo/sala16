import { useEffect, useRef, useState } from 'react'
import { MAX_SEATS, SCREEN, STAGE_H, STAGE_W } from '../config'
import type { Profile } from '../types'
import { SEATS, seatAtPoint } from '../lib/seats'
import { drawScene, type SceneCharacter } from '../pixel/draw'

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
  onSeatClick,
  onScreenClick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [hoverSeat, setHoverSeat] = useState<number | null>(null)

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
    })
  }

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
    if (!occupied && seat.index < MAX_SEATS) onSeatClick?.(seat.index)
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
            <div className="demo-bars" />
            <span className="demo-logo">SALA 16</span>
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
          const headH = Math.max(10, Math.round(seat.charH * 0.5))
          const headTop = seat.y - headH + 2
          // The host wears a crown in the canvas; leave room for it.
          const tagTop = ((headTop - (character.isHost ? 13 : 7)) / STAGE_H) * 100
          const tagLeft = (seat.x / STAGE_W) * 100
          return (
            <span
              key={character.userId}
              className={`name-tag ${character.isSelf ? 'is-self' : ''} ${character.isHost ? 'is-host' : ''}`}
              style={{ left: `${tagLeft}%`, top: `${tagTop}%` }}
            >
              {character.profile.name}
              {character.isSelf && <span className="tag-you">você</span>}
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
