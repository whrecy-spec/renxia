import http, { type IncomingMessage, type ServerResponse } from 'node:http'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, unlink, writeFile, stat, open } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { isIP } from 'node:net'
import QRCode from 'qrcode'
import { validatePackShape } from '../src/instance/validation'
import { workshop } from '../src/instance/settings'
import type { ContentPack } from '../src/core/types'
import type { SyncBackup, SyncDocument } from '../src/sync/protocol'

const MAX_BODY = 25 * 1024 * 1024
type Device = { id: string; hash: string; name: string; createdAt: string }
type DiskState = { version: 1; serviceId: string; document: SyncDocument; devices: Device[] }
class ApiError extends Error { constructor(public status: number, message: string) { super(message) } }
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const localHost = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host)
const loopback = (ip = '') => ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1'
const privateIp = (host: string) => isIP(host) === 4 && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
function desktop(req: IncomingMessage) {
  try { return loopback(req.socket.remoteAddress) && localHost(new URL(`http://${req.headers.host}`).hostname) } catch { return false }
}
function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' })
  res.end(JSON.stringify(value))
}
async function body(req: IncomingMessage): Promise<Record<string, any>> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new ApiError(415, '请求格式需要为 JSON')
  const chunks: Buffer[] = []; let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new ApiError(413, '稿件超过 25 MB，请先拆分作品或导出备份')
    chunks.push(chunk)
  }
  try { const data = JSON.parse(Buffer.concat(chunks).toString()); if (!data || Array.isArray(data) || typeof data !== 'object') throw 0; return data } catch { throw new ApiError(400, '请求内容无法读取') }
}
function checkPack(value: unknown): asserts value is ContentPack {
  if (!validatePackShape(value) || value.schemaVersion !== 1 || typeof value.packId !== 'string' || typeof value.title !== 'string') throw new ApiError(400, '稿件结构不完整，未写入同步稿')
}

