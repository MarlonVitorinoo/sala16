import { QUALITY_PRESETS } from '../config'
import type { Quality } from '../types'

export function screenCaptureSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia)
}

export async function captureScreen(quality: Quality): Promise<MediaStream> {
  const preset = QUALITY_PRESETS[quality]
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    },
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  })

  // Chrome usually honors the picker constraints, but on some Windows setups
  // the first negotiation falls back to 30fps. Asking again on the live track
  // makes the 60fps request stick when the source supports it.
  const videoTrack = stream.getVideoTracks()[0]
  if (videoTrack) {
    try {
      await videoTrack.applyConstraints({
        width: { ideal: preset.width },
        height: { ideal: preset.height },
        frameRate: { ideal: preset.frameRate, max: preset.frameRate },
      })
    } catch {
      // The browser may reject a live change; capture still works.
    }
  }
  return stream
}

export type CaptureInfo = {
  width: number
  height: number
  frameRate: number
}

export function captureInfo(stream: MediaStream): CaptureInfo {
  const settings = stream.getVideoTracks()[0]?.getSettings() ?? {}
  return {
    width: settings.width ?? 0,
    height: settings.height ?? 0,
    frameRate: settings.frameRate ?? 0,
  }
}

export function applyContentHint(stream: MediaStream, quality: Quality) {
  const preset = QUALITY_PRESETS[quality]
  for (const track of stream.getVideoTracks()) {
    track.contentHint = preset.contentHint
  }
}

export function stopStream(stream: MediaStream | null) {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // ignore
    }
  }
}

/**
 * Listens to the captured audio for a short moment and tells whether any
 * signal is present. This catches the classic "screen shared without audio"
 * mistake before the host starts the movie.
 */
export async function detectAudio(stream: MediaStream, durationMs = 1800): Promise<boolean> {
  const track = stream.getAudioTracks()[0]
  if (!track) return false
  const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtor) return true
  const context = new AudioCtor()
  try {
    if (context.state === 'suspended') await context.resume()
    const source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 256
    source.connect(analyser)
    const data = new Float32Array(analyser.fftSize)
    const started = performance.now()
    let peak = 0
    while (performance.now() - started < durationMs) {
      analyser.getFloatTimeDomainData(data)
      for (const sample of data) {
        const value = Math.abs(sample)
        if (value > peak) peak = value
      }
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    return peak > 0.004
  } catch {
    return true
  } finally {
    void context.close().catch(() => undefined)
  }
}

export async function applyBitrate(
  room: { getPeers: () => Record<string, { connection: RTCPeerConnection | null }> },
  stream: MediaStream,
  quality: Quality,
) {
  const track = stream.getVideoTracks()[0]
  if (!track) return
  const preset = QUALITY_PRESETS[quality]
  for (const peer of Object.values(room.getPeers())) {
    if (!peer.connection) continue
    // Match the exact track. Falling back to "any video sender" is dangerous
    // once more than one person is sharing: it could reconfigure someone
    // else's stream instead of ours.
    const sender = peer.connection
      .getSenders()
      .find((candidate) => candidate.track === track)
    if (!sender) continue
    try {
      const params = sender.getParameters()
      if (!params.encodings || params.encodings.length === 0) params.encodings = [{}]
      for (const encoding of params.encodings) {
        encoding.maxBitrate = preset.maxBitrate
        encoding.maxFramerate = preset.frameRate
        encoding.priority = 'high'
        encoding.scaleResolutionDownBy = 1
      }
      // Keep the full resolution instead of letting Chrome quietly drop to
      // 720p to protect the frame rate. Evidence is visible in the capture
      // badge and, later, in the received image.
      params.degradationPreference = preset.degradationPreference
      await sender.setParameters(params)
    } catch {
      // Some browsers refuse parameter changes before negotiation; the
      // capture constraints still provide a sensible default.
    }
  }
}
