import { afterEach, describe, expect, it, vi } from 'vitest'
import { QUALITY_PRESETS } from '../src/config'
import {
  CaptureError,
  audioCaptureHint,
  buildDisplayMediaAttempts,
  captureScreen,
  captureScreenDetailed,
  describeCaptureError,
  hasAudioTrack,
  type CaptureOptions,
} from '../src/lib/media'
import type { Quality } from '../src/types'

type DisplayConstraints = {
  video?: boolean | (MediaTrackConstraints & { displaySurface?: string })
  audio?: boolean | (MediaTrackConstraints & { restrictOwnAudio?: boolean })
  systemAudio?: 'include' | 'exclude'
  windowAudio?: 'exclude' | 'window' | 'system'
  selfBrowserSurface?: 'include' | 'exclude'
  monitorTypeSurfaces?: 'include' | 'exclude'
}

type FakeTrack = {
  kind: 'video' | 'audio'
  contentHint: string
  applyConstraints: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  getSettings: () => MediaTrackSettings
  addEventListener: ReturnType<typeof vi.fn>
}

type MediaStub = {
  getDisplayMedia?: (constraints?: DisplayConstraints) => Promise<MediaStream>
  getUserMedia?: (constraints?: MediaStreamConstraints) => Promise<MediaStream>
}

const preset = QUALITY_PRESETS['1080p']

function fakeTrack(
  kind: FakeTrack['kind'],
  settings: Record<string, unknown> = {},
): FakeTrack {
  return {
    kind,
    contentHint: '',
    applyConstraints: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    getSettings: () => settings as MediaTrackSettings,
    addEventListener: vi.fn(),
  }
}

function fakeStream(tracks: FakeTrack[] = [fakeTrack('video')]): MediaStream {
  const list = [...tracks]
  return {
    getVideoTracks: () => list.filter((track) => track.kind === 'video'),
    getAudioTracks: () => list.filter((track) => track.kind === 'audio'),
    getTracks: () => [...list],
    addTrack: (track: FakeTrack) => {
      list.push(track)
    },
    removeTrack: (track: FakeTrack) => {
      const index = list.indexOf(track)
      if (index >= 0) list.splice(index, 1)
    },
  } as unknown as MediaStream
}

function namedError(name: string, message = name): Error {
  const error = new Error(message)
  error.name = name
  return error
}

function stubMediaDevices(stub: MediaStub = {}) {
  const mediaDevices = {
    getDisplayMedia: vi.fn(
      stub.getDisplayMedia ?? (async (_constraints?: DisplayConstraints) => fakeStream()),
    ),
    getUserMedia: vi.fn(
      stub.getUserMedia ?? (async (_constraints?: MediaStreamConstraints) => fakeStream()),
    ),
  }
  vi.stubGlobal('navigator', { mediaDevices })
  return mediaDevices
}

