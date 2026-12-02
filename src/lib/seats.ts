export type Seat = {
  index: number
  row: number
  col: number
  /** Horizontal center, in stage pixels. */
  x: number
  /** Top of the seat back, in stage pixels. */
  y: number
  seatW: number
  seatH: number
  charW: number
  charH: number
}

/**
 * Four seats per row, three rows deep (back, middle, front). Rows 0 and 2
 * share the same columns; row 1 sits half a seat to the right so the heads
 * and tags of the back rows peek through the gaps. The 88px pitch spreads
 * each row across the stage instead of piling everyone in the middle, and
 * the whole block is shifted so the union of the rows is centered.
 */
const ROWS = [
  {
    y: 174,
    seatW: 48,
    seatH: 30,
    charW: 22,
    charH: 30,
    centers: [88, 176, 264, 352],
  },
  {
    y: 198,
    seatW: 56,
    seatH: 34,
    charW: 26,
    charH: 34,
    centers: [132, 220, 308, 396],
  },
  {
    y: 232,
    seatW: 64,
    seatH: 38,
    charW: 30,
    charH: 38,
    centers: [88, 176, 264, 352],
  },
] as const

export const SEATS: Seat[] = ROWS.flatMap((row, rowIndex) =>
  row.centers.map((x, col) => ({
    index: rowIndex * 4 + col,
    row: rowIndex,
    col,
    x,
    y: row.y,
    seatW: row.seatW,
    seatH: row.seatH,
    charW: row.charW,
    charH: row.charH,
  })),
)

export function seatByIndex(index: number): Seat | undefined {
  return SEATS[index]
}

export function occupiedSeats(seats: Record<string, number>): Set<number> {
  return new Set(Object.values(seats).filter((n) => n >= 0 && n < SEATS.length))
}

export function firstFreeSeat(seats: Record<string, number>): number | null {
  const taken = occupiedSeats(seats)
  for (const seat of SEATS) {
    if (!taken.has(seat.index)) return seat.index
  }
  return null
}

export function isSeatFree(seats: Record<string, number>, index: number, forUserId?: string): boolean {
  if (index < 0 || index >= SEATS.length) return false
  for (const [userId, seat] of Object.entries(seats)) {
    if (seat === index && userId !== forUserId) return false
  }
  return true
}

export function seatAtPoint(x: number, y: number): Seat | null {
  let best: { seat: Seat; distance: number } | null = null
  for (const seat of SEATS) {
    const cx = seat.x
    const cy = seat.y - seat.charH / 2
    const dx = Math.abs(x - cx)
    const dy = Math.abs(y - cy)
    if (dx <= seat.seatW * 0.62 && dy <= seat.charH * 0.9) {
      const distance = dx + dy
      if (!best || distance < best.distance) best = { seat, distance }
    }
  }
  return best?.seat ?? null
}

export function seatDisplayName(seat: Seat): string {
  const rows = ['frente', 'meio', 'fundo']
  return `Fileira ${rows[seat.row]}, assento ${seat.col + 1}`
}
