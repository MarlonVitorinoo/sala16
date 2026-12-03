import { useEffect, useRef } from 'react'
import type { VoiceStream } from '../types'

type Props = {
  streams: VoiceStream[]
  ducked: boolean
  duckLevel: number
  onBlocked?: () => void
}

type SinkProps = {
  stream: MediaStream
  ducked: boolean
  duckLevel: number
  onBlocked?: () => void
}

function VoiceSink({ stream, ducked, duckLevel, onBlocked }: SinkProps) {
  const audioRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.srcObject = stream
    audio.volume = 1
    void audio.play().catch(() => onBlocked?.())
    return () => {
      audio.pause()
      audio.srcObject = null
    }
  }, [stream])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const retry = () => {
      if (audio.paused) void audio.play().catch(() => onBlocked?.())
    }
    // A stream can arrive before the first gesture; retry after the user
    // interacts so the browser autoplay policy does not silence a listener.
    window.addEventListener('pointerdown', retry)
    return () => window.removeEventListener('pointerdown', retry)
  }, [onBlocked])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const target = ducked ? Math.min(1, Math.max(0, duckLevel)) : 1
    const start = audio.volume
    const startedAt = performance.now()
    let frame = 0
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 140)
      audio.volume = Math.max(0, Math.min(1, start + (target - start) * progress))
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [stream, ducked, duckLevel])

  return <audio ref={audioRef} autoPlay playsInline />
}

/**
 * One hidden audio sink per remote voice. The container stays in the layout
 * (1x1, transparent) instead of using display:none, so browsers keep playing
 * the streams.
 */
export function VoiceAudio({ streams, ducked, duckLevel, onBlocked }: Props) {
  return (
    <div className="voice-audio-sinks" aria-hidden="true">
      {streams.map((voice) => (
        <VoiceSink
          key={voice.userId}
          stream={voice.stream}
          ducked={ducked}
          duckLevel={duckLevel}
          onBlocked={onBlocked}
        />
      ))}
    </div>
  )
}
