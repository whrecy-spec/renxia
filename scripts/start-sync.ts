import { workshop } from '../src/instance/settings'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSyncServer } from '../server/sync-server'
import http from 'node:http'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env[workshop.syncPortEnv] || workshop.syncPort)
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('同步端口无效')
const server = await createSyncServer({ dataDir: path.join(root, '.sync-data'), distDir: path.join(root, 'dist'), port })
server.on('error', (error: any) => { console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被占用；若已开启手机同步，请使用原窗口。` : error.message); process.exitCode = 1; server.close() })
// 开发与局域网入口保持同源，避免换端口后找不到原稿。
const desktopServer = http.createServer((req, res) => { server.emit('request', req, res) })
desktopServer.on('error', (error: any) => { if (error.code !== 'EADDRINUSE') console.error('桌面入口未能开启：' + error.message) })
server.listen(port, '0.0.0.0', () => {
  if (port !== workshop.editorPort) desktopServer.listen(workshop.editorPort, '127.0.0.1')
  console.log(`手机同步已开启。电脑打开 http://127.0.0.1:${workshop.editorPort}/editor.html ，点「手机同步」生成配对码。请保持此进程运行。`)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => {
  desktopServer.close()
  server.close(() => process.exit(0))
})
