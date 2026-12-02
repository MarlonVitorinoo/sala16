import '@fontsource/vt323'
import '@fontsource/press-start-2p'
import { createRoot } from 'react-dom/client'
import App from './App'
import { isChristmasSeason } from './components/Christmas'
import './styles.css'

document.documentElement.classList.toggle('christmas', isChristmasSeason())

// Intentionally no <StrictMode>: joining a Trystero room is a side effect and
// the dev double-mount would join the same room twice.
createRoot(document.getElementById('root')!).render(<App />)
