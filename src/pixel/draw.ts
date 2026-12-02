import { HAIR_COLORS, OUTFIT_COLORS, PALETTE, SKIN_TONES, STAGE_H, STAGE_W } from '../config'
import type { AvatarConfig, Profile } from '../types'
import { SEATS, type Seat } from '../lib/seats'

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

function hairColor(avatar: AvatarConfig): string {
  return HAIR_COLORS[avatar.hairColor]?.hex ?? HAIR_COLORS[0].hex
}

function outfitColor(avatar: AvatarConfig): string {
  return OUTFIT_COLORS[avatar.outfit]?.hex ?? OUTFIT_COLORS[0].hex
}

function skinColor(avatar: AvatarConfig): string {
  return SKIN_TONES[avatar.skin]?.hex ?? SKIN_TONES[0].hex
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

function popcorn(ctx: Ctx, x: number, y: number) {
  // bucket
  rect(ctx, x, y, 7, 9, PALETTE.cream)
  rect(ctx, x + 1, y + 1, 5, 7, '#d94f70')
  rect(ctx, x + 2, y + 2, 1, 5, PALETTE.cream)
  rect(ctx, x + 4, y + 2, 1, 5, PALETTE.cream)
  rect(ctx, x, y - 2, 7, 3, PALETTE.gold)
  // popcorn
  rect(ctx, x, y - 4, 2, 2, PALETTE.gold)
  rect(ctx, x + 3, y - 5, 2, 2, PALETTE.cream)
  rect(ctx, x + 5, y - 3, 2, 2, PALETTE.gold)
}

function drawCrown(ctx: Ctx, x: number, headTop: number, headW: number) {
  const w = headW + 6
  const left = x - w / 2
  const bandY = headTop - 4

  // band resting on the hair
  rect(ctx, left, bandY, w, 3, PALETTE.gold)
  rect(ctx, left + 1, bandY + 2, w - 2, 1, PALETTE.goldDark)
  rect(ctx, left, bandY + 3, w, 1, PALETTE.goldDark)
  // three main points
  rect(ctx, left, bandY - 3, 3, 3, PALETTE.gold)
  rect(ctx, x - 2, bandY - 5, 4, 5, PALETTE.gold)
  rect(ctx, left + w - 3, bandY - 3, 3, 3, PALETTE.gold)
  // two smaller points between them
  rect(ctx, x - Math.round(w / 4) - 1, bandY - 2, 2, 2, PALETTE.gold)
  rect(ctx, x + Math.round(w / 4) - 1, bandY - 2, 2, 2, PALETTE.gold)
  // jewels
  rect(ctx, x - 1, bandY, 2, 2, PALETTE.red)
  rect(ctx, left + 2, bandY, 1, 1, PALETTE.cream)
  rect(ctx, left + w - 3, bandY, 1, 1, PALETTE.cream)
}

function drawScepter(
  ctx: Ctx,
  x: number,
  bodyTop: number,
  bodyW: number,
  bodyH: number,
  skin: string,
  outfit: string,
) {
  const staffX = x - bodyW / 2 - 6
  const staffTop = bodyTop - 5
  const staffH = bodyH + 9
  const bodyLeft = x - bodyW / 2

  // rod
  rect(ctx, staffX, staffTop, 2, staffH, PALETTE.goldDark)
  rect(ctx, staffX, staffTop, 1, staffH, PALETTE.gold)
  // royal orb on top
  rect(ctx, staffX - 2, staffTop - 5, 6, 4, PALETTE.gold)
  rect(ctx, staffX - 1, staffTop - 6, 4, 1, PALETTE.gold)
  rect(ctx, staffX - 1, staffTop - 4, 2, 1, PALETTE.cream)
  rect(ctx, staffX - 1, staffTop - 1, 4, 1, PALETTE.goldDark)
  // hand gripping the staff and the sleeve reaching from the body
  rect(ctx, staffX - 1, staffTop + 6, 4, 3, skin)
  rect(ctx, staffX + 3, staffTop + 6, Math.max(2, bodyLeft - staffX - 2), 3, outfit)
}

function drawCharacter(
  ctx: Ctx,
  seat: Seat,
  profile: Profile,
  time: number,
  isSelf: boolean,
  animate = true,
  isHost = false,
) {
  const avatar = profile.avatar
  const hair = hairColor(avatar)
  const hairLight = mix(hair, '#ffffff', 0.22)
  const hairDark = mix(hair, PALETTE.ink, 0.4)
  const outfit = outfitColor(avatar)
  const outfitLight = mix(outfit, '#ffffff', 0.18)
  const skin = skinColor(avatar)

  const bob = animate ? Math.round(Math.sin(time / 650 + seat.index * 0.9)) : 0
  const x = seat.x
  const y = seat.y + bob
  const headW = Math.max(8, Math.round(seat.charW * 0.58))
  const headH = Math.max(10, Math.round(seat.charH * 0.5))
  const headTop = y - headH + 2
  const bodyTop = y - Math.round(seat.charH * 0.18)
  const bodyW = Math.round(seat.charW * 0.84)
  const bodyH = Math.round(seat.charH * 0.34)

  // shoulders / outfit visible above the seat back
  rect(ctx, x - bodyW / 2, bodyTop, bodyW, bodyH, outfit)
  rect(ctx, x - bodyW / 2, bodyTop, bodyW, 2, outfitLight)
  // neck
  rect(ctx, x - 2, headTop + headH - 2, 4, 4, skin)

  // ears
  rect(ctx, x - headW / 2 - 1, headTop + 4, 2, 3, skin)
  rect(ctx, x + headW / 2 - 1, headTop + 4, 2, 3, skin)

  // hair base / head
  rect(ctx, x - headW / 2, headTop, headW, headH, hair)

  switch (avatar.hair) {
    case 1: {
      // long bob
      rect(ctx, x - headW / 2 - 2, headTop + 2, 3, headH + bodyH - 2, hair)
      rect(ctx, x + headW / 2 - 1, headTop + 2, 3, headH + bodyH - 2, hair)
      rect(ctx, x - headW / 2, headTop + headH - 2, headW, 2, hairDark)
      break
    }
    case 2: {
      // spiky
      const spike = Math.max(2, Math.round(headW / 5))
      for (let i = 0; i < 4; i += 1) {
        rect(ctx, x - headW / 2 + i * spike, headTop - 3 - (i % 2), spike - 1, 4, hair)
      }
      rect(ctx, x - headW / 2, headTop + headH - 2, headW, 2, hairDark)
      break
    }
    case 3: {
      // bun
      rect(ctx, x - 3, headTop - 4, 6, 4, hair)
      rect(ctx, x - 2, headTop - 3, 3, 1, hairLight)
      rect(ctx, x - headW / 2, headTop + headH - 2, headW, 2, hairDark)
      break
    }
    default: {
      // short
      rect(ctx, x - headW / 2, headTop + headH - 3, headW, 2, hairDark)
      // jagged fringe at the back
      for (let i = 0; i < 3; i += 1) {
        rect(ctx, x - headW / 2 + 1 + i * 4, headTop + headH - 3, 2, 2, hair)
      }
      break
    }
  }

  // hair highlight
  rect(ctx, x - Math.round(headW / 2) + 2, headTop + 2, Math.max(2, headW - 6), 1, hairLight)
  rect(ctx, x - Math.round(headW / 2) + 1, headTop + 4, 1, Math.max(2, headH - 7), hairLight)
  // rim light from the screen
  ctx.globalAlpha = 0.45
  rect(ctx, x - headW / 2, headTop, headW, 1, PALETTE.screenGlow)
  rect(ctx, x - bodyW / 2, bodyTop, bodyW, 1, PALETTE.screenGlow)
  ctx.globalAlpha = 1

  // host wears a crown and holds a king's scepter
  if (isHost) {
    drawScepter(ctx, x, bodyTop, bodyW, bodyH, skin, outfit)
    drawCrown(ctx, x, headTop, headW)
  }

  // arm + popcorn on the right armrest
  rect(ctx, x + bodyW / 2 - 1, bodyTop + 4, 3, Math.max(3, bodyH - 2), outfit)
  popcorn(ctx, x + Math.round(seat.charW * 0.42), y + 4)

  // wave when the person just sat down (the host keeps the scepter still)
  if (animate && !isHost && time - profile.joinedAt < 2600) {
    const wave = Math.round(Math.sin(time / 120) * 1.5)
    rect(ctx, x - bodyW / 2 - 4, bodyTop - 5 + wave, 3, 7, outfit)
    rect(ctx, x - bodyW / 2 - 5, bodyTop - 8 + wave, 4, 3, skin)
  }

  if (isSelf && !isHost) {
    // little marker above the head, drawn in canvas too
    rect(ctx, x - 1, headTop - 9, 2, 2, PALETTE.gold)
    rect(ctx, x - 3, headTop - 7, 6, 1, PALETTE.gold)
  }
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
          character.isSelf,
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
export function drawAvatarPreview(ctx: Ctx, avatar: AvatarConfig, width: number, height: number, time = performance.now()) {
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, width, height)

  const scale = 3
  const seatW = 56 * scale
  const seatH = 34 * scale
  const x = width / 2
  const y = height - seatH + 6
  const seat: Seat = {
    index: 2,
    row: 1,
    col: 2,
    x,
    y,
    seatW,
    seatH,
    charW: 26 * scale,
    charH: 34 * scale,
  }

  seatBack(ctx, seat, true, false)
  drawCharacter(ctx, seat, { name: 'Você', avatar, joinedAt: time - 5000 }, time, true)
}

/** Bottom-of-screen portrait for focus mode: back of the head and shoulders. */
export function drawAvatarPortrait(ctx: Ctx, avatar: AvatarConfig, width: number, height: number) {
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, width, height)
  const x = width / 2
  const headW = Math.round(width * 0.44)
  const headH = Math.round(height * 0.62)
  const top = height - headH
  const hair = hairColor(avatar)
  const hairLight = mix(hair, '#ffffff', 0.18)
  const skin = skinColor(avatar)
  const outfit = outfitColor(avatar)

  // shoulders
  rect(ctx, 0, height - 8, width, 8, outfit)
  rect(ctx, 0, height - 8, width, 1, mix(outfit, '#ffffff', 0.18))
  // neck
  rect(ctx, x - 6, top + headH - 4, 12, 8, skin)
  // ears
  rect(ctx, x - headW / 2 - 3, top + 12, 4, 8, skin)
  rect(ctx, x + headW / 2 - 1, top + 12, 4, 8, skin)
  // head/hair
  rect(ctx, x - headW / 2, top, headW, headH, hair)
  rect(ctx, x - headW / 2 + 4, top + 3, headW - 8, 2, hairLight)
  // hair silhouette
  if (avatar.hair === 1) {
    rect(ctx, x - headW / 2 - 4, top + 4, 6, headH + 6, hair)
    rect(ctx, x + headW / 2 - 2, top + 4, 6, headH + 6, hair)
  } else if (avatar.hair === 2) {
    for (let i = 0; i < 5; i += 1) {
      rect(ctx, x - headW / 2 + i * (headW / 5), top - 4 - (i % 2) * 2, headW / 7, 6, hair)
    }
  } else if (avatar.hair === 3) {
    rect(ctx, x - 8, top - 8, 16, 8, hair)
    rect(ctx, x - 4, top - 6, 6, 2, hairLight)
  }
  // rim light from the screen
  ctx.globalAlpha = 0.45
  rect(ctx, x - headW / 2, top, headW, 1, PALETTE.screenGlow)
  ctx.globalAlpha = 1
}
