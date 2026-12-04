import { QUALITY_PRESETS } from '../config'
import type { Quality, ShareAudioSource } from '../types'
import { captureNativeScreen, nativeShareSupported, releaseNativeShare } from './nativeShare'
import { installProcessAudio, releaseProcessAudio } from './processAudio'

/**
 * How the host wants to capture the screen and its audio.
 *
 * - `window`: window video only. The browser cannot reliably expose per-window
 *   audio today, so this mode never asks for system audio.
 * - `cable`: window video plus a virtual audio cable input. This is the only
 *   browser-only way to get truly isolated app/game audio on Windows.
 * - `tab`: browser tab video plus the tab's own audio. Isolated and zero-install
 *   for web players and browser games.
 * - `system`: whole screen plus the entire system audio mix. Always explicit.
 */
export type CaptureMode = 'window' | 'cable' | 'tab' | 'system'

export type CaptureOptions = {
  mode: CaptureMode
  /** Required for `cable`: the audio input that receives the app/game sound. */
  audioDeviceId?: string
}

export type DisplaySurface = 'monitor' | 'window' | 'browser'

export type CaptureResult = {
  stream: MediaStream
  mode: CaptureMode
  displaySurface: DisplaySurface | null
  audioSource: ShareAudioSource
  /** Actionable message when audio is missing or the chosen surface changed. */
  notice: string | null
}

export type AudioInput = {
  deviceId: string
  label: string
  isCable: boolean
}

/**
 * Display-capture options that browsers understand but the DOM lib does not
 * declare yet. Unknown members are ignored by browsers that do not support
 * them, so it is safe to always send them.
 */