async function expectCaptureError(
  quality: Quality = '720p',
  options: CaptureOptions = { mode: 'system' },
): Promise<CaptureError> {
  try {
    await captureScreenDetailed(quality, options)
  } catch (error) {
    expect(error).toBeInstanceOf(CaptureError)
    return error as CaptureError
  }
  throw new Error('captureScreenDetailed deveria ter lançado um CaptureError')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('captura nativa sem instalação', () => {
  it('nunca chama getUserMedia em nenhum modo de compartilhamento', async () => {
    for (const mode of ['window', 'tab', 'system'] as const) {
      const media = stubMediaDevices({
        getDisplayMedia: async () =>
          fakeStream([fakeTrack('video'), fakeTrack('audio')]),
      })

      await captureScreenDetailed('1080p', { mode })

      expect(media.getUserMedia).not.toHaveBeenCalled()
      vi.unstubAllGlobals()
    }
  })

  it('não expõe mais opção de dispositivo de áudio', () => {
    const attempts = [
      ...buildDisplayMediaAttempts(preset, 'window'),
      ...buildDisplayMediaAttempts(preset, 'tab'),
      ...buildDisplayMediaAttempts(preset, 'system'),
    ]

    for (const attempt of attempts) {
      expect(attempt).not.toHaveProperty('audioDeviceId')
      expect(attempt).not.toHaveProperty('deviceId')
    }
  })
})

describe('janela do app com áudio nativo', () => {
  it('pede o áudio do PC junto com o vídeo da janela', async () => {
    const audio = fakeTrack('audio')
    const media = stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'window' }), audio]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'window' })

    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1)
    const attempt = media.getDisplayMedia.mock.calls[0]?.[0] as DisplayConstraints
    expect(attempt.audio).toEqual({ restrictOwnAudio: true })
    expect(attempt.systemAudio).toBe('include')
    expect(attempt.windowAudio).toBe('system')
    expect(attempt.video).toMatchObject({
      displaySurface: 'window',
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    })
    expect(result.audioSource).toBe('system')
    expect(result.displaySurface).toBe('window')
    expect(result.notice).toBeNull()
    expect(result.stream.getAudioTracks()).toEqual([audio])
    expect(audio.stop).not.toHaveBeenCalled()
    expect(media.getUserMedia).not.toHaveBeenCalled()
  })

  it('avisa sem abrir microfone quando o seletor não entrega áudio', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => fakeStream([fakeTrack('video', { displaySurface: 'window' })]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'window' })

    expect(result.audioSource).toBe('none')
    expect(result.notice).toContain('áudio do sistema')
    expect(result.notice).toMatch(/não usa microfone/i)
    expect(media.getUserMedia).not.toHaveBeenCalled()
  })

  it('mantém o rótulo de aba quando o usuário escolhe uma aba no modo janela', async () => {
    stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'browser' }), fakeTrack('audio')]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'window' })

    expect(result.displaySurface).toBe('browser')
    expect(result.audioSource).toBe('tab')
    expect(result.notice).toBeNull()
  })

  it('repete com uma configuração simples quando os hints são rejeitados', async () => {
    const fallbackStream = fakeStream([fakeTrack('video')])
    const media = stubMediaDevices({
      getDisplayMedia: vi
        .fn<(constraints?: DisplayConstraints) => Promise<MediaStream>>()
        .mockRejectedValueOnce(new TypeError('constraints rejeitadas'))
        .mockResolvedValueOnce(fallbackStream),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'window' })

    expect(result.stream).toBe(fallbackStream)
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(2)
    expect(media.getDisplayMedia.mock.calls[1]?.[0]).toMatchObject({
      video: true,
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
      windowAudio: 'system',
    })
  })
})

describe('aba isolada', () => {
  it('entrega apenas o som da aba', async () => {
    const audio = fakeTrack('audio')
    stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'browser' }), audio]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'tab' })

    expect(result.audioSource).toBe('tab')
    expect(result.displaySurface).toBe('browser')
    expect(result.notice).toBeNull()
    expect(result.stream.getAudioTracks()).toHaveLength(1)
  })

  it('desliga o áudio quando o usuário escolhe a tela inteira', async () => {
    const audio = fakeTrack('audio')
    stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'monitor' }), audio]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'tab' })

    expect(result.audioSource).toBe('none')
    expect(result.stream.getAudioTracks()).toHaveLength(0)
    expect(audio.stop).toHaveBeenCalledTimes(1)
    expect(result.notice).toContain('tela inteira')
  })

  it('desliga o áudio quando o usuário escolhe uma janela', async () => {
    const audio = fakeTrack('audio')
    stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'window' }), audio]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'tab' })

    expect(result.audioSource).toBe('none')
    expect(result.stream.getAudioTracks()).toHaveLength(0)
    expect(audio.stop).toHaveBeenCalledTimes(1)
    expect(result.notice).toContain('aba do player')
  })
})

