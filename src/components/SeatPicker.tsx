import { SEATS, seatDisplayName } from '../lib/seats'

type Props = {
  seats: Record<string, number>
  selfId: string
  onSelect: (seat: number) => void
  onClose: () => void
}

export function SeatPicker({ seats, selfId, onSelect, onClose }: Props) {
  const taken = new Set(Object.entries(seats).filter(([id]) => id !== selfId).map(([, seat]) => seat))
  const mine = seats[selfId]

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal panel seat-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="seat-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="panel-head">
          <h2 id="seat-title">ESCOLHA SEU ASSENTO</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </header>
        <p className="muted">A tela fica na frente. O fundo é mais perto da câmera.</p>
        <div className="seat-map">
          {[0, 1, 2].map((row) => (
            <div className="seat-map-row" key={row}>
              <span className="seat-row-label">{row === 0 ? 'FRENTE' : row === 1 ? 'MEIO' : 'FUNDO'}</span>
              <div className="seat-map-seats">
                {SEATS.filter((seat) => seat.row === row).map((seat) => {
                  const isMine = mine === seat.index
                  const isTaken = taken.has(seat.index)
                  return (
                    <button
                      key={seat.index}
                      type="button"
                      className={`seat-choice ${isMine ? 'is-mine' : ''} ${isTaken ? 'is-taken' : ''}`}
                      onClick={() => {
                        onSelect(seat.index)
                        onClose()
                      }}
                      disabled={isTaken}
                      aria-label={`${seatDisplayName(seat)}${isMine ? ', seu assento' : isTaken ? ', ocupado' : ', livre'}`}
                      aria-pressed={isMine}
                    >
                      <span className="seat-icon" aria-hidden="true">▄</span>
                      {isMine ? 'você' : isTaken ? 'ocupado' : `#${seat.col + 1}`}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
