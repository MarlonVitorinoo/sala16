import { DOWNLOADS } from '../lib/downloads'

function MonitorIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      <rect x="2" y="3" width="12" height="7" fill="currentColor" opacity="0.3" />
      <rect x="3" y="4" width="4" height="1" fill="currentColor" opacity="0.65" />
      <g fill="currentColor">
        <rect x="1" y="2" width="14" height="1" />
        <rect x="1" y="10" width="14" height="1" />
        <rect x="1" y="2" width="1" height="9" />
        <rect x="14" y="2" width="1" height="9" />
        <rect x="7" y="11" width="2" height="2" />
        <rect x="4" y="13" width="8" height="1" />
      </g>
    </svg>
  )
}

function HandheldIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      <rect x="4" y="3" width="8" height="5" fill="currentColor" opacity="0.3" />
      <g fill="currentColor">
        <rect x="2" y="1" width="12" height="1" />
        <rect x="2" y="14" width="12" height="1" />
        <rect x="2" y="1" width="1" height="14" />
        <rect x="13" y="1" width="1" height="14" />
        <rect x="4" y="10" width="3" height="1" />
        <rect x="5" y="9" width="1" height="3" />
        <rect x="10" y="9" width="1" height="1" />
        <rect x="12" y="9" width="1" height="1" />
        <rect x="11" y="10" width="1" height="1" />
        <rect x="11" y="11" width="1" height="1" />
      </g>
      <rect x="6" y="12" width="4" height="1" fill="currentColor" opacity="0.35" />
    </svg>
  )
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
      <rect x="5" y="3" width="6" height="9" fill="currentColor" opacity="0.3" />
      <g fill="currentColor">
        <rect x="4" y="1" width="8" height="1" />
        <rect x="4" y="14" width="8" height="1" />
        <rect x="4" y="1" width="1" height="14" />
        <rect x="11" y="1" width="1" height="14" />
        <rect x="7" y="5" width="1" height="5" />
        <rect x="8" y="6" width="1" height="3" />
        <rect x="9" y="7" width="1" height="1" />
      </g>
    </svg>
  )
}

export function DownloadSection() {
  return (
    <section className="downloads" aria-labelledby="downloads-title">
      <div className="downloads-head">
        <p className="eyebrow">APPS OPCIONAIS</p>
        <h2 className="section-title" id="downloads-title">
          LEVE O SALA 16 COM VOCÊ
        </h2>
      </div>

      <div className="downloads-grid">
        <article className="dl-card dl-card--rec">
          <span className="dl-stamp">RECOMENDADO</span>
          <span className="dl-platform">WINDOWS</span>
          <div className="dl-icon">
            <MonitorIcon />
          </div>
          <h3 className="dl-name">Instalador</h3>
          <p className="dl-benefit">Vira app de verdade, com atalho no menu Iniciar.</p>
          <p className="dl-meta">Windows 10/11 · ≈ 130 MB · atualiza sozinho</p>
          <a className="pbtn pbtn--gold pbtn--wide dl-cta" href={DOWNLOADS.setup}>
            BAIXAR INSTALADOR
          </a>
        </article>

        <article className="dl-card">
          <span className="dl-platform">WINDOWS</span>
          <div className="dl-icon">
            <HandheldIcon />
          </div>
          <h3 className="dl-name">Portable</h3>
          <p className="dl-benefit">Um arquivo só: roda sem instalar e sem deixar rastro.</p>
          <p className="dl-meta">Windows 10/11 · ≈ 118 MB · sem instalar</p>
          <a className="pbtn pbtn--ghost pbtn--wide dl-cta" href={DOWNLOADS.portable}>
            BAIXAR PORTABLE
          </a>
        </article>

        <article className="dl-card dl-card--teal">
          <span className="dl-platform">ANDROID</span>
          <div className="dl-icon">
            <PhoneIcon />
          </div>
          <h3 className="dl-name">APK</h3>
          <p className="dl-benefit">Leva a transmissão no bolso, sem precisar de PC.</p>
          <p className="dl-meta">Android 10+ · ≈ 10 MB · transmite a tela do celular</p>
          <a className="pbtn pbtn--teal pbtn--wide dl-cta" href={DOWNLOADS.apk}>
            BAIXAR APK
          </a>
        </article>
      </div>

      <div className="downloads-foot">
        <p className="dl-note">
          Quem só assiste não precisa instalar nada. O instalador se atualiza sozinho; o portable
          não.
        </p>
        <a className="dl-all" href={DOWNLOADS.releases}>
          Todas as versões →
        </a>
      </div>
    </section>
  )
}
