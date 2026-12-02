import armchair from '../assets/xmas/armchair.png'
import filmReel from '../assets/xmas/film-reel.png'
import garland from '../assets/xmas/garland-bow.png'
import gifts from '../assets/xmas/gifts.png'
import hat from '../assets/xmas/hat.png'
import lantern from '../assets/xmas/lantern.png'
import logo from '../assets/xmas/logo-sala16.png'
import popcorn from '../assets/xmas/popcorn.png'
import snowflakeLarge from '../assets/xmas/snowflake-large.png'
import snowflakeMid from '../assets/xmas/snowflake-mid.png'
import snowflakeSmall from '../assets/xmas/snowflake-small.png'
import tree from '../assets/xmas/tree.png'

export const xmasArt = {
  armchair,
  filmReel,
  garland,
  gifts,
  hat,
  lantern,
  logo,
  popcorn,
  tree,
}

type FlakesProps = {
  variant: 'hero' | 'steps' | 'why'
}

export function ChristmasFlakes({ variant }: FlakesProps) {
  return (
    <div className={`xmas-decor xmas-flakes xmas-flakes--${variant}`} aria-hidden="true">
      <img className="xmas-snowflake xmas-snowflake--large" src={snowflakeLarge} alt="" />
      <img className="xmas-snowflake xmas-snowflake--mid" src={snowflakeMid} alt="" />
      <img className="xmas-snowflake xmas-snowflake--small" src={snowflakeSmall} alt="" />
    </div>
  )
}

export function HeroChristmasDecor() {
  return (
    <div className="xmas-decor xmas-hero-decor" aria-hidden="true">
      <img className="xmas-tree" src={tree} alt="" />
      <img className="xmas-tree-gifts" src={gifts} alt="" />
      <ChristmasFlakes variant="hero" />
    </div>
  )
}

export function PreviewChristmasDecor() {
  return (
    <div className="xmas-decor xmas-preview-decor" aria-hidden="true">
      <span className="xmas-ice xmas-ice--preview" />
      <img className="xmas-garland" src={garland} alt="" />
      <img className="xmas-preview-hat" src={hat} alt="" />
      <img className="xmas-lantern xmas-lantern--left" src={lantern} alt="" />
      <img className="xmas-lantern xmas-lantern--right" src={lantern} alt="" />
    </div>
  )
}

export function WhyChristmasDecor() {
  return (
    <div className="xmas-decor xmas-why-decor" aria-hidden="true">
      <img className="xmas-film-reel" src={filmReel} alt="" />
      <img className="xmas-why-gifts" src={gifts} alt="" />
      <ChristmasFlakes variant="why" />
    </div>
  )
}

export function ChristmasGround({ variant }: { variant: 'footer' }) {
  return <span className={`xmas-ground xmas-ground--${variant}`} aria-hidden="true" />
}
