import { CinemaScene } from './CinemaScene'
import {
  ChristmasFlakes,
  ChristmasGround,
  HeroChristmasDecor,
  PreviewChristmasDecor,
  WhyChristmasDecor,
  xmasArt,
} from './ChristmasDecor'
import { uiIcons } from './icons'
import type { Profile } from '../types'

const DEMO_PROFILES: Record<string, Profile> = {
  rei: {
    name: 'Rei',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 0 },
  },
  ana: {
    name: 'Ana',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 2 },
  },
  bia: {
    name: 'Bia',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 4 },
  },
  caio: {
    name: 'Caio',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 6 },
  },
  duda: {
    name: 'Duda',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 8 },
  },
  edu: {
    name: 'Edu',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 10 },
  },
  lia: {
    name: 'Lia',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 12 },
  },
  rui: {
    name: 'Rui',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 14 },
  },
  nina: {
    name: 'Nina',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 16 },
  },
  teo: {
    name: 'Teo',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 18 },
  },
  ivo: {
    name: 'Ivo',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 20 },
  },
  zoe: {
    name: 'Zoe',
    joinedAt: Date.now() - 20_000,
    avatar: { character: 1 },
  },
}

// Back row (0-3), middle row (4-7), front row (8-11). The host sits in the
// front row so the crown and the host tag are clearly visible in the preview.
const DEMO_SEATS = {
  nina: 0,
  teo: 1,
  ivo: 2,
  zoe: 3,
  duda: 4,
  edu: 5,
  lia: 6,
  rui: 7,
  ana: 8,
  bia: 9,
  rei: 10,
  caio: 11,
}

type Props = {
  christmas: boolean
  onCreate: () => void
  onJoin: () => void
}

