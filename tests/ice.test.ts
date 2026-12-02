import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearIceCache,
  hasTurnServer,
  normalizeIceServers,
  resolveIceServers,
} from '../src/lib/ice'

const STUN = { urls: 'stun:stun.l.google.com:19302' }
const TURN = {
  urls: ['turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:5349'],
  username: 'user',
  credential: 'secret',
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

beforeEach(() => {
  clearIceCache()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  clearIceCache()
})

describe('normalizeIceServers', () => {
  it('mantém STUN sem credenciais', () => {
    expect(normalizeIceServers([STUN])).toEqual([STUN])
  })

  it('mantém TURN com username e credential', () => {
    expect(normalizeIceServers([TURN])).toEqual([TURN])
  })

  it('remove TURN sem credencial completa', () => {
    const result = normalizeIceServers([
      { urls: 'turn:turn.example.com:3478' },
      { urls: 'turns:turn.example.com:5349', username: 'user' },
      { urls: 'turn:turn.example.com:3478', username: 'user', credential: '   ' },
      { urls: 'turn:turn.example.com:3478', username: '   ', credential: 'secret' },
    ])

    expect(result).toEqual([])
  })

  it('remove entradas malformadas sem lançar', () => {
    const input: unknown[] = [
      null,
      42,
      'stun:stun.example.com:3478',
      {},
      { urls: '' },
      { urls: [] },
      { urls: [''] },
      { urls: ['stun:stun.example.com:3478', 7] },
      { urls: 'stun:stun.example.com:3478', username: 7 },
      { urls: 'stun:stun.example.com:3478', credential: {} },
      { urls: 123 },
      STUN,
    ]

    expect(() => normalizeIceServers(input)).not.toThrow()
    expect(normalizeIceServers(input)).toEqual([STUN])
  })

  it('devolve lista vazia para valores que não são array', () => {
    expect(normalizeIceServers(undefined)).toEqual([])
    expect(normalizeIceServers({ iceServers: [STUN] })).toEqual([])
    expect(normalizeIceServers('stun:stun.example.com:3478')).toEqual([])
  })
})

describe('hasTurnServer', () => {
  it('detecta turn: e turns:', () => {
    expect(hasTurnServer([{ urls: 'turn:turn.example.com:3478' }])).toBe(true)
    expect(hasTurnServer([{ urls: ['stun:stun.example.com:3478', 'turns:turn.example.com:5349'] }])).toBe(true)
    expect(hasTurnServer([TURN])).toBe(true)
  })

  it('ignora apenas STUN', () => {
    expect(hasTurnServer([])).toBe(false)
    expect(hasTurnServer([STUN])).toBe(false)
  })
})

describe('resolveIceServers', () => {
  it('sem endpoint retorna o fallback estático (padrão vazio)', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(resolveIceServers('')).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('resolve credenciais do endpoint e reutiliza o cache', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        iceServers: [
          STUN,
          TURN,
          { urls: 'turn:broken.example.com:3478' },
          { urls: 123 },
        ],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const first = await resolveIceServers('https://turn.example.test/ice')
    expect(first).toEqual([STUN, TURN])

    const second = await resolveIceServers('https://turn.example.test/ice')
    expect(second).toEqual([STUN, TURN])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://turn.example.test/ice',
      expect.objectContaining({ cache: 'no-store' }),
    )
  })

  it('reaproveita a requisição em andamento', async () => {
    let resolveFetch: (value: Response) => void = () => {}
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const first = resolveIceServers('https://turn.example.test/ice')
    const second = resolveIceServers('https://turn.example.test/ice')

    resolveFetch(jsonResponse({ iceServers: [STUN] }))

    await expect(Promise.all([first, second])).resolves.toEqual([[STUN], [STUN]])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('resposta HTTP de erro retorna o fallback sem lançar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'boom' }, 500)),
    )

    await expect(resolveIceServers('https://turn.example.test/ice')).resolves.toEqual([])
    expect(console.warn).toHaveBeenCalledWith(
      '[sala16] TURN indisponível; seguindo sem relay.',
      expect.any(Error),
    )
  })

  it('payload inválido retorna o fallback sem lançar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ iceServers: 'not-an-array' })),
    )

    await expect(resolveIceServers('https://turn.example.test/ice')).resolves.toEqual([])
  })

  it('JSON inválido retorna o fallback sem lançar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('invalid json')
          },
        } as Response
      }),
    )

    await expect(resolveIceServers('https://turn.example.test/ice')).resolves.toEqual([])
  })

  it('falha de rede retorna o fallback sem lançar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network down')
      }),
    )

    await expect(resolveIceServers('https://turn.example.test/ice')).resolves.toEqual([])
  })

  it('timeout de 4s retorna o fallback sem lançar', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      )
      vi.stubGlobal('fetch', fetchMock)

      const promise = resolveIceServers('https://turn.example.test/ice')
      await vi.advanceTimersByTimeAsync(4_000)

      await expect(promise).resolves.toEqual([])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('clearIceCache força uma nova requisição', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ iceServers: [STUN] }))
    vi.stubGlobal('fetch', fetchMock)

    await resolveIceServers('https://turn.example.test/ice')
    clearIceCache()
    await resolveIceServers('https://turn.example.test/ice')

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
