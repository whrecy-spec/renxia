import { afterEach, describe, expect, it } from 'vitest'
import http from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createSyncServer } from '../../../server/sync-server'
import { authoringFixture } from '../../fixtures/characters'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup() })
async function harness() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'shanhai-sync-'))
  const server = await createSyncServer({ dataDir: path.join(dir, 'data'), distDir: path.join(dir, 'dist'), port: 5280 })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  const request = (route: string, { method = 'GET', data, token, host, origin }: { method?: string; data?: unknown; token?: string; host?: string; origin?: string } = {}) => new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: route.startsWith('/') ? route : `/api/sync/${route}`, method, headers: { Host: host || `127.0.0.1:${port}`, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(origin ? { Origin: origin } : {}) } }, (res) => {
      let text = ''; res.on('data', (d) => { text += d }); res.on('end', () => { let body; try { body = JSON.parse(text) } catch { body = text }; resolve({ status: res.statusCode!, body }) })
    }); req.on('error', reject); if (data !== undefined) req.write(JSON.stringify(data)); req.end()
  })
  cleanups.push(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); await rm(dir, { recursive: true, force: true }) })
  return { server, dir, request }
}
describe('私人同步 HTTP 服务', () => {
  it('未配对读不到稿件；远程不能取得本机权限；外站请求拒绝', async () => {
    const { request } = await harness()
    expect((await request('document')).status).toBe(401)
    expect((await request('local-session', { method: 'POST', data: {}, host: '10.0.0.2:5280' })).status).toBe(403)
    expect((await request('local-session', { method: 'POST', data: {}, origin: 'https://other.example' })).status).toBe(403)
    expect((await request('info', { host: 'rebound.example' })).status).toBe(403)
    expect((await request('info', { host: '10.rebound.example' })).status).toBe(403)
    expect((await request('info', { host: '10.0.0.2:5280' })).body.localAdmin).toBe(false)
  })
  it('配对单次生效、两端往返、并发版本冲突、备份与撤销权限', async () => {
    const { request, dir } = await harness()
    const desktop = (await request('local-session', { method: 'POST', data: {} })).body
    const token = desktop.token
    const pairing = (await request('pairing', { method: 'POST', data: {}, token })).body
    expect(pairing.code).toMatch(/^\d{6}$/)
    const phone = (await request('connect', { method: 'POST', data: { code: pairing.code, name: '测试手机' }, host: '10.0.0.2:5280' })).body
    expect(phone.token).toHaveLength(43)
    expect((await request('connect', { method: 'POST', data: { code: pairing.code } })).status).toBe(403)
    const first = await request('document', { method: 'PUT', data: { baseRevision: 0, pack: authoringFixture }, token })
    expect(first.body.revision).toBe(1)
    const revision = (await request('document', { token: phone.token })).body
    expect(revision.pack.title).toBe(authoringFixture.title)
    const changed = { ...authoringFixture, title: '手机续稿' }
    const both = await Promise.all([
      request('document', { method: 'PUT', data: { baseRevision: 1, pack: changed }, token: phone.token }),
      request('document', { method: 'PUT', data: { baseRevision: 1, pack: { ...changed, title: '电脑续稿' } }, token }),
    ])
    expect(both.map((r) => r.status).sort()).toEqual([200, 409])
    expect((await request('document', { token })).body.revision).toBe(2)
    const backups = (await request('backups', { token })).body
    expect(backups).toHaveLength(1)
    expect((await request(`backups/${backups[0].id}`, { token })).body.pack.title).toBe(authoringFixture.title)
    const disk = await readFile(path.join(dir, 'data', 'state.json'), 'utf8')
    expect(disk).not.toContain(phone.token)
    expect(disk).not.toContain(token)
    await request(`devices/${phone.deviceId}`, { method: 'DELETE', token })
    expect((await request('document', { token: phone.token })).status).toBe(401)
  })
  it('坏稿件不会改变版本，配对码有尝试限额，备份路径不能越界', async () => {
    const { request } = await harness()
    const { token } = (await request('local-session', { method: 'POST', data: {} })).body
    expect((await request('document', { method: 'PUT', data: { baseRevision: 0, pack: {} }, token })).status).toBe(400)
    expect((await request('document', { token })).body.revision).toBe(0)
    expect((await request('backups/%2e%2e%2fstate.json', { token })).status).toBe(400)
    let last
    for (let i = 0; i < 7; i++) last = await request('connect', { method: 'POST', data: { code: '000000' } })
    expect(last?.status).toBe(429)
  })
  it('重启从磁盘恢复稿件、版本与设备；损坏原文件不静默重置', async () => {
    const { request, dir, server } = await harness()
    const { token } = (await request('local-session', { method: 'POST', data: {} })).body
    await request('document', { method: 'PUT', data: { baseRevision: 0, pack: authoringFixture }, token })
    await new Promise<void>((resolve) => server.close(() => resolve()))
    // close 事件会移除本进程的锁，显式等待文件移除完成。
    const { unlink } = await import('node:fs/promises'); await unlink(path.join(dir, 'data', 'server.lock')).catch(() => {})
    const reopened = await createSyncServer({ dataDir: path.join(dir, 'data'), distDir: path.join(dir, 'dist'), port: 5280 })
    expect(JSON.parse(await readFile(path.join(dir, 'data', 'state.json'), 'utf8')).document.pack).toEqual(authoringFixture)
    await new Promise<void>((resolve) => reopened.close(() => resolve()))
    await unlink(path.join(dir, 'data', 'server.lock')).catch(() => {})
    await writeFile(path.join(dir, 'data', 'state.json'), '{broken')
    await expect(createSyncServer({ dataDir: path.join(dir, 'data'), distDir: path.join(dir, 'dist'), port: 5280 })).rejects.toThrow()
    expect(await readFile(path.join(dir, 'data', 'state.json'), 'utf8')).toBe('{broken')
  })
})
