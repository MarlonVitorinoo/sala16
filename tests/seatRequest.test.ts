import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isSeatAck,
  normalizeSeatRequest,
  SeatRequester,
} from '../src/lib/seatRequest'
import type { SeatAck, SeatRequest } from '../src/lib/seatRequest'

type Status = { text: string; tone: 'info' | 'warn' | 'success' }

type HarnessOptions = {
  connected?: boolean
  failSends?: number
  maxWaitMs?: number
  ackTimeoutMs?: number
  pollMs?: number
}

function createHarness(options: HarnessOptions = {}) {
  let connected = options.connected ?? false
  let failedSends = 0
  let ackHandler: ((ack: SeatAck) => void) | null = null
  let nextId = 0

  const attempts: SeatRequest[] = []
  const awaitingAck: Array<{ request: SeatRequest; respond: (ack: SeatAck) => void }> = []
  const statuses: Status[] = []

  const requester = new SeatRequester({
    send: async (request) => {
      attempts.push(request)
      if (failedSends < (options.failSends ?? 0)) {
        failedSends += 1
        throw new Error('disconnected')
      }
      awaitingAck.push({
        request,
        respond: (ack) => ackHandler?.(ack),
      })
    },
    isHostConnected: () => connected,
    subscribeAck: (handler) => {
      ackHandler = handler
      return () => {
        ackHandler = null
      }
    },
    onStatus: (text, tone) => statuses.push({ text, tone }),
    makeId: () => `req-${(nextId += 1)}`,
    maxWaitMs: options.maxWaitMs,
    ackTimeoutMs: options.ackTimeoutMs,
    pollMs: options.pollMs,
  })

  return {
    requester,
    attempts,
    awaitingAck,
    statuses,
    connect(value: boolean) {
      connected = value
    },
    ackSubscribed: () => ackHandler !== null,
    ackLast(overrides: Partial<SeatAck> = {}) {
      const pending = awaitingAck[awaitingAck.length - 1]
      if (!pending) throw new Error('no request waiting for an ack')
      pending.respond({
        id: pending.request.id,
        seat: pending.request.seat,
        ok: true,
        ...overrides,
      })
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SeatRequester', () => {
  it('waits for the host peer, sends once and resolves true on an ok ack', async () => {
    const harness = createHarness()
    const pending = harness.requester.request(3)

    expect(harness.statuses).toEqual([{ text: 'Conectando ao host…', tone: 'info' }])
    expect(harness.attempts).toHaveLength(0)

    harness.connect(true)
    await vi.advanceTimersByTimeAsync(400)

    expect(harness.attempts).toHaveLength(1)
    expect(harness.attempts[0]).toMatchObject({ seat: 3 })

    harness.ackLast()
    await vi.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBe(true)
    expect(harness.statuses).toEqual([
      { text: 'Conectando ao host…', tone: 'info' },
      { text: 'Assento reservado.', tone: 'success' },
    ])
  })

  it('retries with backoff when send rejects and succeeds on a later attempt', async () => {
    const harness = createHarness({ connected: true, failSends: 2 })
    const pending = harness.requester.request(4)

    await vi.advanceTimersByTimeAsync(0)
    expect(harness.attempts).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(600)
    expect(harness.attempts).toHaveLength(2)

    await vi.advanceTimersByTimeAsync(1200)
    expect(harness.attempts).toHaveLength(3)

    harness.ackLast()
    await vi.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBe(true)
    expect(harness.statuses).toEqual([{ text: 'Assento reservado.', tone: 'success' }])
  })

  it('resolves false with a warning when the host says the seat is taken', async () => {
    const harness = createHarness({ connected: true })
    const pending = harness.requester.request(2)

    await vi.advanceTimersByTimeAsync(0)
    harness.ackLast({ ok: false, reason: 'taken' })
    await vi.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBe(false)
    expect(harness.statuses).toEqual([
      { text: 'Esse assento já está ocupado. Escolha outro.', tone: 'warn' },
    ])
  })

  it.each([
    ['invalid', 'Assento inválido. Escolha outro.'],
    ['full', 'O host não conseguiu reservar o assento. Tente outro.'],
    ['error', 'O host não conseguiu reservar o assento. Tente outro.'],
  ] as const)('maps a %s ack to the matching warning', async (reason, message) => {
    const harness = createHarness({ connected: true })
    const pending = harness.requester.request(5)

    await vi.advanceTimersByTimeAsync(0)
    harness.ackLast({ ok: false, reason })
    await vi.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBe(false)
    expect(harness.statuses).toEqual([{ text: message, tone: 'warn' }])
  })

  it('gives up with the timeout warning when the host never connects', async () => {
    const harness = createHarness({ maxWaitMs: 1000, pollMs: 100 })
    const pending = harness.requester.request(1)

    await vi.advanceTimersByTimeAsync(1500)

    await expect(pending).resolves.toBe(false)
    expect(harness.attempts).toHaveLength(0)
    expect(harness.statuses).toEqual([
      { text: 'Conectando ao host…', tone: 'info' },
      {
        text: 'O host ainda não respondeu. Verifique sua conexão e tente de novo.',
        tone: 'warn',
      },
    ])
  })

  it('retries when a sent request times out waiting for the ack', async () => {
    const harness = createHarness({ connected: true, ackTimeoutMs: 1000, maxWaitMs: 5000 })
    const pending = harness.requester.request(6)

    await vi.advanceTimersByTimeAsync(0)
    expect(harness.attempts).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(600)
    expect(harness.attempts).toHaveLength(2)

    harness.ackLast()
    await vi.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBe(true)
  })

  it('dispose cancels a pending request and unsubscribes from acks', async () => {
    const harness = createHarness()
    const pending = harness.requester.request(0)

    harness.requester.dispose()
    expect(harness.ackSubscribed()).toBe(false)

    await vi.advanceTimersByTimeAsync(400)

    await expect(pending).resolves.toBe(false)
    expect(harness.attempts).toHaveLength(0)
    expect(harness.statuses).toEqual([{ text: 'Conectando ao host…', tone: 'info' }])
  })

  it('cancels the previous request without a timeout toast when a new one starts', async () => {
    const harness = createHarness({ connected: true })
    const first = harness.requester.request(1)

    await vi.advanceTimersByTimeAsync(0)
    expect(harness.awaitingAck).toHaveLength(1)

    const second = harness.requester.request(2)
    await expect(first).resolves.toBe(false)

    await vi.advanceTimersByTimeAsync(0)
    expect(harness.awaitingAck).toHaveLength(2)

    harness.ackLast()
    await vi.advanceTimersByTimeAsync(0)

    await expect(second).resolves.toBe(true)
    expect(harness.statuses).toEqual([{ text: 'Assento reservado.', tone: 'success' }])
  })
})

describe('normalizeSeatRequest', () => {
  it('accepts legacy numbers and well-formed objects', () => {
    expect(normalizeSeatRequest(0)).toEqual({ id: '', seat: 0 })
    expect(normalizeSeatRequest(11)).toEqual({ id: '', seat: 11 })
    expect(normalizeSeatRequest({ id: 'abc', seat: 5 })).toEqual({ id: 'abc', seat: 5 })
  })

  it('rejects malformed, fractional and out-of-range payloads', () => {
    const invalid: unknown[] = [
      -1,
      12,
      1.5,
      '3',
      null,
      undefined,
      true,
      [],
      {},
      { id: 'a', seat: 1.5 },
      { id: 'a', seat: 12 },
      { id: 7, seat: 3 },
      { seat: 3 },
      { id: 'a' },
    ]

    for (const payload of invalid) {
      expect(normalizeSeatRequest(payload)).toBeNull()
    }
  })
})

describe('isSeatAck', () => {
  it('accepts successful and rejected seat responses', () => {
    expect(isSeatAck({ id: 'a', seat: 0, ok: true })).toBe(true)
    expect(isSeatAck({ id: 'a', seat: 11, ok: false, reason: 'taken' })).toBe(true)

    for (const reason of ['taken', 'invalid', 'full', 'error'] as const) {
      expect(isSeatAck({ id: 'a', seat: 3, ok: false, reason })).toBe(true)
    }
  })

  it('rejects malformed acks', () => {
    const invalid: unknown[] = [
      null,
      3,
      'ack',
      [],
      { seat: 3, ok: true },
      { id: 'a', seat: 3 },
      { id: 'a', seat: 3, ok: 'yes' },
      { id: 'a', seat: 1.5, ok: true },
      { id: 'a', seat: 12, ok: true },
      { id: 'a', seat: 3, ok: false, reason: 'busy' },
    ]

    for (const payload of invalid) {
      expect(isSeatAck(payload)).toBe(false)
    }
  })
})
