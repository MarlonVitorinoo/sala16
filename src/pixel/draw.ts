import { PALETTE, STAGE_H, STAGE_W } from '../config'
import type { AvatarConfig, Profile } from '../types'
import { KING, characterAt } from '../lib/characters'
import { SEATS, type Seat } from '../lib/seats'
import { getSprite } from './sprites'

export type SceneCharacter = {
  userId: string
  seat: Seat
  profile: Profile
  isSelf: boolean
  isHost: boolean
}

export type SceneData = {
  characters: SceneCharacter[]
  hoverSeat: number | null
  demo: boolean
  sharing: boolean
  time: number
}

type Ctx = CanvasRenderingContext2D

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

function mix(hexA: string, hexB: string, amount: number): string {
  const a = hexToRgb(hexA)
  const b = hexToRgb(hexB)
  const t = Math.max(0, Math.min(1, amount))
  const to = (n: number) => Math.round(n).toString(16).padStart(2, '0')
  return `#${to(a.r + (b.r - a.r) * t)}${to(a.g + (b.g - a.g) * t)}${to(a.b + (b.b - a.b) * t)}`
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '')
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

function seatBack(ctx: Ctx, seat: Seat, occupied: boolean, hovered: boolean) {
  const { x, y, seatW, seatH } = seat
  const left = x - seatW / 2
  const velvet = occupied ? PALETTE.velvet : mix(PALETTE.velvet, PALETTE.deep, 0.35)
  const top = occupied ? PALETTE.velvetLight : mix(PALETTE.velvetLight, PALETTE.deep, 0.4)
  const arm = occupied ? PALETTE.velvetDark : mix(PALETTE.velvetDark, PALETTE.deep, 0.4)

  // feet / base
  rect(ctx, left + 3, y + seatH - 4, seatW - 6, 4, '#2a0a15')
  // armrests
  rect(ctx, left - 4, y + 8, 6, seatH - 8, arm)
  rect(ctx, left + seatW - 2, y + 8, 6, seatH - 8, arm)
  // seat back body, with cut corners
  rect(ctx, left + 2, y + 1, seatW - 4, seatH - 2, velvet)
  rect(ctx, left, y + 3, seatW, seatH - 5, velvet)
  rect(ctx, left + 2, y, seatW - 4, 4, top)
  // tufting lines
  rect(ctx, left + 4, y + 8, seatW - 8, 1, mix(velvet, PALETTE.ink, 0.35))
  rect(ctx, left + 6, y + seatH - 8, seatW - 12, 1, mix(velvet, PALETTE.ink, 0.35))
  // gold trim
  rect(ctx, left + 2, y, seatW - 4, 1, hovered ? PALETTE.gold : PALETTE.goldDark)
  rect(ctx, left - 4, y + 8, 6, 1, hovered ? PALETTE.gold : PALETTE.goldDark)
  rect(ctx, left + seatW - 2, y + 8, 6, 1, hovered ? PALETTE.gold : PALETTE.goldDark)

  if (hovered) {
    ctx.globalAlpha = 0.55
    rect(ctx, left + 3, y + 5, seatW - 6, 2, PALETTE.gold)
    ctx.globalAlpha = 1
  }
}

/** Height of a seated character for its row, in stage pixels. */
export function seatCharacterHeight(seat: Seat): number {
  return Math.round(seat.charH * (seat.row === 0 ? 0.82 : seat.row === 1 ? 0.9 : 1))
}

function drawCharacter(
  ctx: Ctx,
  seat: Seat,
  profile: Profile,
  time: number,
  animate = true,
  isHost = false,
) {
  const sprite = getSprite(isHost ? KING.body : characterAt(profile.avatar.character).body)
  if (!sprite.complete || sprite.naturalWidth === 0 || sprite.naturalHeight === 0) return

  const h = seatCharacterHeight(seat)
  const w = Math.round(h * (sprite.naturalWidth / sprite.naturalHeight))
  const bob = animate ? Math.round(Math.sin(time / 650 + seat.index * 0.9)) : 0
  const bottom = seat.y + 4 + bob
  const x = Math.round(seat.x - w / 2)
  const y = Math.round(bottom - h)

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(sprite, x, y, w, h)
}