describe('tela inteira', () => {
  it('pede áudio, tela inteira e áudio do sistema na primeira tentativa', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => fakeStream([fakeTrack('video'), fakeTrack('audio')]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'system' })

    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1)
    const attempt = media.getDisplayMedia.mock.calls[0]?.[0] as DisplayConstraints
    expect(attempt.audio).toEqual({ restrictOwnAudio: true })
    expect(attempt.systemAudio).toBe('include')
    expect(attempt.windowAudio).toBe('system')
    expect(attempt.video).toMatchObject({
      displaySurface: 'monitor',
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    })
    expect(result.audioSource).toBe('system')
    expect(result.notice).toBeNull()
  })

  it('chega à terceira tentativa, sem áudio, quando os recursos não são suportados', async () => {
    const fallbackStream = fakeStream([fakeTrack('video')])
    const media = stubMediaDevices({
      getDisplayMedia: vi
        .fn<(constraints?: DisplayConstraints) => Promise<MediaStream>>()
        .mockRejectedValueOnce(namedError('NotSupportedError'))
        .mockRejectedValueOnce(namedError('NotSupportedError'))
        .mockResolvedValueOnce(fallbackStream),
    })

    const result = await captureScreenDetailed('720p', { mode: 'system' })

    expect(result.stream).toBe(fallbackStream)
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(3)
    expect(media.getDisplayMedia.mock.calls[2]?.[0]).toEqual({ video: true, audio: false })
    expect(result.audioSource).toBe('none')
    expect(result.notice).toContain('tela inteira')
  })
})

describe('erros de captura', () => {
  it('não repete quando o usuário nega a permissão', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => {
        throw namedError('NotAllowedError')
      },
    })

    const error = await expectCaptureError()

    expect(error.kind).toBe('denied')
    expect(error.message).toContain('bloqueou a captura')
    expect(describeCaptureError(namedError('NotAllowedError'))).toContain('bloqueou a captura')
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1)
  })

  it('traduz AbortError em cancelamento e não repete', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => {
        throw namedError('AbortError')
      },
    })

    const error = await expectCaptureError()

    expect(error.kind).toBe('cancelled')
    expect(error.message).toBe('Compartilhamento cancelado.')
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1)
  })

  it('não cita cabo virtual nas mensagens de erro', () => {
    for (const name of ['OverconstrainedError', 'NotFoundError', 'NotReadableError']) {
      expect(describeCaptureError(namedError(name))).not.toMatch(/cabo|CABLE/i)
    }
  })

  it('para todas as tracks e falha quando o stream não traz vídeo', async () => {
    const firstAudio = fakeTrack('audio')
    const secondAudio = fakeTrack('audio')
    stubMediaDevices({
      getDisplayMedia: async () => fakeStream([firstAudio, secondAudio]),
    })

    const error = await expectCaptureError()

    expect(error.kind).toBe('no-video')
    expect(error.message).toContain('não entregou vídeo')
    expect(firstAudio.stop).toHaveBeenCalledTimes(1)
    expect(secondAudio.stop).toHaveBeenCalledTimes(1)
  })
})

describe('describeCaptureError', () => {
  it('expõe a causa crua, truncada, quando o erro é desconhecido', () => {
    const message = describeCaptureError(namedError('WeirdError', 'x'.repeat(400)))

    expect(message.startsWith('Falha interna na captura (WeirdError: xxx')).toBe(true)
    expect(message.length).toBeLessThanOrEqual('Falha interna na captura ()'.length + 140)
  })

  it('mostra a causa de um Error comum', () => {
    expect(describeCaptureError(new Error('boom'))).toBe('Falha interna na captura (Error: boom)')
  })
})

describe('diagnóstico de captura', () => {
  it('reporta a falha de captureScreenDetailed uma única vez ao app desktop', async () => {
    stubMediaDevices({
      getDisplayMedia: async () => {
        throw namedError('WeirdError', 'boom')
      },
    })
    const captureError = vi.fn()
    ;(globalThis as { __sala16DiagBridge?: unknown }).__sala16DiagBridge = { captureError }
    try {
      await expect(captureScreenDetailed('720p', { mode: 'system' })).rejects.toBeInstanceOf(
        CaptureError,
      )
      expect(captureError).toHaveBeenCalledTimes(1)
      expect(captureError.mock.calls[0]?.[0]).toContain('boom')
    } finally {
      delete (globalThis as { __sala16DiagBridge?: unknown }).__sala16DiagBridge
    }
  })
})

