import { useEffect, useRef } from 'react'
import { drawAvatarPortrait, drawAvatarPreview } from '../pixel/draw'
import type { AvatarConfig } from '../types'

type Props = {
  avatar: AvatarConfig
  className?: string
}

export function AvatarPreview({ avatar, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    const loop = (time: number) => {
      drawAvatarPreview(ctx, avatar, canvas.width, canvas.height, time)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [avatar])

  return (
    <canvas
      ref={canvasRef}
      width={180}
      height={160}
      className={`avatar-preview ${className ?? ''}`}
      aria-label="Prévia do seu personagem sentado no cinema"
      role="img"
    />
  )
}

export function AvatarPortrait({ avatar, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    drawAvatarPortrait(ctx, avatar, canvas.width, canvas.height)
  }, [avatar])

  return (
    <canvas
      ref={canvasRef}
      width={120}
      height={80}
      className={`avatar-portrait ${className ?? ''}`}
      aria-hidden="true"
    />
  )
}
