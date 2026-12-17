import { createRoot } from 'react-dom/client'
import PlayerApp from './Player'
import { ErrorBoundary } from '../player/portable/ErrorBoundary'
import { playerMode } from './routes'

createRoot(document.getElementById('root')!).render(<ErrorBoundary><PlayerApp mode={playerMode()} /></ErrorBoundary>)
