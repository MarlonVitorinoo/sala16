import { CinemaScene } from './CinemaScene'
import type { Profile } from '../types'

const DEMO_PROFILES: Record<string, Profile> = {
  ana: {
    name: 'Ana',
    joinedAt: Date.now() - 20_000,
    avatar: { hair: 1, hairColor: 2, outfit: 0, skin: 1 },
  },
  bia: {
    name: 'Bia',
    joinedAt: Date.now() - 20_000,
    avatar: { hair: 3, hairColor: 4, outfit: 2, skin: 3 },
  },
  caio: {
    name: 'Caio',
    joinedAt: Date.now() - 20_000,
    avatar: { hair: 2, hairColor: 0, outfit: 1, skin: 2 },
  },
  duda: {
    name: 'Duda',
    joinedAt: Date.now() - 20_000,
    avatar: { hair: 0, hairColor: 3, outfit: 4, skin: 0 },
  },
  edu: {
    name: 'Edu',
    joinedAt: Date.now() - 20_000,
    avatar: { hair: 1, hairColor: 1, outfit: 3, skin: 1 },
  },
}

const DEMO_SEATS = { ana: 2, bia: 5, caio: 6, duda: 9, edu: 11 }

type Props = {
  onCreate: () => void
  onJoin: () => void
}

export function Landing({ onCreate, onJoin }: Props) {
  return (
    <div className="landing">
      <header className="site-header">
        <a className="brand" href="./" aria-label="Sala 16 — início">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
          <span className="brand-name">
            SALA<span>16</span>
          </span>
        </a>
        <div className="header-actions">
          <button type="button" className="pbtn pbtn--ghost" onClick={onJoin}>
            Entrar com link
          </button>
          <button type="button" className="pbtn pbtn--gold" onClick={onCreate}>
            Criar sala
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">CINEMA PRIVADO · DIRETO NO NAVEGADOR</p>
            <h1 className="hero-title">
              SALA<span>16</span>
            </h1>
            <p className="hero-lead">
              Compartilhe a tela com áudio, escolha seu personagem e assista junto — como se
              todos estivessem na mesma fileira.
            </p>
            <div className="hero-actions">
              <button type="button" className="pbtn pbtn--gold pbtn--big" onClick={onCreate}>
                Abrir meu cinema
              </button>
              <button type="button" className="pbtn pbtn--big" onClick={onJoin}>
                Tenho um link
              </button>
            </div>
            <ul className="hero-facts" aria-label="Destaques">
              <li>Sem conta</li>
              <li>Até 12 pessoas</li>
              <li>Áudio do sistema</li>
              <li>Funciona no Brasil</li>
            </ul>
          </div>

          <div className="hero-screen">
            <div className="preview-label">PRÉVIA DA SALA</div>
            <CinemaScene profiles={DEMO_PROFILES} seats={DEMO_SEATS} demo interactive={false} />
            <p className="hero-screen-caption">
              A tela grande mostra a tela de quem estiver transmitindo. Clique nela para ir ao
              modo foco.
            </p>
          </div>
        </section>

        <section className="feature-strip" aria-label="Como funciona">
          <article className="feature-card panel">
            <span className="feature-number">01</span>
            <h2>Crie a sala</h2>
            <p>Escolha seu nome e personagem. Você recebe um link privado para chamar a galera.</p>
          </article>
          <article className="feature-card panel">
            <span className="feature-number">02</span>
            <h2>Coloque na tela</h2>
            <p>
              Qualquer pessoa da sala compartilha a tela inteira, uma janela ou uma aba — com o
              áudio junto. Quando mais de uma transmite, aparecem as abas Sala 1, Sala 2…
            </p>
          </article>
          <article className="feature-card panel">
            <span className="feature-number">03</span>
            <h2>Assista junto</h2>
            <p>Cada pessoa escolhe um assento. A tela fica no cinema e pode virar foco ou tela cheia.</p>
          </article>
        </section>

        <section className="why panel">
          <div>
            <p className="eyebrow">FEITO PARA O QUE IMPORTA</p>
            <h2 className="section-title">QUALIDADE DE CINEMA, SEM INSTALAÇÃO</h2>
          </div>
          <div className="why-grid">
            <div>
              <strong>Até 4K 60fps</strong>
              <span>Escolha a resolução: 720p, 1080p ou 4K — sempre a 60fps.</span>
            </div>
            <div>
              <strong>Áudio de verdade</strong>
              <span>O app confere se o áudio foi capturado antes de você começar.</span>
            </div>
            <div>
              <strong>Sem conta</strong>
              <span>Quem assiste só abre o link. Nada de cadastro, download ou login.</span>
            </div>
            <div>
              <strong>Privado por padrão</strong>
              <span>Sala por convite, sem catálogo público. O host controla quem fica.</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>SALA 16 · cinema compartilhado</span>
        <span>Criado por Marlon Vitorino · WebRTC · feito no Brasil</span>
      </footer>
    </div>
  )
}