export type ScreenCaptureOptions = DisplayMediaStreamOptions & {
  systemAudio?: 'include' | 'exclude'
  windowAudio?: 'exclude' | 'window' | 'system'
  selfBrowserSurface?: 'include' | 'exclude'
  monitorTypeSurfaces?: 'include' | 'exclude'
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
  | 'device'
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

const VIRTUAL_CABLE_PATTERN =
  /cable output|vb-audio|voicemeeter|virtual audio|virtual cable|blackhole|soundflower|loopback|stereo mix/i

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
    case 'NotReadableError':
      return 'device'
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

export function describeCaptureError(error: unknown): string {
  if (error instanceof CaptureError) return error.message
  switch (errorName(error)) {
    case 'AbortError':
      return 'Compartilhamento cancelado.'
    case 'NotAllowedError':
      return 'O navegador bloqueou a captura. Verifique as permissões de tela e de áudio e tente de novo.'
    case 'NotSupportedError':
      return 'Este navegador não consegue compartilhar tela com os recursos pedidos. O vídeo pode funcionar sem áudio; tente de novo.'
    case 'OverconstrainedError':
      return 'O dispositivo escolhido não está disponível. Reconecte o cabo virtual e escolha de novo.'
    case 'NotFoundError':
      return 'Nenhuma tela, janela ou dispositivo de áudio está disponível.'
    case 'InvalidStateError':
      return 'O navegador não abriu o seletor de tela. Clique em Compartilhar tela novamente.'
    case 'SecurityError':
      return 'A captura de tela exige HTTPS (ou localhost).'
    case 'NotReadableError':
      return 'O dispositivo de áudio está em uso ou o Windows bloqueou o acesso. Feche outros apps que usam o cabo e tente de novo.'
    default:
      return 'Não foi possível iniciar a captura de tela. Tente de novo.'
  }
}

function captureErrorFrom(error: unknown): CaptureError {
  if (error instanceof CaptureError) return error
  return new CaptureError(captureErrorKind(error), describeCaptureError(error), { cause: error })
}

export function hasAudioTrack(stream: MediaStream): boolean {
  return stream.getAudioTracks().length > 0
}

export function audioCaptureHint(
  stream: MediaStream,
  mode: CaptureMode = 'system',
): string | null {
  if (hasAudioTrack(stream)) return null
  switch (mode) {
    case 'window':
      return 'A janela foi compartilhada só com vídeo. O navegador ainda não entrega áudio isolado por janela; para ouvir o jogo, use “App + cabo”.'
    case 'cable':
      return 'O cabo virtual não entregou som. Confira se o jogo está saindo em “CABLE Input” e se o dispositivo escolhido aqui é “CABLE Output”.'
    case 'tab':
      return 'A aba foi compartilhada sem áudio. Pare e compartilhe de novo marcando “Compartilhar áudio da aba” no seletor do navegador.'
    case 'system':
      return 'Nenhum áudio do sistema foi capturado. Compartilhe a tela inteira e marque “Compartilhar áudio do sistema”.'
  }
}

/**
 * Requests are deliberately separated by mode so a failure in an isolated
 * mode can never silently fall back to whole-system audio.
 */
export function buildDisplayMediaAttempts(
  preset: DisplayPreset,
  mode: CaptureMode = 'system',
): ScreenCaptureOptions[] {
  const video = {
    width: { ideal: preset.width },
    height: { ideal: preset.height },
    frameRate: { ideal: preset.frameRate, max: preset.frameRate },
  }

  if (mode === 'system') {
    return [
      {
        video: {
          displaySurface: 'monitor',
          ...video,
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

  if (mode === 'tab') {
    return [
      {
        video: {
          displaySurface: 'browser',
          ...video,
        },
        audio: true,
        systemAudio: 'exclude',
        windowAudio: 'exclude',
        selfBrowserSurface: 'exclude',
        monitorTypeSurfaces: 'exclude',
      },
      {
        video: true,
        audio: true,
        systemAudio: 'exclude',
        windowAudio: 'exclude',
        selfBrowserSurface: 'exclude',
        monitorTypeSurfaces: 'exclude',
      },
      {
        video: true,
        audio: false,
        monitorTypeSurfaces: 'exclude',
      },
    ]
  }

  // window and cable are video-only at the browser level. In cable mode the
  // audio comes from a separate getUserMedia() device, never from the screen.
  return [
    {
      video: {
        displaySurface: 'window',
        ...video,
      },
      audio: false,
      selfBrowserSurface: 'exclude',
      monitorTypeSurfaces: 'exclude',
    },
    {
      video: true,
      audio: false,
      monitorTypeSurfaces: 'exclude',
    },
    {
      video: true,
      audio: false,
    },
  ]
}

function stopTracks(tracks: Iterable<MediaStreamTrack>) {
  for (const track of tracks) {
    try {
      track.stop()
    } catch {
      // ignore
    }
  }
}

function stopAudioTracks(stream: MediaStream) {
  for (const track of stream.getAudioTracks()) {
    try {
      stream.removeTrack(track)
    } catch {
      // ignore
    }
    stopTracks([track])
  }
}

function displaySurfaceOf(stream: MediaStream): DisplaySurface | null {
  const settings = stream.getVideoTracks()[0]?.getSettings() as
    | (MediaTrackSettings & { displaySurface?: DisplaySurface })
    | undefined
  const surface = settings?.displaySurface
  return surface === 'monitor' || surface === 'window' || surface === 'browser' ? surface : null
}

export function isVirtualCableLabel(label: string): boolean {
  return VIRTUAL_CABLE_PATTERN.test(label)
}

/**
 * Lists audio inputs, cables first. Labels are empty until the page has
 * microphone permission; call requestAudioDeviceAccess() from a click to
 * reveal them.
 */
export async function listAudioInputs(): Promise<AudioInput[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return []
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter((device) => device.kind === 'audioinput')
      .map((device) => ({
        deviceId: device.deviceId,
        // Keep empty labels intact: the UI uses them to know that the browser
        // is still hiding device names and that a permission click is needed.
        label: device.label,
        isCable: isVirtualCableLabel(device.label),
      }))
      .sort((a, b) => {
        if (a.isCable !== b.isCable) return a.isCable ? -1 : 1
        // Named devices first so the unnamed placeholder does not lead the list
        // before the permission click reveals the real labels.
        if (!a.label !== !b.label) return a.label ? -1 : 1
        return a.label.localeCompare(b.label)
      })
  } catch {
    return []
  }
}

/**
 * Briefly opens the default microphone so the browser reveals device labels.
 * The stream is stopped immediately; nothing is transmitted.
 */
export async function requestAudioDeviceAccess(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new CaptureError('unsupported', 'Este navegador não permite listar dispositivos de áudio.')
  }
  let stream: MediaStream | null = null
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
  } catch (error) {
    throw captureErrorFrom(error)
  } finally {
    if (stream) stopTracks(stream.getTracks())
  }
}

async function attachCableAudio(stream: MediaStream, deviceId: string): Promise<void> {
  let cable: MediaStream | null = null
  try {
    cable = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: deviceId },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        sampleRate: { ideal: 48_000 },
      },
      video: false,
    })
  } catch (error) {
    throw captureErrorFrom(error)
  }

  const track = cable.getAudioTracks()[0]
  if (!track) {
    stopTracks(cable.getTracks())
    throw new CaptureError(
      'device',
      'O cabo virtual não entregou uma faixa de áudio. Confira o dispositivo escolhido.',
    )
  }

  // The display capture is video-only in this mode, but remove any stray
  // audio track defensively before adding the cable input.
  stopAudioTracks(stream)
  stream.addTrack(track)
  // The track belongs to the display stream from now on; stopping the display
  // stream stops it too. Release the temporary container without stopping it.
  for (const extra of cable.getAudioTracks()) {
    if (extra !== track) stopTracks([extra])
  }
}

