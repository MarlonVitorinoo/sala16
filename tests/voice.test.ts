import { afterEach, describe, expect, it, vi } from 'vitest'
import { createActivityGate, createDuckingGate } from '../src/lib/audioLevel'
import {
  VOICE_KIND,
  clampDuckLevel,
  describeVoiceError,
  isStaleVoiceLeave,
  isVoiceMetadata,
  readStoredDuckLevel,
  readVoiceId,
  shouldDuck,
  shouldIgnoreVoiceStream,
} from '../src/lib/voice'

function namedError(name: string): Error {
  const error = new Error(name)
  error.name = name
  return error
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('isVoiceMetadata', () => {
  it('aceita somente um objeto com kind "voice"', () => {
    expect(isVoiceMetadata({ kind: VOICE_KIND })).toBe(true)
    expect(isVoiceMetadata({ kind: 'screen' })).toBe(false)
    expect(isVoiceMetadata({ kind: 'voice' })).toBe(true)
    expect(isVoiceMetadata(undefined)).toBe(false)
    expect(isVoiceMetadata(null)).toBe(false)
    expect(isVoiceMetadata([])).toBe(false)
    expect(isVoiceMetadata({})).toBe(false)
    expect(isVoiceMetadata({ kind: ['voice'] })).toBe(false)
  })
})

describe('readVoiceId', () => {
  it('lê somente uma string não vazia', () => {
    expect(readVoiceId({ kind: VOICE_KIND, voiceId: 'abc123' })).toBe('abc123')
    expect(readVoiceId({ kind: VOICE_KIND })).toBeNull()
    expect(readVoiceId({ kind: VOICE_KIND, voiceId: '' })).toBeNull()
    expect(readVoiceId({ kind: VOICE_KIND, voiceId: 42 })).toBeNull()
    expect(readVoiceId(undefined)).toBeNull()
    expect(readVoiceId(null)).toBeNull()
    expect(readVoiceId([])).toBeNull()
  })
})

describe('shouldDuck', () => {
  const base = {
    hasShare: true,
    movieMuted: false,
    volume: 1,
    voiceActive: true,
    remoteVoiceCount: 1,
  }

  it('abaixa as vozes quando o filme selecionado tem som e há voz remota', () => {
    expect(shouldDuck(base)).toBe(true)
  })

  it('não abaixa sem share, com filme mutado, volume zero ou voz inativa', () => {
    expect(shouldDuck({ ...base, hasShare: false })).toBe(false)
    expect(shouldDuck({ ...base, movieMuted: true })).toBe(false)
    expect(shouldDuck({ ...base, volume: 0 })).toBe(false)
    expect(shouldDuck({ ...base, voiceActive: false })).toBe(false)
    expect(shouldDuck({ ...base, remoteVoiceCount: 0 })).toBe(false)
  })

  it('não depende do mute local: esse campo nem faz parte da decisão', () => {
    // O mute local é da captura; o ducking é da reprodução das vozes remotas.
    expect(shouldDuck({ ...base, movieMuted: false })).toBe(true)
    expect(Object.keys(base)).not.toContain('localMuted')
  })
})

describe('voiceId e tombstones de presença', () => {
  it('ignora o stream exato de uma saída que chegou antes', () => {
    expect(shouldIgnoreVoiceStream('v1', 'v1')).toBe(true)
    expect(shouldIgnoreVoiceStream('v1', 'v2')).toBe(false)
    expect(shouldIgnoreVoiceStream(undefined, 'v1')).toBe(false)
    expect(shouldIgnoreVoiceStream('', '')).toBe(false)
  })

  it('saída atrasada de um join antigo não remove o join novo', () => {
    expect(isStaleVoiceLeave('v2', 'v1')).toBe(true)
    expect(isStaleVoiceLeave('v2', 'v2')).toBe(false)
    expect(isStaleVoiceLeave(undefined, 'v1')).toBe(true)
    expect(isStaleVoiceLeave('v2', '')).toBe(false)
  })
})

describe('describeVoiceError', () => {
  it('explica a permissão negada e o bloqueio de segurança', () => {
    expect(describeVoiceError(namedError('NotAllowedError'))).toContain('microfone')
    expect(describeVoiceError(namedError('NotAllowedError'))).toContain('permissão')
    expect(describeVoiceError(namedError('SecurityError'))).toContain('HTTPS')
  })

  it('diferencia microfone ausente, ocupado e restrição inválida', () => {
    expect(describeVoiceError(namedError('NotFoundError'))).toContain('Nenhum microfone')
    expect(describeVoiceError(namedError('NotReadableError'))).toContain('em uso')
    expect(describeVoiceError(namedError('OverconstrainedError'))).toContain('configurações')
  })

  it('tem uma mensagem padrão para erros desconhecidos', () => {
    expect(describeVoiceError(new Error('boom'))).toContain('Não foi possível entrar na voz')
    expect(describeVoiceError(undefined)).toContain('Não foi possível entrar na voz')
  })
})

describe('clampDuckLevel', () => {
  it('mantém o valor entre 0 e 1 e usa 25% como padrão inválido', () => {
    expect(clampDuckLevel(0.25)).toBe(0.25)
    expect(clampDuckLevel(0)).toBe(0)
    expect(clampDuckLevel(1)).toBe(1)
    expect(clampDuckLevel(-2)).toBe(0)
    expect(clampDuckLevel(9)).toBe(1)
    expect(clampDuckLevel(Number.NaN)).toBe(0.25)
  })
})

describe('readStoredDuckLevel', () => {
  it('lê o valor persistido e cai no padrão quando ele não existe', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    })

    expect(readStoredDuckLevel()).toBe(0.25)
    store.set('sala16/voice-duck', '0.4')
    expect(readStoredDuckLevel()).toBe(0.4)
    store.set('sala16/voice-duck', '9')
    expect(readStoredDuckLevel()).toBe(1)
    store.set('sala16/voice-duck', '-2')
    expect(readStoredDuckLevel()).toBe(0)
    store.set('sala16/voice-duck', 'abc')
    expect(readStoredDuckLevel()).toBe(0.25)
  })

  it('não quebra quando o localStorage está bloqueado', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
    })
    expect(readStoredDuckLevel()).toBe(0.25)
  })
})

