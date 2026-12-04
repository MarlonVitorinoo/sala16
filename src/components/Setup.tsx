import { useRef, useState } from 'react'
import { AvatarPreview } from './AvatarPreview'
import { uiIcons } from './icons'
import { CHARACTERS, CHARACTER_COUNT } from '../lib/characters'
import { randomAvatar, sanitizeName } from '../lib/avatar'
import { inviteUrl, isCompleteRoomId, parseRoomInput } from '../lib/ids'
import { loadProfile, saveProfile } from '../lib/storage'
import type { AvatarConfig, Profile } from '../types'

type Props = {
  mode: 'create' | 'join'
  initialRoomId?: string
  serverError?: string
  onBack: () => void
  onEnter: (profile: Profile, roomId?: string) => void
}

export function Setup({ mode, initialRoomId, serverError, onBack, onEnter }: Props) {
  const stored = loadProfile()
  const [name, setName] = useState(stored?.name ?? '')
  const [avatar, setAvatar] = useState<AvatarConfig>(stored?.avatar ?? randomAvatar())
  const [roomInput, setRoomInput] = useState(initialRoomId ? inviteUrl(initialRoomId) : '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // State updates are asynchronous; this ref blocks a double click in the
  // same frame from creating two rooms at once.
  const enteringRef = useRef(false)

  const isHost = mode === 'create'

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (enteringRef.current) return
    const cleanName = sanitizeName(name)
    if (!name.trim()) {
      setError('Escolha um nome para aparecer na sala.')
      return
    }

    let roomId: string | undefined
    if (mode === 'join') {
      const parsed = parseRoomInput(roomInput)
      if (!parsed || !isCompleteRoomId(parsed)) {
        setError('Cole o link completo ou o código da sala. Ele termina com ~ e a chave do host.')
        return
      }
      roomId = parsed
    }

    enteringRef.current = true
    setError(null)
    setBusy(true)
    const profile: Profile = {
      name: cleanName,
      avatar,
      joinedAt: Date.now(),
    }
    saveProfile({ name: cleanName, avatar })
    onEnter(profile, roomId)
  }

  return (
    <div className="setup-page">
      <header className="site-header">
        <button type="button" className="brand brand-button" onClick={onBack} aria-label="Voltar ao início">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          <span className="brand-name">
            SALA<span>16</span>
          </span>
        </button>
        <button type="button" className="pbtn pbtn--ghost" onClick={onBack}>
          ← Voltar
        </button>
      </header>

      <main className="setup-main">
        <div className="setup-heading">
          <p className="eyebrow">{mode === 'create' ? 'NOVA SESSÃO' : 'CONVITE RECEBIDO'}</p>
          <h1 className="pixel-title">{mode === 'create' ? 'CRIAR SALA' : 'ENTRAR NA SALA'}</h1>
          <p className="muted">
            {mode === 'create'
              ? 'Você será o rei: senta no trono, escolhe a tela e controla a sessão.'
              : 'Escolha 1 entre 20 personagens para sentar no cinema. Quem assiste não precisa de conta.'}
          </p>
        </div>

        <form className="setup-grid" onSubmit={submit}>
          <section className="character-card panel" aria-label="Seu personagem">
            <div className="character-stage">
              <AvatarPreview avatar={avatar} isHost={isHost} />
              <span className="seat-caption">
                {isHost ? 'seu trono na sala' : 'seu lugar na sala'}
              </span>
            </div>

            {isHost ? (
              <div className="king-note" role="note">
                <span className="king-note-icon" aria-hidden="true">👑</span>
                <div>
                  <strong>Você é o rei desta sala</strong>
                  <p>
                    O host senta no trono. Cada convidado escolhe 1 entre {CHARACTER_COUNT}{' '}
                    personagens para assistir com você.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="character-picker-head">
                  <span className="character-picker-label">ESCOLHA SEU PERSONAGEM</span>
                  <span className="character-picker-count">{CHARACTER_COUNT} disponíveis</span>
                </div>
                <div className="character-picker" role="group" aria-label="Escolha seu personagem">
                  {CHARACTERS.map((character) => {
                    const active = avatar.character === character.id
                    return (
                      <button
                        key={character.id}
                        type="button"
                        className={`character-option ${active ? 'is-active' : ''}`}
                        onClick={() => setAvatar({ character: character.id })}
                        aria-label={`Personagem ${character.id + 1}: ${character.name}`}
                        aria-pressed={active}
                        title={character.name}
                      >
                        <img src={character.full} alt="" draggable={false} />
                        <span>{character.name}</span>
                      </button>
                    )
                  })}
                </div>

                <button
                  type="button"
                  className="pbtn pbtn--ghost pbtn--wide"
                  onClick={() => setAvatar(randomAvatar())}
                >
                  🎲 Surpreenda-me
                </button>
              </>
            )}
          </section>

          <section className="setup-form panel">
            <label className="field">
              <span className="field-label">SEU NOME NO CINEMA</span>
              <input
                className="text-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={18}
                placeholder="Ex.: Marlon"
                autoFocus
                autoComplete="nickname"
              />
              <span className="field-hint">Até 18 caracteres. Aparece acima do seu personagem.</span>
            </label>

            {mode === 'join' && (
              <label className="field">
                <span className="field-label">LINK OU CÓDIGO DA SALA</span>
                <input
                  className="text-input"
                  value={roomInput}
                  onChange={(event) => setRoomInput(event.target.value)}
                  placeholder="Cole o link ou o código (ex.: ABCD2345~...)"
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="field-hint">
                  O código completo inclui a parte depois do ~. Ele é único e gerado pelo host.
                </span>
              </label>
            )}

            {mode === 'create' && (
              <div className="create-note">
                <span className="create-note-icon" aria-hidden="true">🎬</span>
                <div>
                  <strong>Você recebe um link privado.</strong>
                  <p>Mande para quem vai assistir. Não existe catálogo público de salas.</p>
                </div>
              </div>
            )}

            {(error || serverError) && (
              <p className="form-error" role="alert">
                {error ?? serverError}
              </p>
            )}

            <button type="submit" className="pbtn pbtn--gold pbtn--big pbtn--wide" disabled={busy}>
              <img
                className="btn-icon"
                src={mode === 'create' ? uiIcons.play : uiIcons.link}
                alt=""
              />
              {mode === 'create' ? 'Abrir meu cinema →' : 'Entrar no cinema →'}
            </button>

            <p className="tiny muted center">
              Sua identidade e seu personagem ficam só neste navegador.
            </p>
          </section>
        </form>

        <p className="setup-credit tiny muted center">SALA 16 · criado por Marlon Vitorino</p>
      </main>
    </div>
  )
}
