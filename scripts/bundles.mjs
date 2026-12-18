import { offlinePlugins, finishScript } from './runtime-notices.mjs'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const runtime = 'virtual:player-bundle'

// 不遍历静态目录，只把独立入口实际引用的资源收进内存。
export async function makeBundle(entry, offline = false) {
  const result = await build({
    root, configFile: false, envFile: false, publicDir: false, logLevel: 'error', mode: 'production',
    // The editor can request this nested production build while Vite itself runs in dev mode.
    // Never pair the development jsxDEV transform with the production React runtime.
    esbuild: { jsx: 'automatic', jsxDev: false },
    plugins: [react(), ...offlinePlugins(offline), ...(offline ? [platformPlugin()] : [])],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false, minify: 'esbuild', cssCodeSplit: false, sourcemap: false, target: 'es2022',
      lib: { entry: resolve(root, entry), name: 'Shanhai', formats: ['iife'] },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  })
  const files = (Array.isArray(result) ? result : [result]).flatMap(r => r.output)
  const chunks = files.filter(f => f.type === 'chunk')
  if (chunks.length !== 1 || files.some(f => f.type === 'asset' && !f.fileName.endsWith('.css'))) {
    throw new Error('独立版存在额外文件，请检查新增静态依赖')
  }
  return { js: finishScript(chunks[0].code), css: files.filter(f => f.type === 'asset').map(f => f.source).join('\n') }
}

export function platformPlugin() {
  return {
    name: 'shanhai-portable-player',
    resolveId(id) { if (id === runtime) return '\0' + runtime },
    async load(id) {
      if (id !== '\0' + runtime) return
      const value = process.env.VITEST ? { css: '', js: '' } : await makeBundle('src/player/portable/standalone.tsx')
      return 'export default ' + JSON.stringify(value)
    },
    // 修改播放器后让开发模式下的导出也使用最新代码。
    handleHotUpdate({ file, server }) {
      if (!/[\\/]src[\\/](player|core|content|assets)[\\/]|[\\/]src[\\/]style\.css/.test(file)) return
      const mod = server.moduleGraph.getModuleById('\0' + runtime)
      if (mod) server.moduleGraph.invalidateModule(mod)
    },
  }
}
