import { MAX_USERS } from '../config'
import { seatByIndex, seatDisplayName } from '../lib/seats'

export type PersonEntry = {
  userId: string
  name: string
  color: string
  isHost: boolean
  isSelf: boolean
  seat: number | null
}

type Props = {
  people: PersonEntry[]
  isHost: boolean
  onKick: (userId: string) => void
  onPickSeat: () => void
  onClose: () => void
}

export function PeoplePanel({ people, isHost, onKick, onPickSeat, onClose }: Props) {
  return (
    <aside className="people-panel panel" aria-label="Pessoas na sala">
      <header className="panel-head">
        <h2>NA SALA · {people.length}/{MAX_USERS}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar pessoas">
          ✕
        </button>
      </header>

      <ul className="people-list">
        {people.map((person) => {
          const seat = person.seat !== null ? seatByIndex(person.seat) : null
          return (
            <li key={person.userId} className="person-row">
              <span className="person-dot" style={{ background: person.color }} aria-hidden="true" />
              <span className="person-name">
                {person.name}
                {person.isSelf && <span className="person-self">você</span>}
                {person.isHost && <span className="person-host">host</span>}
              </span>
              <span className="person-seat">{seat ? seatDisplayName(seat) : 'sem assento'}</span>
              {isHost && !person.isSelf && (
                <button
                  type="button"
                  className="icon-btn icon-btn--danger"
                  onClick={() => onKick(person.userId)}
                  aria-label={`Remover ${person.name}`}
                  title="Remover da sala"
                >
                  ✕
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <button type="button" className="pbtn pbtn--ghost pbtn--wide" onClick={onPickSeat}>
        Escolher outro assento
      </button>
    </aside>
  )
}
