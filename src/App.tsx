import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Landing } from './components/Landing'
import { Setup } from './components/Setup'
import { Cinema } from './components/Cinema'
import { ChristmasSnow, useChristmasSeason } from './components/Christmas'
import { SalaSession } from './lib/room'
import { inviteUrl, roomIdFromHash } from './lib/ids'
import type { Profile } from './types'

type Route =
  | { name: 'landing' }
  | { name: 'setup'; mode: 'create' | 'join'; roomId?: string; error?: string }
  | { name: 'connecting'; mode: 'create' | 'join'; roomId?: string; profile: Profile }
  | { name: 'cinema'; session: SalaSession }

export default function App() {
  const [route, setRoute] = useState<Route>(() => {
    const roomId = roomIdFromHash()
    return roomId ? { name: 'setup', mode: 'join', roomId } : { name: 'landing' }
  })
  const christmas = useChristmasSeason()

  useEffect(() => {
    document.documentElement.classList.toggle('christmas', christmas)
    return () => document.documentElement.classList.remove('christmas')
  }, [christmas])

  useEffect(() => {
    const onHashChange = () => {
      if (route.name === 'cinema' || route.name === 'connecting') return
      const roomId = roomIdFromHash()
      setRoute(roomId ? { name: 'setup', mode: 'join', roomId } : { name: 'landing' })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [route.name])

  useEffect(() => {
    if (route.name === 'landing' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [route.name])

  const enter = async (profile: Profile, mode: 'create' | 'join', roomId?: string) => {
    setRoute({ name: 'connecting', mode, roomId, profile })
    try {
      const session = await SalaSession.create({ mode, roomId, profile })
      window.history.replaceState(null, '', inviteUrl(session.self.roomId))
      setRoute({ name: 'cinema', session })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível abrir a sala.'
      setRoute({ name: 'setup', mode, roomId, error: message })
    }
  }

  const leave = async (session: SalaSession) => {
    try {
      await session.leave()
    } catch {
      // Leaving is idempotent from the UI's perspective.
    }
    // A full reload is intentional. It releases every peer connection, relay
    // socket and screen-capture track the previous room owned. Without this,
    // leaving and immediately creating another room could leave the browser
    // holding a stale capture and block the next share.
    window.location.replace(`${window.location.pathname}${window.location.search}`)
  }

  let screen: ReactNode

  if (route.name === 'landing') {
    screen = (
      <Landing
        christmas={christmas}
        onCreate={() => setRoute({ name: 'setup', mode: 'create' })}
        onJoin={() => setRoute({ name: 'setup', mode: 'join' })}
      />
    )
  } else if (route.name === 'setup') {
    screen = (
      <Setup
        mode={route.mode}
        initialRoomId={route.roomId}
        serverError={route.error}
        onBack={() => {
          window.history.replaceState(null, '', window.location.pathname)
          setRoute({ name: 'landing' })
        }}
        onEnter={(profile, roomId) => void enter(profile, route.mode, roomId)}
      />
    )
  } else if (route.name === 'connecting') {
    screen = (
      <div className="connecting-screen">
        <div className="connecting-card panel">
          <div className="projector" aria-hidden="true">
            <span className="projector-beam" />
            <span className="projector-body" />
          </div>
          <h1 className="pixel-title small">ABRINDO O CINEMA</h1>
          <p className="muted">
            {route.mode === 'create'
              ? 'Preparando sua sala privada...'
              : 'Encontrando a sala e os outros personagens...'}
          </p>
          <div className="loading-bar" aria-hidden="true">
            <span />
          </div>
          <p className="tiny muted">Isso pode levar alguns segundos em redes mais restritas.</p>
        </div>
      </div>
    )
  } else {
    screen = <Cinema session={route.session} onLeave={() => void leave(route.session)} />
  }

  return (
    <>
      {christmas && route.name !== 'cinema' && <ChristmasSnow />}
      {screen}
    </>
  )
}
