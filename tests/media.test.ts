import { afterEach, describe, expect, it, vi } from 'vitest'
import { QUALITY_PRESETS } from '../src/config'
import {
  CaptureError,
  audioCaptureHint,
  buildDisplayMediaAttempts,
  captureScreen,
  describeCaptureError,
  hasAudioTrack,
} from '../src/lib/media'
import type { Quality } from '../src/types'

type FakeTrack = {
  kind: 'video' | 'audio'
  contentHint: string
  applyConstraints: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  getSettings: () => MediaTrackSettings
  addEventListener: ReturnType<typeof vi.fn>
}

type CaptureOptions = {
  video?: boolean | MediaTrackConstraints
  audio?: boolean | MediaTrackConstraints
  systemAudio?: 'include' | 'exclude'
  windowAudio?: 'exclude' | 'window' | 'system'
}

type GetDisplayMediaMock = {
  (...args: [] | [CaptureOptions]): Promise<MediaStream>
  mock: {
    calls: Array<[] | [CaptureOptions]>
  }
}

const preset = QUALITY_PRESETS['1080p']

function fakeTrack(kind: FakeTrack['kind']): FakeTrack {
  return {
    kind,
    contentHint: '',
    applyConstraints: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    getSettings: () => ({}),
    addEventListener: vi.fn(),
  }
}

function fakeStream(tracks: FakeTrack[] = [fakeTrack('video')]): MediaStream {
  const videoTracks = tracks.filter((track) => track.kind === 'video')
  const audioTracks = tracks.filter((track) => track.kind === 'audio')
  return {
    getVideoTracks: () => videoTracks,
    getAudioTracks: () => audioTracks,
    getTracks: () => tracks,
  } as unknown as MediaStream
}

function namedError(name: string, message = name): Error {
  const error = new Error(message)
  error.name = name
  return error
}

function stubGetDisplayMedia(
  implementation: (constraints?: CaptureOptions) => Promise<MediaStream>,
): GetDisplayMediaMock {
  const getDisplayMedia = vi.fn(implementation)
  vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia } })
  return getDisplayMedia as unknown as GetDisplayMediaMock
}

