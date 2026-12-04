import { QUALITY_PRESETS } from '../config'
import type { Quality } from '../types'
import { captureNativeScreen, nativeShareSupported, releaseNativeShare } from './nativeShare'
import { installProcessAudio, releaseProcessAudio } from './processAudio'

/**
 * Display-capture options that browsers understand but the DOM lib does not
 * declare yet. Unknown members are ignored by browsers that do not support
 * them, so it is safe to always send them.
 */
export type ScreenCaptureOptions = DisplayMediaStreamOptions & {
  systemAudio?: 'include' | 'exclude'
  windowAudio?: 'exclude' | 'window' | 'system'
}

export type CaptureErrorKind =
  | 'cancelled'
  | 'denied'
  | 'unsupported'
  | 'no-source'
  | 'invalid-state'
  | 'security'
  | 'no-video'
  | 'constraints'
  | 'unknown'

export class CaptureError extends Error {
  readonly kind: CaptureErrorKind

  constructor(kind: CaptureErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'CaptureError'
    this.kind = kind
  }
}

type DisplayPreset = {
  width: number
  height: number
  frameRate: number
}

export function screenCaptureSupported(): boolean {
  return (
    nativeShareSupported() ||
    (typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia))
  )
}

/** Lets the UI use Android-specific wording without touching desktop copy. */
export function nativeScreenCaptureAvailable(): boolean {
  return nativeShareSupported()
}

function errorName(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const name = (error as { name?: unknown }).name
  return typeof name === 'string' ? name : null
}

function captureErrorKind(error: unknown): CaptureErrorKind {
  switch (errorName(error)) {
    case 'AbortError':
      return 'cancelled'
    case 'NotAllowedError':
      return 'denied'
    case 'NotSupportedError':
      return 'unsupported'
    case 'OverconstrainedError':
      return 'constraints'
    case 'NotFoundError':
      return 'no-source'
    case 'InvalidStateError':
      return 'invalid-state'
    case 'SecurityError':
      return 'security'
    default:
      return 'unknown'
  }
}

/**
 * Constraints and browser-specific audio flags can fail on some Chromium
 * versions before the picker even opens. In that case a simpler request is
 * worth trying; a denial or cancellation must never reopen the picker.
 */
function shouldRetryCapture(error: unknown): boolean {
  const name = errorName(error)
  return name === 'TypeError' || name === 'NotSupportedError' || name === 'OverconstrainedError'
}

/** Raw cause for the internal-error text and the desktop diagnostics channel. */
function rawCause(error: unknown): string {
  const name = errorName(error) ?? typeof error
  const message = error instanceof Error ? error.message : String(error)
  return `${name}: ${message}`.slice(0, 140)
}

function reportCaptureError(error: unknown): void {
  const kind = error instanceof CaptureError ? error.kind : captureErrorKind(error)
  if (kind === 'unknown') console.error('[sala16] captura de tela falhou:', error)
  const bridge = (
    globalThis as { __sala16DiagBridge?: { captureError?: (text: string) => void } }
  ).__sala16DiagBridge
  bridge?.captureError?.(rawCause(error))
}

export function describeCaptureError(error: unknown): string {
  if (error instanceof CaptureError) return error.message
  switch (errorName(error)) {
    case 'AbortError':
      return 'Compartilhamento cancelado.'
    case 'NotAllowedError':
      return 'O navegador bloqueou o compartilhamento de tela. Verifique a permissão de captura e tente de novo.'
    case 'NotSupportedError':
      return 'Este navegador não consegue compartilhar tela com os recursos pedidos. O vídeo pode funcionar sem áudio; tente de novo.'
    case 'OverconstrainedError':
      return 'O navegador não aceitou a resolução pedida. Tente 720p.'
    case 'NotFoundError':
      return 'Nenhuma tela ou janela disponível para compartilhar.'
    case 'InvalidStateError':
      return 'O navegador não abriu o seletor de tela. Clique em Compartilhar tela novamente.'
    case 'SecurityError':
      return 'A captura de tela exige HTTPS (ou localhost).'
    default:
      return `Falha interna na captura (${rawCause(error)})`
  }
}