function drawScreen(ctx: Ctx, sharing: boolean) {
  const f = { x: 120, y: 16, w: 240, h: 142 }
  const s = { x: 128, y: 24, w: 224, h: 126 }

  // glow behind the screen
  const glow = ctx.createRadialGradient(240, 90, 20, 240, 90, 190)
  glow.addColorStop(0, 'rgba(143, 216, 232, 0.20)')
  glow.addColorStop(0.55, 'rgba(143, 216, 232, 0.06)')
  glow.addColorStop(1, 'rgba(143, 216, 232, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(20, 0, 440, 220)

  // outer frame
  rect(ctx, f.x - 3, f.y - 3, f.w + 6, f.h + 6, PALETTE.ink)
  rect(ctx, f.x, f.y, f.w, f.h, PALETTE.goldDark)
  rect(ctx, f.x + 2, f.y + 2, f.w - 4, f.h - 4, PALETTE.gold)
  rect(ctx, f.x + 4, f.y + 4, f.w - 8, f.h - 8, PALETTE.ink)
  // screen
  rect(ctx, s.x, s.y, s.w, s.h, PALETTE.screen)
  if (!sharing) {
    ctx.globalAlpha = 0.22
    for (let y = s.y + 3; y < s.y + s.h; y += 4) {
      rect(ctx, s.x, y, s.w, 1, PALETTE.wallLine)
    }
    ctx.globalAlpha = 1
    // little standby logo (film frame)
    const cx = 240
    const cy = 88
    ctx.globalAlpha = 0.65
    rect(ctx, cx - 22, cy - 14, 44, 28, PALETTE.wallLine)
    rect(ctx, cx - 20, cy - 12, 40, 24, PALETTE.screen)
    rect(ctx, cx - 18, cy - 10, 5, 3, PALETTE.gold)
    rect(ctx, cx - 18, cy - 3, 5, 3, PALETTE.gold)
    rect(ctx, cx - 18, cy + 4, 5, 3, PALETTE.gold)
    rect(ctx, cx + 13, cy - 10, 5, 3, PALETTE.gold)
    rect(ctx, cx + 13, cy - 3, 5, 3, PALETTE.gold)
    rect(ctx, cx + 13, cy + 4, 5, 3, PALETTE.gold)
    rect(ctx, cx - 10, cy - 6, 20, 12, PALETTE.velvet)
    ctx.globalAlpha = 1
  }
  // screen edge highlight
  rect(ctx, s.x, s.y, s.w, 1, mix(PALETTE.gold, '#ffffff', 0.35))
  rect(ctx, s.x, s.y + s.h - 1, s.w, 1, PALETTE.goldDark)
}

function drawRoom(ctx: Ctx, time: number) {
  rect(ctx, 0, 0, STAGE_W, STAGE_H, PALETTE.ink)

  // wall
  rect(ctx, 0, 0, STAGE_W, 190, PALETTE.wall)
  rect(ctx, 0, 0, STAGE_W, 8, PALETTE.deep)
  // wall panels
  for (let x = 46; x < 436; x += 56) {
    rect(ctx, x, 12, 1, 164, PALETTE.wallLine)
  }
  rect(ctx, 40, 12, 400, 2, PALETTE.wallLight)
  rect(ctx, 40, 174, 400, 2, PALETTE.wallLight)

  // top valance
  rect(ctx, 0, 0, STAGE_W, 12, PALETTE.velvetDark)
  rect(ctx, 0, 12, STAGE_W, 2, PALETTE.goldDark)
  for (let x = 0; x < STAGE_W; x += 24) {
    rect(ctx, x, 0, 12, 12, PALETTE.velvet)
    rect(ctx, x + 6, 12, 12, 3, PALETTE.velvetDark)
  }

  // curtains left/right
  for (const side of [0, 1]) {
    const baseX = side === 0 ? 0 : 440
    rect(ctx, baseX, 0, 40, 220, PALETTE.velvetDark)
    for (let i = 0; i < 5; i += 1) {
      rect(ctx, baseX + 2 + i * 8, 0, 5, 216, i % 2 === 0 ? PALETTE.velvet : PALETTE.velvetDark)
      rect(ctx, baseX + 4 + i * 8, 0, 1, 216, PALETTE.velvetLight)
    }
    rect(ctx, side === 0 ? 38 : 440, 0, 2, 220, PALETTE.goldDark)
  }

  // floor
  rect(ctx, 0, 186, STAGE_W, 84, PALETTE.floor)
  rect(ctx, 0, 186, STAGE_W, 2, PALETTE.floorLine)
  ctx.globalAlpha = 0.5
  for (let i = 0; i < 7; i += 1) {
    const y = 196 + i * 11
    rect(ctx, 0, y, STAGE_W, 1, PALETTE.floorLine)
  }
  // perspective carpet lines
  for (let i = -4; i <= 4; i += 1) {
    const xBottom = 240 + i * 80
    const xTop = 240 + i * 26
    ctx.strokeStyle = PALETTE.floorLine
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(xTop + 0.5, 186.5)
    ctx.lineTo(xBottom + 0.5, 270.5)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // aisle lights
  for (let i = 0; i < 5; i += 1) {
    const flicker = Math.sin(time / 900 + i) > 0.2 ? 1 : 0.55
    ctx.globalAlpha = flicker
    rect(ctx, 20, 196 + i * 14, 2, 2, PALETTE.gold)
    rect(ctx, 458, 196 + i * 14, 2, 2, PALETTE.gold)
    ctx.globalAlpha = 1
  }
}

export function drawScene(ctx: Ctx, data: SceneData) {
  ctx.imageSmoothingEnabled = false
  drawRoom(ctx, data.time)
  drawScreen(ctx, data.sharing)

  // seat map: row 0 (far) to row 2 (near)
  const bySeat = new Map<number, SceneCharacter>()
  for (const character of data.characters) bySeat.set(character.seat.index, character)

  for (const seat of SEATS) {
    {
      const index = seat.index
      const character = bySeat.get(index)
      const hovered = data.hoverSeat === index
      seatBack(ctx, seat, Boolean(character), hovered)
      if (character) {
        drawCharacter(
          ctx,
          seat,
          character.profile,
          data.time,
          !data.sharing,
          character.isHost,
        )
      } else if (hovered) {
        const x = seat.x
        const y = seat.y - 10
        rect(ctx, x - 1, y, 3, 9, PALETTE.gold)
        rect(ctx, x - 5, y + 3, 11, 3, PALETTE.gold)
      }
    }
  }

  // dust motes in the projector glow
  ctx.globalAlpha = 0.5
  for (let i = 0; i < 18; i += 1) {
    const x = 140 + ((i * 37 + Math.sin(data.time / 2400 + i) * 8) % 200)
    const y = 30 + ((i * 23 + Math.cos(data.time / 3100 + i) * 6) % 110)
    rect(ctx, x, y, 1, 1, i % 3 === 0 ? PALETTE.cream : PALETTE.screenGlow)
  }
  ctx.globalAlpha = 1

  // During a transmission the room goes dark so the screen is the only light
  // source. The video itself is an HTML overlay above this canvas, so it stays
  // bright while the seats and characters fall into shadow.
  if (data.sharing) {
    ctx.fillStyle = 'rgba(4, 3, 10, 0.55)'
    ctx.fillRect(0, 0, STAGE_W, STAGE_H)
  }
}

/** Large character preview used in the setup screen. */
export function drawAvatarPreview(
  ctx: Ctx,
  avatar: AvatarConfig,
  width: number,
  height: number,
  isHost = false,
) {
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, width, height)

  const sprite = getSprite(isHost ? KING.full : characterAt(avatar.character).full)
  if (!sprite.complete || sprite.naturalWidth === 0 || sprite.naturalHeight === 0) return

  const maxW = width - 8
  const maxH = height - 10
  const scale = Math.min(maxW / sprite.naturalWidth, maxH / sprite.naturalHeight)
  const w = Math.round(sprite.naturalWidth * scale)
  const h = Math.round(sprite.naturalHeight * scale)
  const x = Math.round((width - w) / 2)
  const y = Math.round(height - h - 4)

  ctx.drawImage(sprite, x, y, w, h)
}

/** Bottom-of-screen portrait for focus mode: back of the head and shoulders. */
export function drawAvatarPortrait(
  ctx: Ctx,
  avatar: AvatarConfig,
  width: number,
  height: number,
  isHost = false,
) {
  const sprite = getSprite(isHost ? KING.body : characterAt(avatar.character).body)
  const paint = () => {
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, width, height)
    if (!sprite.complete || sprite.naturalWidth === 0 || sprite.naturalHeight === 0) return

    const targetW = Math.round(width * (isHost ? 1.3 : 1.33))
    const targetH = Math.round(targetW * (sprite.naturalHeight / sprite.naturalWidth))
    const x = Math.round((width - targetW) / 2)
    const y = isHost ? 0 : -4

    ctx.drawImage(sprite, x, y, targetW, targetH)
  }

  paint()
  if (!sprite.complete || sprite.naturalWidth === 0) {
    sprite.addEventListener('load', paint, { once: true })
  }
}
