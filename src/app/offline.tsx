import { createRoot } from 'react-dom/client'
import { Home } from './Home'
import Editor from '../editor/App'
import Player from './Player'
import { ErrorBoundary } from '../player/portable/ErrorBoundary'
import { playerMode } from './routes'

// 文件版仅用同一文件的哈希导航，让浏览器按文件隔离的存储也能正常预览。
window.addEventListener('hashchange', () => window.location.reload())
const view = location.hash.slice(1)
const page = view === 'editor' ? <Editor />
  : ['player', 'preview', 'featured'].includes(view)
    ? <ErrorBoundary><Player mode={playerMode()} /></ErrorBoundary> : <Home />
createRoot(document.getElementById('root')!).render(page)