function captureErrorFrom(error: unknown): CaptureError {
  if (error instanceof CaptureError) return error
  return new CaptureError(captureErrorKind(error), describeCaptureError(error), { cause: error })
}

export function hasAudioTrack(stream: MediaStream): boolean {
  return stream.getAudioTracks().length > 0
}

export function audioCaptureHint(stream: MediaStream): string | null {
  if (hasAudioTrack(stream)) return null
  return 'O navegador não entregou áudio do sistema; o vídeo continua funcionando. Para incluir som, compartilhe de novo escolhendo “Tela inteira” e marcando “Compartilhar áudio do sistema” (quando o navegador oferecer essa opção).'
}

/**
 * Full request first, then progressively simpler ones. `displaySurface` and
 * `systemAudio` are hints: the picker still lets the user choose a tab, a
 * window or the whole screen.
 */
export function buildDisplayMediaAttempts(preset: DisplayPreset): ScreenCaptureOptions[] {
  return [
    {
      video: {
        displaySurface: 'monitor',
        width: { ideal: preset.width },
        height: { ideal: preset.height },
        frameRate: { ideal: preset.frameRate, max: preset.frameRate },
      },
      audio: true,
      systemAudio: 'include',
      windowAudio: 'system',
    },
    {
      video: true,
      audio: true,
      systemAudio: 'include',
    },
    {
      video: true,
      audio: false,
    },
  ]
}

async function finalizeCapture(stream: MediaStream, preset: DisplayPreset): Promise<MediaStream> {
  const videoTrack = stream.getVideoTracks()[0]
  if (!videoTrack) {
    stopStream(stream)
    throw new CaptureError('no-video', 'O navegador não entregou vídeo da tela. Tente de novo.')
  }

  // Chrome usually honors the picker constraints, but on some Windows setups
  // the first negotiation falls back to 30fps. Asking again on the live track
  // makes the 60fps request stick when the source supports it.
  try {
    await videoTrack.applyConstraints({
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    })
  } catch {
    // The browser may reject a live change; capture still works.
  }

  // Audio-processing constraints are applied after capture because some
  // Chromium versions reject them up front and then refuse to share at all.
  for (const audioTrack of stream.getAudioTracks()) {
    try {
      await audioTrack.applyConstraints({
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      })
    } catch {
      // System audio may not accept constraints; the track stays usable.
    }
  }

  return stream
}

async function startCapture(quality: Quality): Promise<MediaStream> {
  // The Android shell injects a bridge before the page loads. On a normal
  // browser this branch is never taken and getDisplayMedia below is unchanged.
  if (nativeShareSupported()) return captureNativeScreen(quality)

  if (!screenCaptureSupported()) {
    throw new CaptureError(
      'unsupported',
      'Este navegador não expõe captura de tela. Atualize o navegador ou, no celular, use o app Android.',
    )
  }

  const preset = QUALITY_PRESETS[quality]
  let failure: { error: unknown } | null = null

  for (const attempt of buildDisplayMediaAttempts(preset)) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(attempt)
      return await installProcessAudio(await finalizeCapture(stream, preset))
    } catch (error) {
      // A stream without video is a final outcome, not a compatibility issue.
      if (error instanceof CaptureError) throw error
      failure = { error }
      if (!shouldRetryCapture(error)) break
    }
  }

  if (!failure) {
    throw new CaptureError('unknown', 'Não foi possível iniciar a captura de tela. Tente de novo.')
  }
  throw captureErrorFrom(failure.error)
}

export async function captureScreen(quality: Quality): Promise<MediaStream> {
  try {
    return await startCapture(quality)
  } catch (error) {
    reportCaptureError(error)
    throw error
  }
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
  // Native shares need their socket, hidden canvas and Android service stopped
  // in addition to the MediaStream tracks.
  releaseNativeShare(stream)
  releaseProcessAudio(stream)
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
