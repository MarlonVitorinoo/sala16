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
  isVirtualCableLabel,
  listAudioInputs,
  requestAudioDeviceAccess,
  type CaptureOptions,
} from '../src/lib/media'
import type { Quality } from '../src/types'

type DisplayConstraints = {
  video?: boolean | (MediaTrackConstraints & { displaySurface?: string })
  audio?: boolean | MediaTrackConstraints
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
  enumerateDevices?: () => Promise<MediaDeviceInfo[]>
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
      stub.getUserMedia ??
        (async (_constraints?: MediaStreamConstraints) => fakeStream([fakeTrack('audio')])),
    ),
    enumerateDevices: vi.fn(stub.enumerateDevices ?? (async () => [] as MediaDeviceInfo[])),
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

describe('captureScreenDetailed — modo sistema', () => {
  it('pede áudio, tela inteira e áudio do sistema na primeira tentativa', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => fakeStream([fakeTrack('video'), fakeTrack('audio')]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'system' })

    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1)
    const attempt = media.getDisplayMedia.mock.calls[0]?.[0] as DisplayConstraints
    expect(attempt.audio).toBe(true)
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
    expect(result.stream.getVideoTracks()).toHaveLength(1)
  })

  it('repete com configuração simples quando a primeira tentativa falha com TypeError', async () => {
    const fallbackStream = fakeStream([fakeTrack('video')])
    const media = stubMediaDevices({
      getDisplayMedia: vi
        .fn<(constraints?: DisplayConstraints) => Promise<MediaStream>>()
        .mockRejectedValueOnce(new TypeError('constraints rejeitadas'))
        .mockResolvedValueOnce(fallbackStream),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'system' })

    expect(result.stream).toBe(fallbackStream)
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(2)
    expect(media.getDisplayMedia.mock.calls[1]?.[0]).toEqual({
      video: true,
      audio: true,
      systemAudio: 'include',
    })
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

describe('modos isolados', () => {
  it('aba com áudio entrega apenas o som da aba', async () => {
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

  it('aba nunca transmite áudio quando o usuário escolhe a tela inteira', async () => {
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

  it('janela descarta qualquer áudio que o navegador entregar por engano', async () => {
    const audio = fakeTrack('audio')
    stubMediaDevices({
      getDisplayMedia: async () =>
        fakeStream([fakeTrack('video', { displaySurface: 'window' }), audio]),
    })

    const result = await captureScreenDetailed('1080p', { mode: 'window' })

    expect(result.audioSource).toBe('none')
    expect(result.stream.getAudioTracks()).toHaveLength(0)
    expect(audio.stop).toHaveBeenCalledTimes(1)
    expect(result.notice).toContain('cabo')
  })
})

describe('cabo virtual', () => {
  it('exige o dispositivo antes de abrir o seletor de tela', async () => {
    const media = stubMediaDevices()

    const error = await expectCaptureError('1080p', { mode: 'cable' })

    expect(error.kind).toBe('device')
    expect(media.getDisplayMedia).not.toHaveBeenCalled()
    expect(media.getUserMedia).not.toHaveBeenCalled()
  })

  it('captura a janela só com vídeo e anexa o cabo escolhido', async () => {
    const cableTrack = fakeTrack('audio')
    const videoTrack = fakeTrack('video', { displaySurface: 'window' })
    const media = stubMediaDevices({
      getDisplayMedia: async () => fakeStream([videoTrack]),
      getUserMedia: async () => fakeStream([cableTrack]),
    })

    const result = await captureScreenDetailed('1080p', {
      mode: 'cable',
      audioDeviceId: 'cable-device',
    })

    const attempt = media.getDisplayMedia.mock.calls[0]?.[0] as DisplayConstraints
    expect(attempt.audio).toBe(false)
    expect(attempt.systemAudio).toBeUndefined()
    expect(media.getUserMedia).toHaveBeenCalledTimes(1)
    const audioConstraints = media.getUserMedia.mock.calls[0]?.[0] as MediaStreamConstraints
    expect(audioConstraints.video).toBe(false)
    expect(audioConstraints.audio).toMatchObject({
      deviceId: { exact: 'cable-device' },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
    expect(result.audioSource).toBe('cable')
    expect(result.notice).toBeNull()
    expect(result.stream.getAudioTracks()).toEqual([cableTrack])
  })

  it('fecha a captura de vídeo quando o cabo não abre', async () => {
    const videoTrack = fakeTrack('video', { displaySurface: 'window' })
    stubMediaDevices({
      getDisplayMedia: async () => fakeStream([videoTrack]),
      getUserMedia: async () => {
        throw namedError('NotReadableError')
      },
    })

    const error = await expectCaptureError('1080p', {
      mode: 'cable',
      audioDeviceId: 'cable-device',
    })

    expect(error.kind).toBe('device')
    expect(videoTrack.stop).toHaveBeenCalledTimes(1)
  })

  it('janela sem cabo não abre microfone nem pede áudio do sistema', async () => {
    const media = stubMediaDevices({
      getDisplayMedia: async () => fakeStream([fakeTrack('video', { displaySurface: 'window' })]),
    })

    await captureScreenDetailed('1080p', { mode: 'window' })

    expect(media.getUserMedia).not.toHaveBeenCalled()
    const attempt = media.getDisplayMedia.mock.calls[0]?.[0] as DisplayConstraints
    expect(attempt.audio).toBe(false)
    expect(attempt.systemAudio).toBeUndefined()
  })
})

describe('buildDisplayMediaAttempts', () => {
  it('modo sistema monta três tentativas, terminando em vídeo sem áudio', () => {
    const attempts = buildDisplayMediaAttempts(preset, 'system')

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

  it('janela e cabo pedem somente vídeo', () => {
    for (const mode of ['window', 'cable'] as const) {
      const attempts = buildDisplayMediaAttempts(preset, mode)
      expect(attempts).toHaveLength(3)
      expect(attempts[0]).toMatchObject({
        audio: false,
        video: { displaySurface: 'window' },
      })
      for (const attempt of attempts) {
        expect(attempt.audio).toBe(false)
        expect(attempt.systemAudio).toBeUndefined()
        expect(attempt.windowAudio).toBeUndefined()
      }
    }
  })
})

describe('áudio da captura', () => {
  it('detecta a presença da track de áudio', () => {
    expect(hasAudioTrack(fakeStream([fakeTrack('video')]))).toBe(false)
    expect(hasAudioTrack(fakeStream([fakeTrack('video'), fakeTrack('audio')]))).toBe(true)
  })

  it('explica cada modo sem citar navegador específico', () => {
    const silent = fakeStream([fakeTrack('video')])
    expect(audioCaptureHint(fakeStream([fakeTrack('video'), fakeTrack('audio')]), 'system')).toBeNull()

    expect(audioCaptureHint(silent, 'window')).toContain('cabo')
    expect(audioCaptureHint(silent, 'cable')).toContain('CABLE Output')
    expect(audioCaptureHint(silent, 'tab')).toContain('Compartilhar áudio da aba')
    expect(audioCaptureHint(silent, 'system')).toContain('tela inteira')
    for (const mode of ['window', 'cable', 'tab', 'system'] as const) {
      expect(audioCaptureHint(silent, mode)).not.toMatch(/Chrome|Edge|Brave|Opera|Firefox|Safari/)
    }
  })
})

describe('listAudioInputs', () => {
  it('preserva labels vazios e coloca cabos virtuais primeiro', async () => {
    stubMediaDevices({
      enumerateDevices: async () =>
        [
          { kind: 'audioinput', deviceId: 'mic', label: 'Microfone (Realtek)', groupId: '' },
          {
            kind: 'audioinput',
            deviceId: 'cable',
            label: 'CABLE Output (VB-Audio Virtual Cable)',
            groupId: '',
          },
          { kind: 'audioinput', deviceId: 'hidden', label: '', groupId: '' },
          { kind: 'videoinput', deviceId: 'cam', label: 'Câmera', groupId: '' },
          { kind: 'audiooutput', deviceId: 'speaker', label: 'Alto-falantes', groupId: '' },
        ] as MediaDeviceInfo[],
    })

    const inputs = await listAudioInputs()

    expect(inputs).toHaveLength(3)
    expect(inputs[0]).toMatchObject({ deviceId: 'cable', isCable: true })
    expect(inputs[1]).toMatchObject({ deviceId: 'mic', isCable: false })
    expect(inputs[2]).toMatchObject({ deviceId: 'hidden', label: '', isCable: false })
  })

  it('reconhece os cabos virtuais mais comuns', () => {
    expect(isVirtualCableLabel('CABLE Output (VB-Audio Virtual Cable)')).toBe(true)
    expect(isVirtualCableLabel('VoiceMeeter Input (VB-Audio VoiceMeeter VAIO)')).toBe(true)
    expect(isVirtualCableLabel('BlackHole 2ch')).toBe(true)
    expect(isVirtualCableLabel('Stereo Mix (Realtek)')).toBe(true)
    expect(isVirtualCableLabel('Microfone (Realtek)')).toBe(false)
  })

  it('abre e fecha o microfone só para liberar os nomes', async () => {
    const track = fakeTrack('audio')
    const media = stubMediaDevices({
      getUserMedia: async () => fakeStream([track]),
    })

    await requestAudioDeviceAccess()

    expect(media.getUserMedia).toHaveBeenCalledTimes(1)
    expect(track.stop).toHaveBeenCalledTimes(1)
  })
})

describe('captureScreen', () => {
  it('continua devolvendo só o stream para chamadores antigos', async () => {
    const stream = fakeStream([fakeTrack('video'), fakeTrack('audio')])
    stubMediaDevices({ getDisplayMedia: async () => stream })

    await expect(captureScreen('720p')).resolves.toBe(stream)
  })
})
