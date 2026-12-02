import { SEATS } from './seats'

export type SeatRequest = {
  id: string
  seat: number
}

export type SeatAckReason = 'taken' | 'invalid' | 'full' | 'error'

export type SeatAck = {
  id: string
  seat: number
  ok: boolean
  reason?: SeatAckReason
}

type SeatRequesterDeps = {
  send: (request: SeatRequest) => Promise<void>
  isHostConnected: () => boolean
  subscribeAck: (handler: (ack: SeatAck) => void) => () => void
  onStatus: (text: string, tone: 'info' | 'warn' | 'success') => void
  makeId: () => string
  sleep?: (ms: number) => Promise<void>
  now?: () => number
  maxWaitMs?: number
  ackTimeoutMs?: number
  pollMs?: number
}

const ACK_REASONS: readonly SeatAckReason[] = ['taken', 'invalid', 'full', 'error']
const RETRY_DELAYS_MS = [600, 1200, 2000] as const

const CONNECTING_TEXT = 'Conectando ao host…'
const TIMEOUT_TEXT = 'O host ainda não respondeu. Verifique sua conexão e tente de novo.'
const SUCCESS_TEXT = 'Assento reservado.'
const TAKEN_TEXT = 'Esse assento já está ocupado. Escolha outro.'
const INVALID_TEXT = 'Assento inválido. Escolha outro.'
const FAILED_TEXT = 'O host não conseguiu reservar o assento. Tente outro.'

function isSeatIndex(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < SEATS.length
  )
}

/**
 * Accepts the current `{ id, seat }` shape and the legacy bare seat number.
 * Anything else is dropped so a malformed peer payload cannot reach the
 * shared room state.
 */
export function normalizeSeatRequest(payload: unknown): SeatRequest | null {
  if (isSeatIndex(payload)) return { id: '', seat: payload }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null

  const record = payload as { id?: unknown; seat?: unknown }
  if (typeof record.id !== 'string' || !isSeatIndex(record.seat)) return null
  return { id: record.id, seat: record.seat }
}

export function isSeatAck(payload: unknown): payload is SeatAck {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false

  const ack = payload as { id?: unknown; seat?: unknown; ok?: unknown; reason?: unknown }
  if (typeof ack.id !== 'string' || typeof ack.ok !== 'boolean') return false
  if (!isSeatIndex(ack.seat)) return false
  if (ack.reason !== undefined && !ACK_REASONS.some((reason) => reason === ack.reason)) {
    return false
  }
  return true
}

/**
 * Asks the host for a seat and waits for a correlated ack. It polls until the
 * host data channel opens, retries with a short backoff, and never lets a
 * stale request report a timeout after a newer one has replaced it.
 */
export class SeatRequester {
  private readonly sleep: (ms: number) => Promise<void>
  private readonly now: () => number
  private readonly maxWaitMs: number
  private readonly ackTimeoutMs: number
  private readonly pollMs: number
  private readonly unsubscribeAck: () => void
  private token = 0
  private waiters = new Map<string, (ack: SeatAck | null) => void>()

  constructor(private readonly deps: SeatRequesterDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.now = deps.now ?? Date.now
    this.maxWaitMs = deps.maxWaitMs ?? 15_000
    this.ackTimeoutMs = deps.ackTimeoutMs ?? 3_000
    this.pollMs = deps.pollMs ?? 400
    this.unsubscribeAck = deps.subscribeAck((ack) => this.handleAck(ack))
  }

  async request(seat: number): Promise<boolean> {
    this.cancel()
    const token = this.token
    const id = this.deps.makeId()
    const startedAt = this.now()
    let announcedConnecting = false
    let attempt = 0

    const waitForHost = async (): Promise<boolean> => {
      while (!this.deps.isHostConnected()) {
        if (this.token !== token) return false
        if (!announcedConnecting) {
          this.deps.onStatus(CONNECTING_TEXT, 'info')
          announcedConnecting = true
        }
        if (this.now() - startedAt >= this.maxWaitMs) {
          this.deps.onStatus(TIMEOUT_TEXT, 'warn')
          return false
        }
        await this.sleep(this.pollMs)
      }
      return true
    }

    if (!(await waitForHost())) return false

    while (true) {
      if (this.token !== token) return false
      if (this.now() - startedAt >= this.maxWaitMs) {
        this.deps.onStatus(TIMEOUT_TEXT, 'warn')
        return false
      }
      if (!(await waitForHost())) return false

      const request: SeatRequest = { id, seat }
      let sent = false
      try {
        await this.deps.send(request)
        sent = true
      } catch {
        sent = false
      }
      if (this.token !== token) return false

      if (sent) {
        const ack = await this.waitForAck(id)
        if (this.token !== token) return false
        if (ack) return this.reportAck(ack)
      }

      const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
      attempt += 1
      await this.sleep(delay)
    }
  }

  cancel() {
    this.token += 1
    const waiters = [...this.waiters.values()]
    this.waiters.clear()
    for (const waiter of waiters) waiter(null)
  }

  dispose() {
    this.cancel()
    this.unsubscribeAck()
  }

  private handleAck(ack: SeatAck) {
    this.waiters.get(ack.id)?.(ack)
  }

  private waitForAck(id: string): Promise<SeatAck | null> {
    return new Promise((resolve) => {
      let settled = false
      const finish = (ack: SeatAck | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (this.waiters.get(id) === finish) this.waiters.delete(id)
        resolve(ack)
      }
      const timer = setTimeout(() => finish(null), this.ackTimeoutMs)
      this.waiters.set(id, finish)
    })
  }

  private reportAck(ack: SeatAck): boolean {
    if (ack.ok) {
      this.deps.onStatus(SUCCESS_TEXT, 'success')
      return true
    }
    switch (ack.reason) {
      case 'taken':
        this.deps.onStatus(TAKEN_TEXT, 'warn')
        return false
      case 'invalid':
        this.deps.onStatus(INVALID_TEXT, 'warn')
        return false
      default:
        this.deps.onStatus(FAILED_TEXT, 'warn')
        return false
    }
  }
}
