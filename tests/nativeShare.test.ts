import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureScreen, screenCaptureSupported, stopStream } from '../src/lib/media'
import { captureNativeScreen, nativeShareSupported } from '../src/lib/nativeShare'

class FakeTrack {
  kind: 'video' | 'audio'
  stopped = false
  readyState = 'live'
  contentHint = ''
  stop = vi.fn(() => {
    this.stopped = true
    this.readyState = 'ended'
  })
  getSettings = vi.fn(() => ({ width: 1280, height: 720, frameRate: 60 }))
  applyConstraints = vi.fn().mockResolvedValue(undefined)
  addEventListener = vi.fn()
  dispatchEvent = vi.fn(() => true)
  requestFrame = vi.fn()

  constructor(kind: 'video' | 'audio') {
    this.kind = kind
  }
}

class FakeMediaStream {
  tracks: FakeTrack[]

  constructor(tracks: FakeTrack[] = []) {
    this.tracks = [...tracks]
  }

  getTracks() {
    return this.tracks
  }

  getVideoTracks() {
    return this.tracks.filter((track) => track.kind === 'video')
  }

  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === 'audio')
  }

  addTrack(track: FakeTrack) {
    this.tracks.push(track)
  }
}

class FakeWebSocket {
  static instances: FakeWebSocket[] = []

  url: string
  binaryType = 'blob'
  readyState = 0
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  close = vi.fn(() => {
    this.readyState = 3
  })

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  open() {
    this.readyState = 1
    this.onopen?.(new Event('open'))
  }

  message(data: unknown) {
    this.onmessage?.({ data } as MessageEvent)
  }
}

function makeCanvas() {
  const track = new FakeTrack('video')
  const capture = new FakeMediaStream([track])
  const context = {
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  }
  const canvas = {
    width: 0,
    height: 0,
    style: { display: '' },
    getContext: vi.fn(() => context),
    captureStream: vi.fn(() => capture),
  }
  return { canvas, context, track, capture }
}

function installBridge(result: 'pending' | 'ok' = 'pending') {
  const bridge = {
    isAvailable: vi.fn(() => true),
    startShare: vi.fn(() => result),
    stopShare: vi.fn(),
  }
  ;(globalThis as unknown as { SalaAndroid: typeof bridge }).SalaAndroid = bridge
  return bridge
}

function installBrowserMocks(canvas: ReturnType<typeof makeCanvas>['canvas']) {
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: vi.fn(() => canvas) })
  vi.stubGlobal('MediaStream', FakeMediaStream)
  vi.stubGlobal('WebSocket', FakeWebSocket)
}

function readyPayload(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    wsUrl: 'ws://127.0.0.1:8765/screen',
    width: 1280,
    height: 720,
    fps: 60,
    ...overrides,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete (globalThis as unknown as { SalaAndroid?: unknown }).SalaAndroid
  delete (globalThis as unknown as { __salaNative?: unknown }).__salaNative
  FakeWebSocket.instances = []
})

