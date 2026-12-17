import { selfHost } from './scripts/self-host.mjs'
import { workshop } from './src/instance/settings'
import { noticePlugin } from './scripts/notices.mjs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { platformPlugin } from './scripts/bundles.mjs'

export default defineConfig({
  base: './',
  publicDir: false,
  envDir: false,
  plugins: [selfHost(), platformPlugin(), react(), noticePlugin()],
  server: {
    host: '127.0.0.1', port: workshop.editorPort, strictPort: true,
    proxy: { '/api/sync': { target: 'http://127.0.0.1:' + (process.env[workshop.syncPortEnv] || workshop.syncPort), changeOrigin: false } },
    fs: { deny: ['**/sync.local.json', '**/.self-host/*.json', '.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/.sync-data/**', '**/dist-share/**', '**/private/**', '**/backups/**'] },
    watch: { ignored: ['**/sync.local.json', '**/.self-host/**', '**/.sync-data/**', '**/dist-*/**', '**/private/**'] },
  },
  build: { rollupOptions: { input: ['index.html', 'editor.html', 'player.html'] } },
})