describe('buildDisplayMediaAttempts', () => {
  it('modo tela inteira monta três tentativas, terminando em vídeo sem áudio', () => {
    const attempts = buildDisplayMediaAttempts(preset, 'system')

    expect(attempts).toHaveLength(3)
    expect(attempts[0]).toMatchObject({
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
      windowAudio: 'system',
      video: { displaySurface: 'monitor' },
    })
    expect(attempts[1]).toEqual({
      video: true,
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
    })
    expect(attempts[2]).toEqual({ video: true, audio: false })
  })

  it('modo aba pede só áudio de aba e nunca áudio do sistema', () => {
    const attempts = buildDisplayMediaAttempts(preset, 'tab')

    expect(attempts[0]).toMatchObject({
      audio: true,
      systemAudio: 'exclude',
      windowAudio: 'exclude',
      selfBrowserSurface: 'exclude',
      monitorTypeSurfaces: 'exclude',
      video: { displaySurface: 'browser' },
    })
    expect(attempts[1]).toMatchObject({
      audio: true,
      systemAudio: 'exclude',
      windowAudio: 'exclude',
    })
    expect(attempts[2]).toEqual({
      video: true,
      audio: false,
      monitorTypeSurfaces: 'exclude',
    })
    for (const attempt of attempts) {
      expect(attempt.systemAudio).not.toBe('include')
    }
  })

  it('modo janela pede áudio do PC e cai para vídeo sem áudio', () => {
    const attempts = buildDisplayMediaAttempts(preset, 'window')

    expect(attempts).toHaveLength(4)
    expect(attempts[0]).toMatchObject({
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
      windowAudio: 'system',
      video: { displaySurface: 'window' },
    })
    expect(attempts[1]).toMatchObject({
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
      windowAudio: 'system',
    })
    expect(attempts[2]).toMatchObject({
      audio: { restrictOwnAudio: true },
      systemAudio: 'include',
    })
    expect(attempts[3]).toEqual({ video: true, audio: false })
    for (const attempt of attempts) {
      // A BCD só aceita exclude/system em windowAudio; 'window' não é suportado.
      expect(attempt.windowAudio).not.toBe('window')
    }
  })
})

describe('áudio da captura', () => {
  it('detecta a presença da track de áudio', () => {
    expect(hasAudioTrack(fakeStream([fakeTrack('video')]))).toBe(false)
    expect(hasAudioTrack(fakeStream([fakeTrack('video'), fakeTrack('audio')]))).toBe(true)
  })

  it('explica cada modo sem citar cabo, microfone como fonte ou navegador específico', () => {
    const silent = fakeStream([fakeTrack('video')])
    expect(audioCaptureHint(fakeStream([fakeTrack('video'), fakeTrack('audio')]), 'system')).toBeNull()

    expect(audioCaptureHint(silent, 'window')).toContain('áudio do sistema')
    expect(audioCaptureHint(silent, 'tab')).toContain('Compartilhar áudio da aba')
    expect(audioCaptureHint(silent, 'system')).toContain('tela inteira')
    for (const mode of ['window', 'tab', 'system'] as const) {
      expect(audioCaptureHint(silent, mode)).not.toMatch(/cabo|CABLE|Chrome|Edge|Brave|Opera|Firefox|Safari/i)
    }
  })
})

describe('captureScreen', () => {
  it('continua devolvendo só o stream para chamadores antigos', async () => {
    const stream = fakeStream([fakeTrack('video'), fakeTrack('audio')])
    stubMediaDevices({ getDisplayMedia: async () => stream })

    await expect(captureScreen('720p')).resolves.toBe(stream)
  })
})
