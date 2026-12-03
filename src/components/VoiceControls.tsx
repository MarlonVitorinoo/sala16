type VoiceButtonProps = {
  active: boolean
  muted: boolean
  ducked?: boolean
  busy?: boolean
  onToggle: () => void
}

type Props = {
  active: boolean
  muted: boolean
  ducked: boolean
  duckLevel: number
  busy?: boolean
  onToggle: () => void
  onLeave: () => void
  onDuckLevel: (value: number) => void
}

function SpeechBubble({ muted }: { muted: boolean }) {
  return (
    <svg
      className="voice-glyph"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      shapeRendering="crispEdges"
    >
      <path
        d="M3 4h18v12H9l-5 4v-4H3z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="miter"
      />
      <rect x="7" y="8" width="2" height="2" fill="currentColor" />
      <rect x="11" y="8" width="2" height="2" fill="currentColor" />
      <rect x="15" y="8" width="2" height="2" fill="currentColor" />
      {muted && (
        <line
          className="voice-slash"
          x1="4"
          y1="5"
          x2="20"
          y2="19"
          strokeWidth="2.5"
          strokeLinecap="square"
        />
      )}
    </svg>
  )
}

/** Shared by the control strip and the focus view. */
export function VoiceButton({
  active,
  muted,
  ducked = false,
  busy = false,
  onToggle,
}: VoiceButtonProps) {
  const label = !active ? 'Entrar na voz' : muted ? 'Ativar voz' : 'Mutar voz'
  const stateClass = !active
    ? ''
    : muted
      ? 'is-muted'
      : ducked
        ? 'is-ducked'
        : 'is-active'

  return (
    <button
      type="button"
      className={`icon-btn voice-btn ${stateClass} ${busy ? 'is-busy' : ''}`}
      onClick={() => {
        if (!busy) onToggle()
      }}
      aria-label={label}
      aria-pressed={active && !muted}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      title={label}
    >
      <SpeechBubble muted={active && muted} />
    </button>
  )
}

/**
 * Compact voice controls that live beside the movie volume. The speech
 * bubble is the only icon: no microphone anywhere in the interface.
 */
export function VoiceControls({
  active,
  muted,
  ducked,
  duckLevel,
  busy = false,
  onToggle,
  onLeave,
  onDuckLevel,
}: Props) {
  return (
    <div className="voice-controls">
      <VoiceButton
        active={active}
        muted={muted}
        ducked={ducked}
        busy={busy}
        onToggle={onToggle}
      />

      {active && (
        <>
          <label
            className={`voice-duck ${ducked ? 'is-ducked' : ''}`}
            title="Volume das outras vozes enquanto o filme tem som"
          >
            <span className="voice-duck-label">{ducked ? 'voz baixa' : 'voz'}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={duckLevel}
              onChange={(event) => onDuckLevel(Number(event.target.value))}
              aria-label="Volume da voz enquanto o filme tem som"
            />
            <span className="voice-duck-value">{Math.round(duckLevel * 100)}%</span>
          </label>
          <button
            type="button"
            className="icon-btn voice-leave"
            onClick={onLeave}
            aria-label="Sair da voz"
            title="Sair da voz"
          >
            ×
          </button>
        </>
      )}
    </div>
  )
}
