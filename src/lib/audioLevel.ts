export type StreamMeter = {
  readLevel: () => number
  dispose: () => void
}

export type ActivityGateOptions = {
  onThreshold?: number
  holdMs?: number
}

export type ActivityGate = {
  update: (level: number, now: number) => boolean
}

export type DuckingGateOptions = {
  threshold?: number
  releaseMs?: number
}

export type DuckingGate = {
  update: (level: number, now: number) => boolean
}

type AudioContextWindow = Window & {
  AudioContext?: typeof AudioContext
  webkitAudioContext?: typeof AudioContext
}

let sharedContext: AudioContext | null = null

function audioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const scope = window as AudioContextWindow
  return scope.AudioContext ?? scope.webkitAudioContext ?? null
}

function getAudioContext(): AudioContext | null {
  if (sharedContext) return sharedContext
  const AudioContextCtor = audioContextConstructor()
  if (!AudioContextCtor) return null
  try {
    sharedContext = new AudioContextCtor()
  } catch {
    return null
  }
  return sharedContext
}

/**
 * Browsers only allow an AudioContext to run after a user gesture. Call this
 * from a click/pointer handler so meters start reading real samples.
 */
export async function resumeAudioContext(): Promise<void> {
  const context = getAudioContext()
  if (!context || context.state !== 'suspended') return
  try {
    await context.resume()
  } catch {
    // The next gesture can try again.
  }
}

/**
 * Watches one MediaStream without playing it: the source feeds an analyser
 * and a zero-gain node on the way to the destination, so the graph is
 * processed by the browser but no sound leaves the speakers.
 */
export function createStreamMeter(stream: MediaStream): StreamMeter | null {
  if (stream.getAudioTracks().length === 0) return null
  const context = getAudioContext()
  if (!context) return null

  let source: MediaStreamAudioSourceNode | null = null
  let analyser: AnalyserNode | null = null
  let gain: GainNode | null = null
  let data: Float32Array<ArrayBuffer> | null = null

  try {
    source = context.createMediaStreamSource(stream)
    analyser = context.createAnalyser()
    analyser.fftSize = 512
    gain = context.createGain()
    gain.gain.value = 0
    source.connect(analyser)
    analyser.connect(gain)
    gain.connect(context.destination)
    data = new Float32Array(analyser.fftSize)
    if (context.state === 'suspended') void context.resume().catch(() => undefined)
  } catch {
    try {
      source?.disconnect()
      analyser?.disconnect()
      gain?.disconnect()
    } catch {
      // ignore
    }
    return null
  }

  let disposed = false

  return {
    readLevel: () => {
      if (disposed || !analyser || !data) return 0
      try {
        analyser.getFloatTimeDomainData(data)
      } catch {
        return 0
      }
      let sum = 0
      for (let index = 0; index < data.length; index += 1) {
        const sample = data[index]
        sum += sample * sample
      }
      return Math.sqrt(sum / data.length)
    },
    dispose: () => {
      if (disposed) return
      disposed = true
      try {
        source?.disconnect()
        analyser?.disconnect()
        gain?.disconnect()
      } catch {
        // ignore
      }
      source = null
      analyser = null
      gain = null
      data = null
    },
  }
}

/**
 * Turns a noisy RMS signal into a stable "is this person speaking?" boolean.
 * Only speech above the on threshold renews the hold; constant room noise
 * cannot keep a character trembling forever.
 */
export function createActivityGate(options: ActivityGateOptions = {}): ActivityGate {
  const onThreshold = options.onThreshold ?? 0.018
  const holdMs = options.holdMs ?? 260
  let active = false
  let lastAbove = 0

  return {
    update: (level, now) => {
      if (level >= onThreshold) {
        active = true
        lastAbove = now
        return true
      }
      if (!active) return false
      if (now - lastAbove >= holdMs) active = false
      return active
    },
  }
}

/**
 * Keeps the voice ducked while the selected screen has audio. A two-second
 * release covers pauses between songs/scenes without pumping the volume on
 * every quiet frame.
 */
export function createDuckingGate(options: DuckingGateOptions = {}): DuckingGate {
  const threshold = options.threshold ?? 0.012
  const releaseMs = options.releaseMs ?? 2000
  let active = false
  let lastAbove = 0

  return {
    update: (level, now) => {
      if (level >= threshold) {
        active = true
        lastAbove = now
        return true
      }
      if (!active) return false
      if (now - lastAbove >= releaseMs) active = false
      return active
    },
  }
}
