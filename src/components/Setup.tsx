import { useState } from 'react'
import { AvatarPreview } from './AvatarPreview'
import { uiIcons } from './icons'
import {
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '../config'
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

  const updateAvatar = (patch: Partial<AvatarConfig>) => {
    setAvatar((current) => ({ ...current, ...patch }))
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const cleanName = sanitizeName(name)
    if (!name.trim()) {
      setError('Escolha um nome para aparecer na sala.')
      return
    }

    let roomId: string | undefined
    if (mode === 'join') {
      const parsed = parseRoomInput(roomInput)
      if (!parsed || !isCompleteRoomId(parsed)) {
        setError('Cole o link completo da sala. Ele termina com ~ e o código do host.')
        return
      }
      roomId = parsed
    }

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
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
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
              ? 'Você será o host: escolhe a tela e controla a sessão.'
              : 'Escolha como você quer aparecer no cinema. Quem assiste não precisa de conta.'}
          </p>
        </div>

        <form className="setup-grid" onSubmit={submit}>
          <section className="character-card panel" aria-label="Seu personagem">
            <div className="character-stage">
              <AvatarPreview avatar={avatar} />
              <span className="seat-caption">seu lugar na sala</span>
            </div>

            <div className="custom-row">
              <span className="custom-label">CABELO</span>
              <div className="option-row" role="group" aria-label="Estilo de cabelo">
                {HAIR_STYLES.map((style, index) => (
                  <button
                    key={style}
                    type="button"
                    className={`option-chip ${avatar.hair === index ? 'is-active' : ''}`}
                    onClick={() => updateAvatar({ hair: index })}
                    aria-pressed={avatar.hair === index}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="custom-row">
              <span className="custom-label">COR DO CABELO</span>
              <div className="swatch-row" role="group" aria-label="Cor do cabelo">
                {HAIR_COLORS.map((color, index) => (
                  <button
                    key={color.name}
                    type="button"
                    className={`swatch ${avatar.hairColor === index ? 'is-active' : ''}`}
                    style={{ background: color.hex }}
                    onClick={() => updateAvatar({ hairColor: index })}
                    aria-label={color.name}
                    aria-pressed={avatar.hairColor === index}
                  />
                ))}
              </div>
            </div>

            <div className="custom-row">
              <span className="custom-label">ROUPA</span>
              <div className="swatch-row" role="group" aria-label="Cor da roupa">
                {OUTFIT_COLORS.map((color, index) => (
                  <button
                    key={color.name}
                    type="button"
                    className={`swatch ${avatar.outfit === index ? 'is-active' : ''}`}
                    style={{ background: color.hex }}
                    onClick={() => updateAvatar({ outfit: index })}
                    aria-label={color.name}
                    aria-pressed={avatar.outfit === index}
                  />
                ))}
              </div>
            </div>

            <div className="custom-row">
              <span className="custom-label">PELE</span>
              <div className="swatch-row" role="group" aria-label="Tom de pele">
                {SKIN_TONES.map((tone, index) => (
                  <button
                    key={tone.name}
                    type="button"
                    className={`swatch ${avatar.skin === index ? 'is-active' : ''}`}
                    style={{ background: tone.hex }}
                    onClick={() => updateAvatar({ skin: index })}
                    aria-label={tone.name}
                    aria-pressed={avatar.skin === index}
                  />
                ))}
              </div>
            </div>

            <button
              type="button"
              className="pbtn pbtn--ghost pbtn--wide"
              onClick={() => setAvatar(randomAvatar())}
            >
              🎲 Surpreenda-me
            </button>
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
                <span className="field-label">LINK DA SALA</span>
                <input
                  className="text-input"
                  value={roomInput}
                  onChange={(event) => setRoomInput(event.target.value)}
                  placeholder="https://.../#/sala/ABCD2345~..."
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="field-hint">
                  Cole o link completo que o host enviou. Ele inclui o código do host depois do ~.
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
