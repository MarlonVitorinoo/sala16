import seatPlain from '../assets/seats/seat-plain.png'
import seatKing from '../assets/seats/seat-king.png'

export type SeatArt = {
  src: string
  /** Natural image aspect ratio (width / height), including the 3px transparent padding. */
  aspect: number
}

/**
 * Pixel-art armchairs from the reference sheet. Both variants use the same
 * 758x603 chair body and height. The king variant only adds the gold crown
 * emblem low on the backrest, below the seated bust, so the character stays
 * in front and the chair keeps the same silhouette as the plain seat.
 */
export const SEAT_ART: Record<'plain' | 'king', SeatArt> = {
  plain: { src: seatPlain, aspect: 758 / 603 },
  king: { src: seatKing, aspect: 758 / 603 },
}

export function seatArtFor(isHost: boolean): SeatArt {
  return isHost ? SEAT_ART.king : SEAT_ART.plain
}

/**
 * Horizontal scale for each row, relative to the seat slot width. Chairs grow
 * slightly toward the front and stay inside the 80px seat spacing.
 */
export const SEAT_ART_ROW_SCALE = [0.92, 0.875, 0.83] as const
