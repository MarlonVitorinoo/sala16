import { useCallback, useEffect, useRef, useState } from 'react'

type Props = {
  deviceId: string
}

type MeterStatus = 'idle' | 'requesting' | 'running' | 'error'

/**
 * Opens the selected input just long enough for the host to confirm that the
 * game is really reaching the virtual cable. The stream is local only: it is
 * never added to the room and every track is stopped when the test ends.
 */
function describeAudioTestError(error: unknown): string {
  const name =
    error instanceof DOMException || error instanceof Error
      ? error.name
      : typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'O navegador bloqueou o dispositivo. Libere o microfone para este site e tente de novo.'
    case 'NotFoundError':
      return 'Esse dispositivo não está mais disponível. Atualize a lista e escolha de novo.'
    case 'OverconstrainedError':
      return 'O dispositivo escolhido não aceitou o teste. Reconecte o cabo virtual e atualize a lista.'
    case 'NotReadableError':
      return 'O dispositivo está em uso por outro app. Feche quem estiver usando o cabo e tente de novo.'
    default:
      return 'Não foi possível abrir o dispositivo para testar. Tente de novo.'
  }
}

export function AudioInputMeter({ deviceId }: Props) {
  const [status, setStatus] = useState<MeterStatus>('idle')
  const [level, setLevel] = useState(0)
  const [heard, setHeard] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const frameRef = useRef<number | null>(null)
  const runRef = useRef(0)

  const stop = useCallback(() => {
    ++runRef.current
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    const context = contextRef.current
    contextRef.current = null
    if (context) void context.close().catch(() => undefined)
    const stream = streamRef.current
    streamRef.current = null
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // ignore
        }
      }
    }
  }, [])

  // Changing the device or closing the modal must release the input at once;
  // otherwise Windows keeps the cable busy for the next share.
  useEffect(() => {
    stop()
    setStatus('idle')
    setLevel(0)
    setHeard(false)
    setError(null)
    return stop
  }, [deviceId, stop])

  const stopTest = () => {
    stop()
    setStatus('idle')
    setLevel(0)
  }

  const start = useCallback(async () => {
    stop()
    const run = runRef.current
    setStatus('requesting')
    setLevel(0)
    setHeard(false)
    setError(null)

    let stream: MediaStream | null = null
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      })

      if (run !== runRef.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      streamRef.current = stream

      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtor) {
        setStatus('running')
        setError('O dispositivo abriu, mas este navegador não mostra o medidor de nível.')
        return
      }

      const context = new AudioCtor()
      contextRef.current = context
      if (context.state === 'suspended') await context.resume()

      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.5
      source.connect(analyser)
      const data = new Float32Array(analyser.fftSize)

      let smoothed = 0
      setStatus('running')
      const tick = () => {
        analyser.getFloatTimeDomainData(data)
        let peak = 0
        for (const sample of data) {
          const value = Math.abs(sample)
          if (value > peak) peak = value
        }
        smoothed = Math.max(peak, smoothed * 0.82)
        setLevel(Math.min(1, smoothed * 2))
        if (peak > 0.01) setHeard(true)
        frameRef.current = requestAnimationFrame(tick)
      }
      frameRef.current = requestAnimationFrame(tick)
    } catch (caught) {
      stop()
      setStatus('error')
      setError(describeAudioTestError(caught))
    }
  }, [deviceId, stop])

  const running = status === 'running' || status === 'requesting'

  return (
    <div className="audio-meter">
      <div className="audio-meter-head">
        <strong>Teste do cabo</strong>
        {running ? (
          <button type="button" className="pbtn pbtn--ghost pbtn--small" onClick={stopTest}>
            {status === 'running' ? 'Parar teste' : 'Cancelar'}
          </button>
        ) : (
          <button type="button" className="pbtn pbtn--gold pbtn--small" onClick={() => void start()}>
            Testar áudio
          </button>
        )}
      </div>

      {status === 'requesting' && <p className="audio-meter-hint">Abrindo o dispositivo…</p>}

      {status === 'running' && (
        <div className="audio-meter-body">
          <div
            className="audio-meter-bar"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(level * 100)}
            aria-label="Nível de áudio do dispositivo"
          >
            <span style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
          <p className={`audio-meter-hint ${heard ? 'is-live' : ''}`}>
            {heard ? 'Som chegando. Pode compartilhar.' : 'Dê play no app ou jogo para ver o sinal aqui.'}
          </p>
        </div>
      )}

      {error && (
        <p className="audio-meter-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
