import { useEffect, useRef } from 'react'
import { drawAvatarPortrait, drawAvatarPreview } from '../pixel/draw'
import type { AvatarConfig } from '../types'

type Props = {
  avatar: AvatarConfig
  isHost?: boolean
  className?: string
}

export function AvatarPreview({ avatar, isHost = false, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    const loop = () => {
      drawAvatarPreview(ctx, avatar, canvas.width, canvas.height, isHost)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [avatar, isHost])

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={160}
      className={`avatar-preview ${className ?? ''}`}
      aria-label={
        isHost ? 'Prévia do rei da sala' : 'Prévia do seu personagem sentado no cinema'
      }
      role="img"
    />
  )
}

export function AvatarPortrait({ avatar, isHost = false, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawAvatarPortrait(ctx, avatar, canvas.width, canvas.height, isHost)
  }, [avatar, isHost])

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={110}
      className={`avatar-portrait ${className ?? ''}`}
      aria-hidden="true"
    />
  )
}
