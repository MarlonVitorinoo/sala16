import { QUALITY_PRESETS } from '../config'
import type { Quality } from '../types'

/**
 * Contract exposed by the Android shell. The bridge is injected into the
 * WebView before the page loads, so desktop browsers simply never see it.
 */
export type SalaAndroidBridge = {
  isAvailable?: () => boolean
  startShare?: (quality: Quality) => 'pending' | 'ok' | string
  stopShare?: () => void
}

export type NativeShareReady = {
  wsUrl: string
  width: number
  height: number
  fps: number
}

export type NativeShareHooks = {
  onReady?: (json: string | NativeShareReady) => void
  onError?: (message: string) => void
  onEnded?: () => void
}

export type NativeShareOptions = {
  /** Reserved for the next step: an audio track supplied by the native shell. */
  audioTrack?: MediaStreamTrack | null
  onEnded?: () => void
  onError?: (message: string) => void
  /** How long to wait for the native permission/service handshake. */
  timeoutMs?: number
}

declare global {
  interface Window {
    SalaAndroid?: SalaAndroidBridge
    __salaNative?: NativeShareHooks
  }
}

const HANDSHAKE_TIMEOUT_MS = 30_000
const SOCKET_TIMEOUT_MS = 10_000
const MAX_CANVAS_SIDE = 8_192

/** Cleanup keyed by the stream handed to the room, so stopStream() can find it. */
const cleanups = new WeakMap<MediaStream, () => void>()

export function getSalaAndroidBridge(): SalaAndroidBridge | null {
  if (typeof window === 'undefined') return null
  const bridge = window.SalaAndroid
  if (!bridge || typeof bridge.startShare !== 'function') return null
  if (typeof bridge.isAvailable === 'function') {
    try {
      if (!bridge.isAvailable()) return null
    } catch {
      return null
    }
  }
  return bridge
}

/** True only inside the Android WebView, never in a normal browser. */
export function nativeShareSupported(): boolean {
  return getSalaAndroidBridge() !== null
}

export function nativeShareQuality(quality: Quality): Quality {
  return quality in QUALITY_PRESETS ? quality : '1080p'
}

function parseReady(raw: string | NativeShareReady): NativeShareReady {
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw) as unknown
    } catch {
      throw new Error('O celular enviou um handshake inválido.')
    }
  }
  if (!value || typeof value !== 'object') {
    throw new Error('O celular enviou um handshake inválido.')
  }

  const record = value as Record<string, unknown>
  const wsUrl = typeof record.wsUrl === 'string' ? record.wsUrl.trim() : ''
  if (!/^wss?:\/\//i.test(wsUrl)) {
    throw new Error('O endereço da transmissão do celular é inválido.')
  }

  const width = Math.round(Number(record.width))
  const height = Math.round(Number(record.height))
  const rawFps = Math.round(Number(record.fps))
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_CANVAS_SIDE ||
    height > MAX_CANVAS_SIDE
  ) {
    throw new Error('O celular informou uma resolução de tela inválida.')
  }

  const fps = Number.isFinite(rawFps) ? Math.min(120, Math.max(1, rawFps)) : 60
  return { wsUrl, width, height, fps }
}

function frameSource(data: unknown): Blob | null {
  if (data instanceof Blob) return data
  if (data instanceof ArrayBuffer) return new Blob([data])
  if (ArrayBuffer.isView(data)) {
    const view = data as ArrayBufferView
    const copy = new Uint8Array(view.byteLength)
    copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
    return new Blob([copy.buffer])
  }
  return null
}

/**
 * Starts the Android screen share, waits for the native handshake, opens the
 * local WebSocket and mirrors JPEG/WebP frames into a hidden canvas. The
 * canvas is captured at the native frame rate and returned as a normal
 * MediaStream, so the rest of the app does not need to know where it came
 * from.
 */
