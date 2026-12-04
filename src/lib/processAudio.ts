/**
 * Process-audio capture for the desktop shell. The bridge is injected by
 * `src/preload/page.cjs`; on a normal browser it is absent and every call here
 * is inert. MediaStream never crosses the bridge: the page receives raw PCM
 * and builds its own track from an AudioWorklet.
 */

type StartResult = { ok: boolean; reason?: string; message?: string }

type ProcessAudioBridge = {
  start: () => Promise<StartResult>
  stop: () => Promise<unknown>
  onPcm: (callback: (data: ArrayBuffer) => void) => () => void
  onError: (callback: (message: string) => void) => () => void
  onEnded: (callback: (detail: unknown) => void) => () => void
  onWarning: (callback: (detail: { message?: string }) => void) => () => void
}

declare global {
  interface Window {
    __sala16AudioBridge?: ProcessAudioBridge
  }
}

const WORKLET_PATH = './__sala16/process-audio-worklet.js'
const FIRST_CHUNK_TIMEOUT_MS = 1500

const sessions = new WeakMap<MediaStream, { stop: () => void }>()

/** Stops the helper when the app stops the shared stream. */
export function releaseProcessAudio(stream: MediaStream) {
  const session = sessions.get(stream)
  if (!session) return
  sessions.delete(stream)
  session.stop()
}

export async function installProcessAudio(stream: MediaStream): Promise<MediaStream> {
  // Tests and SSR run without a DOM; the desktop bridge only exists in the app.
  if (typeof window === 'undefined') return stream
  const bridge = window.__sala16AudioBridge
  if (!bridge || stream.getAudioTracks().length === 0) return stream

  const context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
  const unsubscribes: Array<() => void> = []
  let node: AudioWorkletNode | null = null
  let started = false
  let firstTimer: ReturnType<typeof setTimeout> | undefined

  const cleanup = () => {
    if (firstTimer) clearTimeout(firstTimer)
    for (const unsubscribe of unsubscribes) unsubscribe()
    unsubscribes.length = 0
    try {
      node?.disconnect()
    } catch {
      // already disconnected
    }
    void context.close().catch(() => undefined)
    if (started) {
      started = false
      void bridge.stop().catch(() => undefined)
    }
  }

  try {
    await context.audioWorklet.addModule(new URL(WORKLET_PATH, location.href).href)
    node = new AudioWorkletNode(context, 'sala16-pcm', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    const destination = context.createMediaStreamDestination()
    node.connect(destination)
    await context.resume()

    let firstPcmAt: number | null = null
    node.port.onmessage = (event) => {
      const data = event.data as { stats?: Record<string, number>; firstNonSilent?: number }
      if (data.firstNonSilent != null && firstPcmAt !== null) {
        console.debug('[sala16-audio] latência do worklet (ms):', Math.round((data.firstNonSilent - firstPcmAt) * 1000))
      } else if (data.stats) {
        console.debug('[sala16-audio] worklet stats:', JSON.stringify(data.stats))
      }
    }

    let settleFirst: ((ok: boolean) => void) | null = null
    const firstChunk = new Promise<boolean>((resolve) => {
      settleFirst = resolve
    })
    const settle = (ok: boolean) => {
      const resolve = settleFirst
      settleFirst = null
      resolve?.(ok)
    }

    unsubscribes.push(
      bridge.onPcm((data) => {
        if (firstPcmAt === null) firstPcmAt = context.currentTime
        node?.port.postMessage({ pcm: data }, [data])
        settle(true)
      }),
    )
    unsubscribes.push(
      bridge.onError((message) => {
        console.warn('[sala16-audio]', message)
        settle(false)
      }),
    )
    unsubscribes.push(
      bridge.onWarning((detail) => {
        console.warn('[sala16-audio]', detail?.message ?? 'captura por processo indisponível')
      }),
    )
    const timer = setTimeout(() => settle(false), FIRST_CHUNK_TIMEOUT_MS)
    firstTimer = timer

    const result = await bridge.start()
    if (!result.ok) {
      // A screen has no single process; the picker's loopback is the intended audio.
      if (result.reason === 'not-a-window') {
        console.debug('[sala16-audio] fonte de tela: áudio do sistema')
        cleanup()
        return stream
      }
      throw new Error(result.message ?? result.reason ?? 'audio-start-failed')
    }
    started = true

    const ok = await firstChunk
    clearTimeout(timer)
    if (!ok) throw new Error('no-pcm')

    const track = destination.stream.getAudioTracks()[0]
    if (!track) throw new Error('no-destination-track')
    for (const original of stream.getAudioTracks()) {
      stream.removeTrack(original)
      original.stop()
    }
    stream.addTrack(track)

    unsubscribes.push(
      bridge.onEnded(() => {
        console.warn('[sala16-audio] captura por processo terminou; o compartilhamento segue sem áudio do app')
      }),
    )
    sessions.set(stream, { stop: cleanup })
    setTimeout(() => {
      try {
        node?.port.postMessage({ ping: true })
      } catch {
        // node already gone
      }
    }, 2500)
    return stream
  } catch (error) {
    // The picker already requested the system loopback, so the original stream
    // keeps working; never leave the room silent.
    console.warn('[sala16-audio] fallback para o áudio do sistema:', error)
    cleanup()
    return stream
  }
}
