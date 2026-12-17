import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from './ErrorBoundary'
import { Game } from './Game'
import { parsePack } from '../../content/validation'

function Story() {
  const pack = parsePack(document.getElementById('story-data')?.textContent ?? '')
  return <Game pack={pack} fromShare />
}
createRoot(document.getElementById('root')!).render(<ErrorBoundary><Story /></ErrorBoundary>)