describe('createActivityGate', () => {
  it('liga acima do onThreshold e não liga abaixo dele', () => {
    const gate = createActivityGate()
    expect(gate.update(0.005, 0)).toBe(false)
    expect(gate.update(0.02, 10)).toBe(true)
  })

  it('segura a fala pelo hold e desliga depois', () => {
    const gate = createActivityGate({ onThreshold: 0.02, holdMs: 260 })

    expect(gate.update(0.03, 0)).toBe(true)
    expect(gate.update(0.001, 200)).toBe(true)
    expect(gate.update(0.001, 259)).toBe(true)
    expect(gate.update(0.001, 261)).toBe(false)
  })

  it('não renova o hold com ruído intermediário constante', () => {
    const gate = createActivityGate({ onThreshold: 0.02, holdMs: 260 })

    expect(gate.update(0.03, 0)).toBe(true)
    expect(gate.update(0.01, 200)).toBe(true)
    expect(gate.update(0.01, 259)).toBe(true)
    expect(gate.update(0.01, 260)).toBe(false)
  })

  it('ruído intermediário constante nunca liga a fala', () => {
    const gate = createActivityGate({ onThreshold: 0.02, holdMs: 260 })

    expect(gate.update(0.01, 0)).toBe(false)
    expect(gate.update(0.01, 100)).toBe(false)
    expect(gate.update(0.01, 1000)).toBe(false)
  })
})

describe('createDuckingGate', () => {
  it('liga acima do threshold e não liga abaixo dele', () => {
    const gate = createDuckingGate()
    expect(gate.update(0.001, 0)).toBe(false)
    expect(gate.update(0.02, 10)).toBe(true)
  })

  it('mantém o ducking durante o release e desliga depois', () => {
    const gate = createDuckingGate({ threshold: 0.012, releaseMs: 2000 })

    expect(gate.update(0.02, 0)).toBe(true)
    expect(gate.update(0.001, 1500)).toBe(true)
    expect(gate.update(0.001, 1999)).toBe(true)
    expect(gate.update(0.001, 2001)).toBe(false)
  })

  it('reinicia o release quando o som volta antes de soltar', () => {
    const gate = createDuckingGate({ threshold: 0.012, releaseMs: 2000 })

    expect(gate.update(0.02, 0)).toBe(true)
    expect(gate.update(0.001, 1500)).toBe(true)
    expect(gate.update(0.02, 1800)).toBe(true)
    expect(gate.update(0.001, 3000)).toBe(true)
    expect(gate.update(0.001, 3801)).toBe(false)
  })
})