describe('native Android screen share adapter', () => {
  it('detects the bridge only when the native shell exposes it', () => {
    vi.stubGlobal('window', globalThis)
    expect(nativeShareSupported()).toBe(false)
    expect(screenCaptureSupported()).toBe(false)

    installBridge()
    expect(nativeShareSupported()).toBe(true)
    expect(screenCaptureSupported()).toBe(true)
  })

  it('returns a MediaStream with a video track and draws incoming frames', async () => {
    const bridge = installBridge()
    const { canvas, context, track } = makeCanvas()
    installBrowserMocks(canvas)
    const bitmap = { width: 1280, height: 720, close: vi.fn() }
    const createBitmap = vi.fn().mockResolvedValue(bitmap)
    vi.stubGlobal('createImageBitmap', createBitmap)

    const pending = captureScreen('1080p')
    expect(bridge.startShare).toHaveBeenCalledWith('1080p')

    // The bridge installs its hooks before calling startShare, so onReady can
    // arrive synchronously or later. Here it arrives after startShare returns.
    const hooks = (globalThis as unknown as { __salaNative: { onReady: (json: string) => void } })
      .__salaNative
    hooks.onReady(readyPayload())

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const socket = FakeWebSocket.instances[0]
    expect(socket.url).toBe('ws://127.0.0.1:8765/screen')
    expect(socket.binaryType).toBe('arraybuffer')
    socket.open()

    const stream = await pending
    expect(stream).toBeInstanceOf(FakeMediaStream)
    expect(stream.getVideoTracks()).toHaveLength(1)
    expect(stream.getVideoTracks()[0]).toBe(track)
    expect(canvas.width).toBe(1280)
    expect(canvas.height).toBe(720)
    // 0 = manual capture: frames are produced by requestFrame(), not by the
    // compositor, so a hidden/backgrounded WebView keeps emitting frames.
    expect(canvas.captureStream).toHaveBeenCalledWith(0)

    socket.message(new ArrayBuffer(8))
    await vi.waitFor(() => expect(createBitmap).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(context.drawImage).toHaveBeenCalledTimes(1))
    expect(createBitmap.mock.calls[0][0]).toBeInstanceOf(Blob)
    expect(track.requestFrame).toHaveBeenCalled()
    expect(bitmap.close).toHaveBeenCalled()

    stopStream(stream)
    expect(bridge.stopShare).toHaveBeenCalledTimes(1)
    expect(track.stop).toHaveBeenCalled()
    expect(canvas.width).toBe(0)
    expect(canvas.height).toBe(0)
    expect(
      (globalThis as unknown as { __salaNative?: unknown }).__salaNative,
    ).toBeUndefined()
  })

  it('falls back to automatic capture when requestFrame is unavailable', async () => {
    installBridge()
    const { canvas, track } = makeCanvas()
    // Older WebViews expose captureStream(frameRate) but not manual frames.
    Reflect.deleteProperty(track, 'requestFrame')
    installBrowserMocks(canvas)
    const bitmap = { width: 1280, height: 720, close: vi.fn() }
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))

    const pending = captureScreen('720p')
    const hooks = (globalThis as unknown as { __salaNative: { onReady: (json: string) => void } })
      .__salaNative
    hooks.onReady(readyPayload())

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    FakeWebSocket.instances[0].open()
    const stream = await pending

    expect(stream.getVideoTracks()).toHaveLength(1)
    expect(canvas.captureStream).toHaveBeenNthCalledWith(1, 0)
    expect(canvas.captureStream).toHaveBeenNthCalledWith(2, 60)
  })

  it('drops a frame while the previous frame is still being drawn', async () => {
    installBridge()
    const { canvas, context } = makeCanvas()
    installBrowserMocks(canvas)

    const resolvers: Array<(bitmap: { width: number; height: number; close: () => void }) => void> = []
    const createBitmap = vi.fn(
      () =>
        new Promise<{ width: number; height: number; close: () => void }>((resolve) => {
          resolvers.push(resolve)
        }),
    )
    vi.stubGlobal('createImageBitmap', createBitmap)

    const pending = captureScreen('720p')
    ;(globalThis as unknown as { __salaNative: { onReady: (json: string) => void } }).__salaNative
      .onReady(readyPayload({ width: 960, height: 540, fps: 30 }))
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const socket = FakeWebSocket.instances[0]
    socket.open()
    const stream = await pending

    socket.message(new ArrayBuffer(4))
    socket.message(new ArrayBuffer(4))
    expect(createBitmap).toHaveBeenCalledTimes(1)

    resolvers[0]({ width: 960, height: 540, close: vi.fn() })
    await vi.waitFor(() => expect(context.drawImage).toHaveBeenCalledTimes(1))

    socket.message(new ArrayBuffer(4))
    expect(createBitmap).toHaveBeenCalledTimes(2)
    resolvers[1]({ width: 960, height: 540, close: vi.fn() })
    await vi.waitFor(() => expect(context.drawImage).toHaveBeenCalledTimes(2))

    stopStream(stream)
  })

  it('runs the native ended/error callbacks and notifies the room track', async () => {
    const bridge = installBridge()
    const { canvas, track } = makeCanvas()
    installBrowserMocks(canvas)
    vi.stubGlobal('createImageBitmap', vi.fn())
    const onEnded = vi.fn()
    const onError = vi.fn()

    const pending = captureNativeScreen('720p', { onEnded, onError })
    const hooks = (globalThis as unknown as {
      __salaNative: { onReady: (json: string) => void; onEnded: () => void }
    }).__salaNative
    hooks.onReady(readyPayload())
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    FakeWebSocket.instances[0].open()
    const stream = await pending

    hooks.onEnded()
    expect(onEnded).toHaveBeenCalledTimes(1)
    expect(onError).not.toHaveBeenCalled()
    expect(track.stop).toHaveBeenCalled()
    expect(track.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'ended' }))
    expect(bridge.stopShare).toHaveBeenCalledTimes(1)
    expect(stream.getVideoTracks()[0].readyState).toBe('ended')
  })

  it('aborts cleanly if the native shell ends while the socket is connecting', async () => {
    installBridge()
    const { canvas } = makeCanvas()
    installBrowserMocks(canvas)
    vi.stubGlobal('createImageBitmap', vi.fn())

    const pending = captureNativeScreen('720p')
    const hooks = (globalThis as unknown as {
      __salaNative: { onReady: (json: string) => void; onEnded: () => void }
    }).__salaNative
    hooks.onReady(readyPayload())
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))

    hooks.onEnded()
    await expect(pending).rejects.toThrow('encerrada')
  })

  it('keeps the desktop getDisplayMedia path untouched', async () => {
    const desktopTrack = new FakeTrack('video')
    const desktopStream = new FakeMediaStream([desktopTrack])
    const getDisplayMedia = vi.fn().mockResolvedValue(desktopStream)
    vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia } })
    vi.stubGlobal('MediaStream', FakeMediaStream)

    expect(nativeShareSupported()).toBe(false)
    expect(screenCaptureSupported()).toBe(true)

    const stream = await captureScreen('720p')
    expect(stream).toBe(desktopStream)
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
    expect(getDisplayMedia).toHaveBeenCalledWith({
      video: {
        displaySurface: 'monitor',
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 60, max: 60 },
      },
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
      windowAudio: 'system',
    })
    expect(desktopTrack.applyConstraints).toHaveBeenCalledWith({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60, max: 60 },
    })

    stopStream(stream)
    expect(desktopTrack.stop).toHaveBeenCalledTimes(1)
  })
})