async function expectCaptureError(quality: Quality = '720p'): Promise<CaptureError> {
  try {
    await captureScreen(quality)
  } catch (error) {
    expect(error).toBeInstanceOf(CaptureError)
    return error as CaptureError
  }
  throw new Error('captureScreen deveria ter lançado um CaptureError')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('captureScreen', () => {
  it('pede áudio, Tela inteira e áudio do sistema na primeira tentativa', async () => {
    const getDisplayMedia = stubGetDisplayMedia(async () =>
      fakeStream([fakeTrack('video'), fakeTrack('audio')]),
    )

    const stream = await captureScreen('1080p')

    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
    const attempt = getDisplayMedia.mock.calls[0]?.[0]
    expect(attempt?.audio).toBe(true)
    expect(attempt?.systemAudio).toBe('include')
    expect(attempt?.windowAudio).toBe('system')
    expect(attempt?.video).toMatchObject({
      displaySurface: 'monitor',
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    })
    expect(stream.getVideoTracks()).toHaveLength(1)
  })

  it('repete com configuração simples quando a primeira tentativa é rejeitada com TypeError', async () => {
    const fallbackStream = fakeStream([fakeTrack('video')])
    const getDisplayMedia = stubGetDisplayMedia(
      vi
        .fn<(constraints?: CaptureOptions) => Promise<MediaStream>>()
        .mockRejectedValueOnce(new TypeError('constraints rejeitadas'))
        .mockResolvedValueOnce(fallbackStream),
    )

    const stream = await captureScreen('1080p')

    expect(stream).toBe(fallbackStream)
    expect(getDisplayMedia).toHaveBeenCalledTimes(2)
    expect(getDisplayMedia.mock.calls[1]?.[0]).toEqual({
      video: true,
      audio: true,
      systemAudio: 'include',
    })
  })

  it('chega à terceira tentativa, sem áudio, quando os recursos pedidos não são suportados', async () => {
    const fallbackStream = fakeStream([fakeTrack('video')])
    const getDisplayMedia = stubGetDisplayMedia(
      vi
        .fn<(constraints?: CaptureOptions) => Promise<MediaStream>>()
        .mockRejectedValueOnce(namedError('NotSupportedError'))
        .mockRejectedValueOnce(namedError('NotSupportedError'))
        .mockResolvedValueOnce(fallbackStream),
    )

    const stream = await captureScreen('720p')

    expect(stream).toBe(fallbackStream)
    expect(getDisplayMedia).toHaveBeenCalledTimes(3)
    expect(getDisplayMedia.mock.calls[2]?.[0]).toEqual({ video: true, audio: false })
  })

  it('não repete quando o usuário nega a permissão', async () => {
    const getDisplayMedia = stubGetDisplayMedia(async () => {
      throw namedError('NotAllowedError')
    })

    const error = await expectCaptureError()

    expect(error.kind).toBe('denied')
    expect(error.message).toContain('bloqueou o compartilhamento')
    expect(describeCaptureError(namedError('NotAllowedError'))).toContain(
      'bloqueou o compartilhamento de tela',
    )
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
  })

  it('traduz AbortError em cancelamento e não repete', async () => {
    const getDisplayMedia = stubGetDisplayMedia(async () => {
      throw namedError('AbortError')
    })

    const error = await expectCaptureError()

    expect(error.kind).toBe('cancelled')
    expect(error.message).toBe('Compartilhamento cancelado.')
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
  })

  it('para todas as tracks e falha quando o stream não traz vídeo', async () => {
    const firstAudio = fakeTrack('audio')
    const secondAudio = fakeTrack('audio')
    const getDisplayMedia = stubGetDisplayMedia(async () => fakeStream([firstAudio, secondAudio]))

    const error = await expectCaptureError()

    expect(error.kind).toBe('no-video')
    expect(error.message).toContain('não entregou vídeo')
    expect(firstAudio.stop).toHaveBeenCalledTimes(1)
    expect(secondAudio.stop).toHaveBeenCalledTimes(1)
    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
  })
})

describe('describeCaptureError', () => {
  it('expõe a causa crua, truncada, quando o erro é desconhecido', () => {
    const message = describeCaptureError(namedError('WeirdError', 'x'.repeat(400)))

    expect(message.startsWith('Falha interna na captura (WeirdError: xxx')).toBe(true)
    expect(message.length).toBeLessThanOrEqual('Falha interna na captura ()'.length + 140)
  })
})

describe('buildDisplayMediaAttempts', () => {
  it('monta três tentativas, terminando em vídeo sem áudio', () => {
    const attempts = buildDisplayMediaAttempts(preset)

    expect(attempts).toHaveLength(3)
    expect(attempts[0]).toMatchObject({
      audio: true,
      systemAudio: 'include',
      windowAudio: 'system',
      video: { displaySurface: 'monitor' },
    })
    expect(attempts[1]).toEqual({ video: true, audio: true, systemAudio: 'include' })
    expect(attempts[2]).toEqual({ video: true, audio: false })
  })
})

describe('áudio da captura', () => {
  it('detecta a presença da track de áudio', () => {
    expect(hasAudioTrack(fakeStream([fakeTrack('video')]))).toBe(false)
    expect(hasAudioTrack(fakeStream([fakeTrack('video'), fakeTrack('audio')]))).toBe(true)
  })

  it('devolve null com áudio e uma dica sem exigir navegador específico sem áudio', () => {
    expect(audioCaptureHint(fakeStream([fakeTrack('video'), fakeTrack('audio')]))).toBeNull()

    const hint = audioCaptureHint(fakeStream([fakeTrack('video')]))
    expect(hint).toContain('“Tela inteira”')
    expect(hint).toContain('“Compartilhar áudio do sistema”')
    expect(hint).not.toMatch(/Chrome|Edge|Brave|Opera|Firefox|Safari/)
  })
})