export function Landing({ christmas, onCreate, onJoin }: Props) {
  return (
    <div className="landing">
      {christmas && (
        <div className="xmas-roof" aria-hidden="true">
          <span className="xmas-lights" />
        </div>
      )}

      <header className="site-header">
        <a className="brand" href="./" aria-label="Sala 16 — início">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" />
          <span className="brand-name">
            SALA<span>16</span>
          </span>
        </a>
        <div className="header-actions">
          <button type="button" className="pbtn pbtn--ghost" onClick={onJoin}>
            <img className="btn-icon" src={uiIcons.link} alt="" />
            Entrar com código
          </button>
          <button type="button" className="pbtn pbtn--gold" onClick={onCreate}>
            <img className="btn-icon" src={uiIcons.play} alt="" />
            Criar sala
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          {christmas && <HeroChristmasDecor />}

          <div className="hero-copy">
            <p className="eyebrow">CINEMA PRIVADO · DIRETO NO NAVEGADOR</p>
            {christmas ? (
              <h1 className="hero-title hero-title--xmas" aria-label="Sala 16">
                <img className="hero-wordmark" src={xmasArt.logo} alt="" />
              </h1>
            ) : (
              <h1 className="hero-title">
                SALA<span>16</span>
              </h1>
            )}
            <p className="hero-lead">
              Compartilhe a tela com áudio, escolha seu personagem e assista junto — como se
              todos estivessem na mesma fileira.
            </p>
            <div className="hero-actions">
              <button type="button" className="pbtn pbtn--gold pbtn--big" onClick={onCreate}>
                <img className="btn-icon" src={uiIcons.play} alt="" />
                Abrir meu cinema
              </button>
              <button type="button" className="pbtn pbtn--big" onClick={onJoin}>
                <img className="btn-icon" src={uiIcons.link} alt="" />
                Tenho um código
              </button>
            </div>
            <ul className="hero-facts" aria-label="Destaques">
              <li>
                <img className="fact-icon" src={uiIcons.noAccount} alt="" />
                Sem conta
              </li>
              <li>
                <img className="fact-icon" src={uiIcons.people} alt="" />
                Até 12 pessoas
              </li>
              <li>
                <img className="fact-icon" src={uiIcons.sound} alt="" />
                Áudio do sistema
              </li>
              <li>
                <img className="fact-icon" src={uiIcons.brazil} alt="" />
                Funciona no Brasil
              </li>
            </ul>
          </div>

          <div className="hero-screen">
            <div className="preview-label">PRÉVIA DA SALA</div>
            <CinemaScene profiles={DEMO_PROFILES} seats={DEMO_SEATS} hostId="rei" demo interactive={false} />
            <p className="hero-screen-caption">
              A tela grande mostra a tela de quem estiver transmitindo. Clique nela para ir ao
              modo foco.
            </p>
            {christmas && <PreviewChristmasDecor />}
          </div>

        </section>

        <section className="feature-strip" aria-label="Como funciona">
          {christmas && <ChristmasFlakes variant="steps" />}
          <article className="feature-card panel">
            {christmas ? (
              <div className="feature-heading">
                <span className="feature-number">01</span>
                <img className="feature-icon" src={xmasArt.popcorn} alt="" />
                <h2>Crie a sala</h2>
              </div>
            ) : (
              <>
                <span className="feature-number">01</span>
                <h2>Crie a sala</h2>
              </>
            )}
            <p>Escolha seu nome e personagem. Você recebe um link e um código privado para chamar a galera.</p>
          </article>
          <article className="feature-card panel">
            {christmas ? (
              <div className="feature-heading">
                <span className="feature-number">02</span>
                <img className="feature-icon" src={xmasArt.filmReel} alt="" />
                <h2>Coloque na tela</h2>
              </div>
            ) : (
              <>
                <span className="feature-number">02</span>
                <h2>Coloque na tela</h2>
              </>
            )}
            <p>
              Qualquer pessoa da sala compartilha a tela inteira, uma janela ou uma aba — com o
              áudio junto. Quando mais de uma transmite, aparecem as abas Sala 1, Sala 2…
            </p>
          </article>
          <article className="feature-card panel">
            {christmas ? (
              <div className="feature-heading">
                <span className="feature-number">03</span>
                <img className="feature-icon" src={xmasArt.armchair} alt="" />
                <h2>Assista junto</h2>
              </div>
            ) : (
              <>
                <span className="feature-number">03</span>
                <h2>Assista junto</h2>
              </>
            )}
            <p>Cada pessoa escolhe um assento. A tela fica no cinema e pode virar foco ou tela cheia.</p>
          </article>
        </section>

        <section className="why panel">
          {christmas && <WhyChristmasDecor />}
          <div>
            <p className="eyebrow">FEITO PARA O QUE IMPORTA</p>
            <h2 className="section-title">QUALIDADE DE CINEMA, SEM INSTALAÇÃO</h2>
          </div>
          <div className="why-grid">
            <div>
              <strong>
                <img className="why-icon" src={uiIcons.fourK} alt="" />
                Até 4K 60fps
              </strong>
              <span>Escolha a resolução: 720p, 1080p ou 4K — sempre a 60fps.</span>
            </div>
            <div>
              <strong>
                <img className="why-icon" src={uiIcons.sound} alt="" />
                Áudio de verdade
              </strong>
              <span>O app confere se o áudio foi capturado antes de você começar.</span>
            </div>
            <div>
              <strong>
                <img className="why-icon" src={uiIcons.noAccount} alt="" />
                Sem conta
              </strong>
              <span>Quem assiste só abre o link ou digita o código. Nada de cadastro, download ou login.</span>
            </div>
            <div>
              <strong>
                <img className="why-icon" src={uiIcons.lock} alt="" />
                Privado por padrão
              </strong>
              <span>Sala por convite, sem catálogo público. O host controla quem fica.</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>SALA 16 · cinema compartilhado</span>
        <span>Criado por Marlon Vitorino · WebRTC · feito no Brasil</span>
      </footer>

      {christmas && <ChristmasGround variant="footer" />}
    </div>
  )
}