export async function captureNativeScreen(
  quality: Quality,
  options: NativeShareOptions = {},
): Promise<MediaStream> {
  const bridge = getSalaAndroidBridge()
  if (!bridge?.startShare) {
    throw new Error('A transmissão de tela do celular não está disponível.')
  }
  if (typeof document === 'undefined') {
    throw new Error('A transmissão de tela do celular não está disponível.')
  }
  if (typeof WebSocket !== 'function') {
    throw new Error('Este WebView não suporta a conexão com o celular.')
  }
  if (typeof MediaStream !== 'function') {
    throw new Error('Este WebView não suporta a captura de tela.')
  }
  const createBitmap = globalThis.createImageBitmap
  if (typeof createBitmap !== 'function') {
    throw new Error('Este WebView não consegue decodificar os quadros do celular.')
  }

  const normalizedQuality = nativeShareQuality(quality)
  const timeoutMs = options.timeoutMs ?? HANDSHAKE_TIMEOUT_MS

  let disposed = false
  let readySettled = false
  let socketSettled = false
  let drawing = false
  let stream: MediaStream | null = null
  let socket: WebSocket | null = null
  let canvas: HTMLCanvasElement | null = null
  let context: CanvasRenderingContext2D | null = null
  let readyTimer: ReturnType<typeof setTimeout> | null = null
  let socketTimer: ReturnType<typeof setTimeout> | null = null

  let resolveReady!: (ready: NativeShareReady) => void
  let rejectReady!: (error: unknown) => void
  const readyPromise = new Promise<NativeShareReady>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  // These promises can be rejected on paths where captureNativeScreen throws
  // before awaiting them. Keep those rejections handled.
  void readyPromise.catch(() => undefined)

  let resolveSocket!: () => void
  let rejectSocket!: (error: unknown) => void
  const socketPromise = new Promise<void>((resolve, reject) => {
    resolveSocket = resolve
    rejectSocket = reject
  })
  void socketPromise.catch(() => undefined)

  const previousHooks = window.__salaNative

  const clearTimers = () => {
    if (readyTimer !== null) {
      clearTimeout(readyTimer)
      readyTimer = null
    }
    if (socketTimer !== null) {
      clearTimeout(socketTimer)
      socketTimer = null
    }
  }

  const cleanup = (notifyEnded: boolean) => {
    if (disposed) return
    disposed = true
    clearTimers()

    if (socket) {
      socket.onopen = null
      socket.onmessage = null
      socket.onerror = null
      socket.onclose = null
      try {
        socket.close()
      } catch {
        // The socket may already be closed.
      }
      socket = null
    }

    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // ignore
        }
      }
      if (notifyEnded) {
        // Canvas capture tracks do not fire "ended" when stopped manually.
        // Notify the room so the share disappears from the UI when the
        // native service ends or reports an error.
        for (const track of stream.getVideoTracks()) {
          const dispatch = (track as MediaStreamTrack & {
            dispatchEvent?: (event: Event) => boolean
          }).dispatchEvent
          try {
            dispatch?.call(track, new Event('ended'))
          } catch {
            // ignore
          }
        }
      }
      cleanups.delete(stream)
    }

    if (canvas) {
      // Releasing the backing store also makes the capture track stop.
      canvas.width = 0
      canvas.height = 0
    }

    try {
      bridge.stopShare?.()
    } catch {
      // The native service may already have stopped.
    }

    // Keep the hooks installed until stopShare() returns: the native side may
    // synchronously call onEnded/onError while shutting down.
    if (window.__salaNative === hooks) {
      if (previousHooks) window.__salaNative = previousHooks
      else delete window.__salaNative
    }

    if (notifyEnded) options.onEnded?.()
  }

  const fail = (message: string) => {
    if (disposed) return
    if (!socketSettled) {
      socketSettled = true
      clearTimers()
      rejectSocket(new Error(message))
      return
    }
    options.onError?.(message)
    cleanup(true)
  }

  const end = () => {
    if (disposed) return
    if (!socketSettled) {
      socketSettled = true
      clearTimers()
      rejectSocket(new Error('A transmissão do celular foi encerrada.'))
    }
    cleanup(true)
  }

  const hooks: NativeShareHooks = {
    onReady(raw) {
      if (disposed || readySettled) return
      try {
        const ready = parseReady(raw)
        readySettled = true
        if (readyTimer !== null) {
          clearTimeout(readyTimer)
          readyTimer = null
        }
        resolveReady(ready)
      } catch (error) {
        readySettled = true
        if (readyTimer !== null) {
          clearTimeout(readyTimer)
          readyTimer = null
        }
        rejectReady(error)
      }
    },
    onError(message) {
      if (disposed) return
      if (!readySettled) {
        readySettled = true
        if (readyTimer !== null) {
          clearTimeout(readyTimer)
          readyTimer = null
        }
        rejectReady(new Error(message || 'O celular não conseguiu iniciar a transmissão.'))
        return
      }
      fail(message || 'A transmissão do celular encontrou um erro.')
    },
    onEnded() {
      if (disposed) return
      if (!readySettled) {
        readySettled = true
        if (readyTimer !== null) {
          clearTimeout(readyTimer)
          readyTimer = null
        }
        rejectReady(new Error('A transmissão do celular terminou antes de começar.'))
        return
      }
      end()
    },
  }

  window.__salaNative = hooks
  readyTimer = setTimeout(() => {
    if (readySettled) return
    readySettled = true
    rejectReady(new Error('O celular demorou demais para responder. Tente de novo.'))
  }, timeoutMs)

  try {
    const result = bridge.startShare(normalizedQuality)
    if (result !== 'pending' && result !== 'ok') {
      throw new Error(`O celular recusou a transmissão (${String(result)}).`)
    }
  } catch (error) {
    cleanup(false)
    throw error
  }

  let ready: NativeShareReady
  try {
    ready = await readyPromise
  } catch (error) {
    cleanup(false)
    throw error
  }

  if (disposed) {
    throw new Error('A transmissão do celular foi encerrada.')
  }

  canvas = document.createElement('canvas')
  canvas.width = ready.width
  canvas.height = ready.height
  canvas.style.display = 'none'
  context = canvas.getContext('2d', { alpha: false, desynchronized: true })
  if (!context) {
    cleanup(false)
    throw new Error('Não foi possível preparar a tela do celular.')
  }

  const capture = (canvas as HTMLCanvasElement & {
    captureStream?: (frameRate?: number) => MediaStream
  }).captureStream
  if (typeof capture !== 'function') {
    cleanup(false)
    throw new Error('Este WebView não consegue transmitir a tela do celular.')
  }

  // frameRate=0 switches the canvas to manual capture. In manual mode the
  // track only produces a frame when requestFrame() is called, which keeps
  // working when the WebView is hidden/backgrounded and the compositor
  // throttles automatic canvas capture. Fall back to automatic capture only
  // if this WebView does not implement requestFrame().
  let captureStream = capture.call(canvas, 0)
  let videoTrack = captureStream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined
  const manualFrames = typeof videoTrack?.requestFrame === 'function'
  if (videoTrack && !manualFrames) {
    for (const track of captureStream.getTracks()) {
      try {
        track.stop()
      } catch {
        // ignore
      }
    }
    captureStream = capture.call(canvas, ready.fps)
    videoTrack = captureStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined
  }
  if (!videoTrack) {
    cleanup(false)
    throw new Error('O celular não forneceu uma faixa de vídeo.')
  }
  const requestFrame = () => {
    if (!manualFrames) return
    try {
      videoTrack?.requestFrame?.()
    } catch {
      // Best-effort: the next decoded frame can still be captured.
    }
  }

  const tracks: MediaStreamTrack[] = [videoTrack]
  if (options.audioTrack) tracks.push(options.audioTrack)
  try {
    stream = new MediaStream(tracks)
  } catch (error) {
    for (const track of tracks) {
      try {
        track.stop()
      } catch {
        // ignore
      }
    }
    cleanup(false)
    throw error
  }

  const drawFrame = async (source: Blob) => {
    if (disposed || drawing) return
    drawing = true
    let bitmap: ImageBitmap | null = null
    try {
      bitmap = await createBitmap(source)
      if (disposed || !context || !canvas) return
      const sourceWidth = bitmap.width || canvas.width
      const sourceHeight = bitmap.height || canvas.height
      const scale = Math.min(canvas.width / sourceWidth, canvas.height / sourceHeight)
      const drawWidth = Math.max(1, Math.round(sourceWidth * scale))
      const drawHeight = Math.max(1, Math.round(sourceHeight * scale))
      const x = Math.round((canvas.width - drawWidth) / 2)
      const y = Math.round((canvas.height - drawHeight) / 2)
      if (drawWidth !== canvas.width || drawHeight !== canvas.height) {
        context.fillStyle = '#000'
        context.fillRect(0, 0, canvas.width, canvas.height)
      }
      context.drawImage(bitmap, x, y, drawWidth, drawHeight)
      // Push the freshly drawn canvas into the capture track immediately.
      // This is the key difference from automatic capture: it does not depend
      // on the page being visible or on rAF/compositor ticks.
      requestFrame()
    } catch {
      // A corrupt frame is dropped; the next one can still be drawn.
    } finally {
      bitmap?.close()
      drawing = false
    }
  }

  const onMessage = (data: unknown) => {
    if (disposed) return
    if (typeof data === 'string') {
      try {
        const message = JSON.parse(data) as { type?: string; width?: number; height?: number; fps?: number }
        if (message.type === 'hello') {
          const width = Math.round(Number(message.width))
          const height = Math.round(Number(message.height))
          if (
            Number.isFinite(width) &&
            Number.isFinite(height) &&
            width > 0 &&
            height > 0 &&
            width <= MAX_CANVAS_SIDE &&
            height <= MAX_CANVAS_SIDE &&
            canvas
          ) {
            canvas.width = width
            canvas.height = height
          }
        }
      } catch {
        // Unknown text messages are ignored.
      }
      return
    }
    const source = frameSource(data)
    if (source) void drawFrame(source)
  }

  try {
    socket = new WebSocket(ready.wsUrl)
  } catch (error) {
    cleanup(false)
    throw error
  }

  socket.binaryType = 'arraybuffer'
  socket.onmessage = (event: MessageEvent) => onMessage(event.data)
  socket.onopen = () => {
    if (socketSettled || disposed) return
    socketSettled = true
    if (socketTimer !== null) {
      clearTimeout(socketTimer)
      socketTimer = null
    }
    resolveSocket()
  }
  socket.onerror = () => {
    fail('Não foi possível conectar à tela do celular.')
  }
  socket.onclose = (event: CloseEvent) => {
    if (disposed) return
    if (!socketSettled) {
      socketSettled = true
      if (socketTimer !== null) {
        clearTimeout(socketTimer)
        socketTimer = null
      }
      rejectSocket(new Error('A conexão com a tela do celular foi encerrada.'))
      return
    }
    if (event.code !== 1000 && event.code !== 1005) {
      fail('A conexão com a tela do celular foi encerrada.')
      return
    }
    end()
  }

  socketTimer = setTimeout(() => {
    if (socketSettled) return
    socketSettled = true
    rejectSocket(new Error('O celular não abriu a conexão de vídeo a tempo.'))
  }, SOCKET_TIMEOUT_MS)

  try {
    await socketPromise
  } catch (error) {
    cleanup(false)
    throw error
  }

  if (disposed || !stream) {
    cleanup(false)
    throw new Error('A transmissão do celular foi encerrada.')
  }

  const cleanupForStream = () => cleanup(false)
  cleanups.set(stream, cleanupForStream)
  return stream
}

/** Stops a native stream if it belongs to this adapter. Safe to call twice. */
export function releaseNativeShare(stream: MediaStream | null | undefined): void {
  if (!stream) return
  const cleanup = cleanups.get(stream)
  if (!cleanup) return
  cleanups.delete(stream)
  cleanup()
}
