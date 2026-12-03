import { useEffect, useRef, useState } from 'react'
import type { VoiceStream } from '../types'
import {
  createActivityGate,
  createDuckingGate,
  createStreamMeter,
  type ActivityGate,
  type StreamMeter,
} from './audioLevel'

type MeterEntry = {
  stream: MediaStream
  meter: StreamMeter
  gate: ActivityGate
}

const EMPTY_SET: ReadonlySet<string> = new Set<string>()

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const value of a) {
    if (!b.has(value)) return false
  }
  return true
}

/**
 * Reads every voice stream and reports who is speaking. The Set identity only
 * changes when someone starts or stops speaking, so the canvas is not
 * re-rendered on every poll.
 */
export function useVoiceActivity(streams: VoiceStream[]): ReadonlySet<string> {
  const entries = useRef(new Map<string, MeterEntry>())
  const watchedTracks = useRef(new WeakSet<MediaStream>())
  const trackCleanups = useRef(new Map<MediaStream, () => void>())
  const [revision, setRevision] = useState(0)
  const [active, setActive] = useState<ReadonlySet<string>>(EMPTY_SET)
  const activeRef = useRef<ReadonlySet<string>>(EMPTY_SET)

  useEffect(() => {
    const wanted = new Map(streams.map((voice) => [voice.userId, voice.stream]))
    for (const [userId, entry] of entries.current) {
      if (wanted.get(userId) === entry.stream) continue
      entry.meter.dispose()
      entries.current.delete(userId)
    }
    for (const [userId, stream] of wanted) {
      if (entries.current.has(userId)) continue
      if (stream.getAudioTracks().length === 0) {
        // Remote tracks can arrive after the stream itself; retry the meter
        // once the audio track shows up.
        if (!watchedTracks.current.has(stream)) {
          watchedTracks.current.add(stream)
          const bump = () => setRevision((value) => value + 1)
          stream.addEventListener('addtrack', bump, { once: true })
          trackCleanups.current.set(stream, () => stream.removeEventListener('addtrack', bump))
        }
        continue
      }
      const meter = createStreamMeter(stream)
      if (!meter) continue
      entries.current.set(userId, { stream, meter, gate: createActivityGate() })
    }
  }, [streams, revision])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = performance.now()
      const next = new Set<string>()
      for (const [userId, entry] of entries.current) {
        if (entry.gate.update(entry.meter.readLevel(), now)) next.add(userId)
      }
      if (sameSet(activeRef.current, next)) return
      activeRef.current = next
      setActive(next)
    }, 80)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const meters = entries.current
    const cleanups = trackCleanups.current
    return () => {
      for (const entry of meters.values()) entry.meter.dispose()
      meters.clear()
      for (const cleanup of cleanups.values()) cleanup()
      cleanups.clear()
    }
  }, [])

  return active
}

/**
 * Local ducking for incoming voices. It follows the selected screen audio
 * level and releases after a short silence, without touching the movie's own
 * volume.
 */
export function useDucking(stream: MediaStream | null, enabled: boolean): boolean {
  const watchedTracks = useRef(new WeakSet<MediaStream>())
  const trackCleanups = useRef(new Map<MediaStream, () => void>())
  const [revision, setRevision] = useState(0)
  const [ducked, setDucked] = useState(false)

  useEffect(() => {
    const cleanups = trackCleanups.current
    return () => {
      for (const cleanup of cleanups.values()) cleanup()
      cleanups.clear()
    }
  }, [])

  useEffect(() => {
    if (!enabled || !stream) {
      setDucked(false)
      return
    }
    if (stream.getAudioTracks().length === 0) {
      // The screen may negotiate video first; listen for its audio track.
      setDucked(false)
      if (!watchedTracks.current.has(stream)) {
        watchedTracks.current.add(stream)
        const bump = () => setRevision((value) => value + 1)
        stream.addEventListener('addtrack', bump, { once: true })
        trackCleanups.current.set(stream, () => stream.removeEventListener('addtrack', bump))
      }
      return
    }
    const meter = createStreamMeter(stream)
    if (!meter) {
      setDucked(false)
      return
    }
    const gate = createDuckingGate()
    const timer = window.setInterval(() => {
      const next = gate.update(meter.readLevel(), performance.now())
      setDucked((previous) => (previous === next ? previous : next))
    }, 100)
    return () => {
      window.clearInterval(timer)
      meter.dispose()
    }
  }, [stream, enabled, revision])

  return ducked
}