async function finalizeCapture(
  stream: MediaStream,
  preset: DisplayPreset,
  options: CaptureOptions,
): Promise<CaptureResult> {
  const videoTrack = stream.getVideoTracks()[0]
  if (!videoTrack) {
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

  const displaySurface = displaySurfaceOf(stream)
  const hasBrowserAudio = stream.getAudioTracks().length > 0
  let audioSource: ShareAudioSource = 'none'
  let notice: string | null = null

  if (options.mode === 'system') {
    if (hasBrowserAudio) {
      audioSource = 'system'
      await relaxAudioProcessing(stream)
    } else {
      notice = audioCaptureHint(stream, 'system')
    }
    return { stream, mode: options.mode, displaySurface, audioSource, notice }
  }

  if (options.mode === 'tab') {
    if (displaySurface === 'monitor') {
      // systemAudio: 'exclude' should have prevented this, but never risk
      // sending the whole desktop mix from a mode advertised as isolated.
      stopAudioTracks(stream)
      notice =
        'Você escolheu a tela inteira. Para não transmitir o som do PC inteiro, o áudio foi desligado. Escolha uma aba ou use o modo “Tela inteira” de propósito.'
    } else if (displaySurface === 'window') {
      stopAudioTracks(stream)
      notice =
        'Você escolheu uma janela. Para isolar o som do app, use “App + cabo”; nesta aba o áudio foi desligado.'
    } else if (hasBrowserAudio) {
      audioSource = 'tab'
      await relaxAudioProcessing(stream)
    } else {
      notice = audioCaptureHint(stream, 'tab')
    }
    return { stream, mode: options.mode, displaySurface, audioSource, notice }
  }

  // window / cable: the display capture itself is video-only. Any audio track
  // that appears here came from a browser quirk, so it is discarded.
  stopAudioTracks(stream)

  if (options.mode === 'cable') {
    if (!options.audioDeviceId) {
      throw new CaptureError(
        'device',
        'Escolha o cabo virtual antes de compartilhar. Sem ele o site não consegue isolar o som do aplicativo.',
      )
    }
    try {
      await attachCableAudio(stream, options.audioDeviceId)
      audioSource = 'cable'
    } catch (error) {
      throw error instanceof CaptureError
        ? error
        : new CaptureError(
            'device',
            'Não foi possível capturar o cabo virtual. Confira se ele está instalado e escolhido.',
            { cause: error },
          )
    }
  } else {
    notice = audioCaptureHint(stream, 'window')
  }

  return { stream, mode: options.mode, displaySurface, audioSource, notice }
}

async function relaxAudioProcessing(stream: MediaStream) {
  for (const audioTrack of stream.getAudioTracks()) {
    try {
      await audioTrack.applyConstraints({
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      })
    } catch {
      // Captured audio may not accept constraints; the track stays usable.
    }
  }
}

export async function captureScreenDetailed(
  quality: Quality,
  options: CaptureOptions = { mode: 'system' },
): Promise<CaptureResult> {
  // The Android shell injects a bridge before the page loads. On a normal
  // browser this branch is never taken and getDisplayMedia below is unchanged.
  if (nativeShareSupported()) {
    const stream = await captureNativeScreen(quality)
    return {
      stream,
      mode: options.mode,
      displaySurface: 'window',
      audioSource: 'none',
      notice: null,
    }
  }

  if (!screenCaptureSupported()) {
    throw new CaptureError(
      'unsupported',
      'Este navegador não expõe captura de tela. Atualize o navegador ou, no celular, use o app Android.',
    )
  }

  if (options.mode === 'cable' && !options.audioDeviceId) {
    throw new CaptureError(
      'device',
      'Escolha o cabo virtual antes de compartilhar. Sem ele o site não consegue isolar o som do aplicativo.',
    )
  }

  const preset = QUALITY_PRESETS[quality]
  let failure: { error: unknown } | null = null

  for (const attempt of buildDisplayMediaAttempts(preset, options.mode)) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(attempt)
      try {
        const result = await finalizeCapture(stream, preset, options)
        // Desktop-only hook: on a normal browser it is a no-op. It lets the
        // desktop shell replace the picker loopback with process audio when
        // available, without changing the site's captured result.
        result.stream = await installProcessAudio(result.stream)
        return result
      } catch (error) {
        stopStream(stream)
        throw error
      }
    } catch (error) {
      // A stream without video or a failed cable is a final outcome, not a
      // compatibility issue.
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

/**
 * Backwards-compatible wrapper used by tests and by any caller that only
 * needs the stream. New code should use captureScreenDetailed().
 */
export async function captureScreen(
  quality: Quality,
  options: CaptureOptions = { mode: 'system' },
): Promise<MediaStream> {
  const result = await captureScreenDetailed(quality, options)
  return result.stream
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
  if (!track || track.readyState === 'ended') return false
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
