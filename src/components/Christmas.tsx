import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'

/**
 * Christmas season window. December 1st through January 6th (Dia de Reis),
 * local time. Outside this window the theme turns itself off, including if
 * the tab stays open across midnight.
 */
export function isChristmasSeason(date = new Date()): boolean {
  const month = date.getMonth()
  const day = date.getDate()
  return (month === 11 && day >= 1) || (month === 0 && day <= 6)
}

export function useChristmasSeason(): boolean {
  const [active, setActive] = useState(isChristmasSeason)

  useEffect(() => {
    let timer = 0
    const schedule = () => {
      const now = new Date()
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        5,
      )
      timer = window.setTimeout(
        () => {
          setActive(isChristmasSeason())
          schedule()
        },
        Math.max(30_000, nextMidnight.getTime() - now.getTime()),
      )
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])

  return active
}

type Flake = {
  left: number
  delay: number
  duration: number
  size: number
  drift: number
  opacity: number
}

/**
 * Pixel snow falling above the interface. Deterministic positions keep the
 * flakes from jumping around on every render.
 */
export function ChristmasSnow() {
  const flakes = useMemo<Flake[]>(
    () =>
      Array.from({ length: 28 }, (_, index) => ({
        left: (index * 37 + 11) % 100,
        delay: -((index * 7919) % 16_000) / 1000,
        duration: 9 + (index % 7) * 1.7,
        size: 2 + (index % 4),
        drift: ((index % 5) - 2) * 22,
        opacity: 0.45 + (index % 4) * 0.13,
      })),
    [],
  )

  return (
    <div className="xmas-snow" aria-hidden="true">
      {flakes.map((flake, index) => (
        <span
          key={index}
          className="xmas-flake"
          style={
            {
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDelay: `${flake.delay}s`,
              animationDuration: `${flake.duration}s`,
              '--drift': `${flake.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