export async function createSyncServer(options: { dataDir: string; distDir: string; port: number }) {
  const { dataDir, distDir, port } = options
  await mkdir(path.join(dataDir, 'backups'), { recursive: true })
  // 单写入进程：避免两次启动同时操作同一稿件目录。
  const lockPath = path.join(dataDir, 'server.lock')
  let lock
  try { lock = await open(lockPath, 'wx') } catch {
    try { const pid = Number(await readFile(lockPath, 'utf8')); process.kill(pid, 0); throw new Error('同步服务已在运行，请勿重复启动。') }
    catch (error: any) { if (error.code !== 'ESRCH') throw error; await unlink(lockPath); lock = await open(lockPath, 'wx') }
  }
  await lock.writeFile(String(process.pid)); await lock.close()
  const statePath = path.join(dataDir, 'state.json')
  const persist = async (next: DiskState) => {
    const temporary = path.join(dataDir, `state-${randomUUID()}.tmp`)
    await writeFile(temporary, JSON.stringify(next), { mode: 0o600 })
    await rename(temporary, statePath)
  }
  let state: DiskState
  try {
    state = JSON.parse(await readFile(statePath, 'utf8'))
    if (state.version !== 1 || !state.serviceId || !Number.isSafeInteger(state.document?.revision) || !Array.isArray(state.devices)) throw new Error('同步目录中的数据不完整，请保留文件并检查备份。')
    if (state.document.pack) checkPack(state.document.pack)
  } catch (error: any) {
    if (error.code !== 'ENOENT') { await unlink(lockPath); throw error }
    state = { version: 1, serviceId: randomUUID(), document: { revision: 0, pack: null, updatedAt: null, deviceName: '' }, devices: [] }
    await persist(state)
  }
  let queue = Promise.resolve()
  function exclusive<T>(action: () => Promise<T>): Promise<T> {
    const result = queue.then(action)
    queue = result.then(() => {}, () => {})
    return result
  }
  let pairing: { code: string; secret: string; until: number } | null = null
  const attempts = new Map<string, { count: number; since: number }>()
  const urls = () => {
    const ips = Object.values(os.networkInterfaces()).flatMap((n) => n ?? []).filter((n) => n.family === 'IPv4' && !n.internal && privateIp(n.address)).map((n) => n.address)
    return [...new Set(ips)].map((ip) => `http://${ip}:${port}/editor.html`)
  }
  const auth = (req: IncomingMessage) => {
    const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{40,})$/)?.[1]
    const device = token ? state.devices.find((d) => d.hash === digest(token)) : undefined
    if (!device) throw new ApiError(401, '本机尚未配对，或连接权限已被取消，请重新配对。')
    return device
  }
  const archive = async (pack: ContentPack, reason: string, revision: number) => {
    const id = `${Date.now()}-${randomUUID()}.json`
    const metadata: SyncBackup = { id, title: pack.title, savedAt: new Date().toISOString(), reason, revision }
    await writeFile(path.join(dataDir, 'backups', id), JSON.stringify({ ...metadata, pack }), { mode: 0o600 })
    const files = (await readdir(path.join(dataDir, 'backups'))).filter((f) => /^\d+-[a-f\d-]+\.json$/.test(f)).sort().reverse()
    // 保留最近 100 份完整备份，清理失败不影响原稿保存。
    for (const old of files.slice(100)) await unlink(path.join(dataDir, 'backups', old)).catch(() => {})
    return metadata
  }
  const api = async (req: IncomingMessage, res: ServerResponse, pathname: string) => {
    let host: URL
    try { host = new URL(`http://${req.headers.host}`) } catch { throw new ApiError(403, '地址不受支持') }
    if (!localHost(host.hostname) && !privateIp(host.hostname)) throw new ApiError(403, '请使用电脑显示的局域网地址连接')
    if (req.headers.origin && new URL(req.headers.origin).host !== host.host) throw new ApiError(403, '仅允许从本编辑器访问同步稿')
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, '请从本编辑器操作')
    if (req.method === 'GET' && pathname === '/api/sync/info') {
      send(res, 200, { serviceId: state.serviceId, computer: os.hostname(), localAdmin: desktop(req), urls: urls() }); return
    }
    if (req.method === 'POST' && pathname === '/api/sync/local-session') {
      if (!desktop(req)) throw new ApiError(403, '请在电脑本机的编辑器上开启同步')
      await body(req)
      const session = await exclusive(async () => {
        const token = randomBytes(32).toString('base64url'), id = randomUUID(), name = '创作电脑'
        const next = { ...state, devices: [...state.devices, { id, name, hash: digest(token), createdAt: new Date().toISOString() }] }
        await persist(next); state = next
        return { token, deviceId: id, serviceId: state.serviceId, name }
      })
      send(res, 200, session); return
    }
    if (req.method === 'POST' && pathname === '/api/sync/connect') {
      const input = await body(req)
      const ip = req.socket.remoteAddress ?? 'unknown'; const now = Date.now()
      const globalKey = 'all'
      for (const key of [ip, globalKey]) {
        let rate = attempts.get(key)
        if (!rate || now - rate.since > 60000) { rate = { count: 0, since: now }; attempts.set(key, rate) }
        rate.count++
        if (rate.count > (key === globalKey ? 30 : 6)) throw new ApiError(429, '尝试次数过多，请一分钟后再配对')
      }
      const session = await exclusive(async () => {
        if (!pairing || pairing.until < now || !(typeof input.code === 'string' && (input.code === pairing.code || input.code === pairing.secret))) throw new ApiError(403, '配对码不正确或已过期，请在电脑上重新生成')
        const token = randomBytes(32).toString('base64url'), id = randomUUID()
        const name = typeof input.name === 'string' ? input.name.trim().slice(0, 32) || '手机' : '手机'
        const next = { ...state, devices: [...state.devices, { id, name, hash: digest(token), createdAt: new Date().toISOString() }] }
        await persist(next); state = next; pairing = null
        return { token, deviceId: id, serviceId: state.serviceId, name }
      })
      send(res, 200, session); return
    }
    const device = auth(req)
    if (req.method === 'POST' && pathname === '/api/sync/pairing') {
      if (!desktop(req)) throw new ApiError(403, '请在电脑本机生成手机连接')
      await body(req)
      const active = { code: String(randomInt(100000, 1000000)), secret: randomBytes(24).toString('base64url'), until: Date.now() + 10 * 60000 }
      pairing = active
      const links = await Promise.all(urls().map(async (url) => {
        const link = `${url}#pair=${active.secret}`
        return { url: link, qr: await QRCode.toDataURL(link, { errorCorrectionLevel: 'M', width: 240, margin: 4 }) }
      }))
      send(res, 200, { code: active.code, expiresAt: new Date(active.until).toISOString(), links }); return
    }
    if (req.method === 'GET' && pathname === '/api/sync/document') { send(res, 200, state.document); return }
    if (req.method === 'PUT' && pathname === '/api/sync/document') {
      const input = await body(req); checkPack(input.pack)
      if (!Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0) throw new ApiError(400, '缺少有效的稿件版本')
      const result = await exclusive(async () => {
        if (!state.devices.some((d) => d.id === device.id)) throw new ApiError(401, '连接已被取消')
        if (input.baseRevision !== state.document.revision) return { conflict: true, document: state.document }
        if (JSON.stringify(input.pack) === JSON.stringify(state.document.pack)) return { conflict: false, document: state.document }
        if (state.document.pack) await archive(state.document.pack, '更新前的同步稿', state.document.revision)
        const document: SyncDocument = { revision: state.document.revision + 1, pack: input.pack, updatedAt: new Date().toISOString(), deviceName: device.name }
        const next = { ...state, document }; await persist(next); state = next
        return { conflict: false, document }
      })
      send(res, result.conflict ? 409 : 200, result.document); return
    }
    if (req.method === 'POST' && pathname === '/api/sync/backups') {
      const input = await body(req); checkPack(input.pack)
      const backup = await exclusive(() => archive(input.pack, '处理冲突前保留的本机稿', state.document.revision))
      send(res, 200, backup); return
    }
    if (req.method === 'GET' && pathname === '/api/sync/backups') {
      const files = (await readdir(path.join(dataDir, 'backups'))).filter((f) => /^\d+-[a-f\d-]+\.json$/.test(f)).sort().reverse()
      const backups = await Promise.all(files.slice(0, 100).map(async (f) => {
        try { const { pack, ...metadata } = JSON.parse(await readFile(path.join(dataDir, 'backups', f), 'utf8')); return metadata } catch { return null }
      }))
      send(res, 200, backups.filter(Boolean)); return
    }
    if (req.method === 'GET' && pathname.startsWith('/api/sync/backups/')) {
      const id = pathname.slice('/api/sync/backups/'.length)
      if (!/^\d+-[a-f\d-]+\.json$/.test(id)) throw new ApiError(400, '备份编号无效')
      const saved = JSON.parse(await readFile(path.join(dataDir, 'backups', id), 'utf8'))
      send(res, 200, saved); return
    }
    if (req.method === 'GET' && pathname === '/api/sync/devices') { send(res, 200, state.devices.map(({ hash, ...d }) => d)); return }
    if (req.method === 'DELETE' && pathname.startsWith('/api/sync/devices/')) {
      const id = pathname.slice('/api/sync/devices/'.length)
      if (!desktop(req) && id !== device.id) throw new ApiError(403, '只有电脑可取消其他设备的连接')
      await exclusive(async () => { const next = { ...state, devices: state.devices.filter((d) => d.id !== id) }; await persist(next); state = next })
      send(res, 200, { ok: true }); return
    }
    throw new ApiError(404, '没有找到这个同步操作')
  }
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
      if (pathname.startsWith('/api/sync/')) { await api(req, res, pathname); return }
      if (!['GET', 'HEAD'].includes(req.method ?? '')) throw new ApiError(405, '不支持的操作')
      const target = path.resolve(distDir, `.${pathname === '/' ? workshop.landing : pathname}`)
      if (!target.startsWith(path.resolve(distDir) + path.sep)) throw new ApiError(403, '不允许访问此路径')
      const file = await stat(target)
      if (!file.isFile()) throw new ApiError(404, '页面不存在')
      const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg' }
      res.writeHead(200, { 'Content-Type': mime[path.extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': file.size, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' })
      if (req.method === 'HEAD') res.end(); else createReadStream(target).pipe(res)
    } catch (error: any) {
      if (!res.headersSent) send(res, error instanceof ApiError ? error.status : error.code === 'ENOENT' ? 404 : 500, { error: error instanceof ApiError ? error.message : '同步服务暂时无法完成保存，原稿未被替换。请检查电脑磁盘并重试。' })
      else res.end()
    }
  })
  server.requestTimeout = 20000; server.headersTimeout = 15000
  server.once('close', () => { void unlink(lockPath).catch(() => {}) })
  return server
}
