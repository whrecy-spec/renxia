export const isOffline = typeof location !== 'undefined' && location.protocol === 'file:'
export const routes = isOffline
  ? { home: '#home', editor: '#editor', player: '#player', preview: '#preview', featured: '#featured' }
  : { home: './index.html', editor: './editor.html', player: './player.html', preview: './player.html#preview', featured: './player.html#featured' }
export type PlayerMode = 'player' | 'preview' | 'featured'
export function playerMode(): PlayerMode {
  if (location.hash === '#preview') return 'preview'
  if (location.hash === '#featured') return 'featured'
  return 'player'
}
