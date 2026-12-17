import { describe, expect, it } from 'vitest'
import { authoringFixture } from '../../fixtures/characters'
import type { ContentPack } from '../../../src/core/types'
import type { SyncCheckpoint, SyncDocument, SyncSession } from '../../../src/sync/protocol'
import { SyncController, SyncError, type SyncTransport } from '../../../src/editor/sync/client'
import { draftDifferences } from '../../../src/editor/sync/differences'

const session: SyncSession = { token: 'test-token', deviceId: 'phone', serviceId: 'test', name: '手机' }
const doc = (pack: ContentPack | null, revision = 1): SyncDocument => ({ pack, revision, updatedAt: null, deviceName: '电脑' })
const pack = (title: string): ContentPack => ({ ...structuredClone(authoringFixture), title })
function setup({ initial = null, local = pack('原稿'), draft = true }: { initial?: SyncCheckpoint | null; local?: ContentPack; draft?: boolean } = {}) {
  let current = local, remote = initial?.base ?? doc(null, 0), saved: SyncCheckpoint | null = initial
  let offline = false, canSave = true, paused = false
  const backups: ContentPack[] = []
  const net: SyncTransport = {
    read: async () => { if (offline) throw new SyncError(0, '离线'); return structuredClone(remote) },
    write: async (_, value, revision) => {
      if (revision !== remote.revision) throw new SyncError(409, '版本冲突', remote)
      if (remote.pack) backups.push(remote.pack)
      remote = doc(structuredClone(value), revision + 1); return structuredClone(remote)
    }, archive: async (_, value) => { backups.push(structuredClone(value)) },
  }
  const controller = new SyncController({ initial, getLocal: () => current, applyRemote: (p) => { if (!canSave) return false; current = p; return true }, hasDraft: () => draft, paused: () => paused, save: (c) => { saved = c }, transport: net })
  return { controller, net, backups, get current() { return current }, set current(p: ContentPack) { current = p }, get remote() { return remote }, set remote(p: SyncDocument) { remote = p }, get saved() { return saved }, offline: () => { offline = true }, online: () => { offline = false }, noStorage: () => { canSave = false }, pause: () => { paused = true } }
}

describe('跨设备同步不会覆盖新输入与冲突稿', () => {
  it('电脑首次上传、手机无本地稿接收、后续双向往返', async () => {
    const desktop = setup()
    desktop.controller.connect(session); await desktop.controller.tick()
    expect(desktop.remote.pack?.title).toBe('原稿')
    const phone = setup({ draft: false, local: pack('默认示例') })
    phone.remote = desktop.remote; phone.controller.connect(session); await phone.controller.tick()
    expect(phone.current.title).toBe('原稿')
    phone.current = pack('手机续写'); await phone.controller.tick()
    desktop.remote = phone.remote; await desktop.controller.tick()
    expect(desktop.current.title).toBe('手机续写')
    expect(desktop.backups.length).toBe(0)
  })
  it('断线修改刷新后按基准恢复，重连正常上传，不丢草稿', async () => {
    const base = doc(pack('原稿'))
    const test = setup({ initial: { session, base } })
    test.offline(); test.current = pack('离线续写'); await test.controller.tick()
    expect(test.controller.view.status).toBe('offline')
    const restored = setup({ initial: test.saved, local: test.current })
    await restored.controller.tick()
    expect(restored.remote.pack?.title).toBe('离线续写')
  })
  it('两端同改时暂停，选择同步稿之前先备份本机分支', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) } })
    test.current = pack('手机改稿'); test.remote = doc(pack('电脑改稿'), 2)
    await test.controller.tick()
    expect(test.controller.view.status).toBe('conflict')
    expect(test.current.title).toBe('手机改稿')
    await test.controller.tick()
    expect(test.remote.pack?.title).toBe('电脑改稿')
    await test.controller.resolve('remote')
    expect(test.backups[0].title).toBe('手机改稿')
    expect(test.current.title).toBe('电脑改稿')
    expect(test.controller.view.status).toBe('synced')
  })
  it('选择本机版本保留两份备份，并使用 CAS 更新同步稿', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) } })
    test.current = pack('手机改稿'); test.remote = doc(pack('电脑改稿'), 2)
    await test.controller.tick(); await test.controller.resolve('local')
    expect(test.remote.pack?.title).toBe('手机改稿')
    expect(test.backups.map((b) => b.title)).toEqual(['手机改稿', '电脑改稿'])
  })
  it('GET 回来前又输入时不会应用旧同步稿', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) } })
    let release!: (d: SyncDocument) => void
    test.net.read = () => new Promise((resolve) => { release = resolve })
    const pending = test.controller.tick()
    test.current = pack('刚输入的字'); release(doc(pack('远端更新'), 2)); await pending
    expect(test.controller.view.status).toBe('conflict')
    expect(test.current.title).toBe('刚输入的字')
  })
  it('PUT 回来前的新输入仍为待同步，不会被误标成已同步', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) }, local: pack('第一笔') })
    let release!: (d: SyncDocument) => void
    test.net.write = () => new Promise((resolve) => { release = resolve })
    const pending = test.controller.tick(); await Promise.resolve()
    test.current = pack('第二笔'); release(doc(pack('第一笔'), 2)); await pending
    expect(test.controller.view.status).toBe('pending')
    expect(test.current.title).toBe('第二笔')
    expect(test.saved?.base?.pack?.title).toBe('第一笔')
  })
  it('并发上传被服务端拒绝时转冲突，不自动重试覆盖', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) }, local: pack('手机稿') })
    test.net.write = async () => { throw new SyncError(409, '刚被更新', doc(pack('电脑稿'), 2)) }
    await test.controller.tick()
    expect(test.controller.view.status).toBe('conflict')
    expect(test.controller.view.remote?.pack?.title).toBe('电脑稿')
    expect(test.current.title).toBe('手机稿')
  })
  it('冲突备份期间有新输入时不替换，失败时保持暂停', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) }, local: pack('本机稿') })
    test.remote = doc(pack('远端稿'), 2); await test.controller.tick()
    test.net.archive = async () => { test.current = pack('继续写了一笔') }
    await test.controller.resolve('remote')
    expect(test.current.title).toBe('继续写了一笔')
    expect(test.controller.view.status).toBe('conflict')
    test.net.archive = async () => { throw new Error('备份空间不足') }
    await test.controller.resolve('local')
    expect(test.controller.view.status).toBe('conflict')
    expect(test.remote.pack?.title).toBe('远端稿')
  })
  it('暂停连接使迟到响应失效；恢复模式和存储失败均阻止换稿', async () => {
    const test = setup({ initial: { session, base: doc(pack('原稿')) } })
    let release!: (d: SyncDocument) => void
    test.net.read = () => new Promise((resolve) => { release = resolve })
    const pending = test.controller.tick(); test.controller.disconnect(); release(doc(pack('迟到稿'), 2)); await pending
    expect(test.current.title).toBe('原稿'); expect(test.saved).toBeNull()
    const blocked = setup({ initial: { session, base: doc(pack('原稿')) } })
    blocked.remote = doc(pack('远端'), 2); blocked.noStorage(); await blocked.controller.tick()
    expect(blocked.current.title).toBe('原稿'); expect(blocked.controller.view.status).toBe('error')
    const paused = setup({ initial: { session, base: doc(pack('原稿')) } }); paused.pause(); await paused.controller.tick()
    expect(paused.controller.view.status).toBe('error')
  })
  it('首次连接遇到不同本机稿需要选择，同样稿件直接确认版本', async () => {
    const test = setup(); test.remote = doc(pack('另一部作品'), 4); test.controller.connect(session); await test.controller.tick()
    expect(test.controller.view.status).toBe('conflict')
    const same = setup(); same.remote = doc(same.current, 9); same.controller.connect(session); await same.controller.tick()
    expect(same.controller.view.status).toBe('synced'); expect(same.saved?.base?.revision).toBe(9)
  })
  it('比较结果能指出正文、选项和人物记忆的差异', () => {
    const a = pack('同一稿'), b = structuredClone(a)
    b.events[0].text = '改过的正文'; b.events[0].choices![0].text = '改过的选择'; b.characters![0].memories[0].text = '新记忆'
    const differences = draftDifferences(a, b)
    expect(differences.map((d) => d.label)).toEqual(expect.arrayContaining(['事件「雨夜相逢」· 正文', '事件「雨夜相逢」· 选项', '人物「林照」· 记忆']))
  })
  it('电脑恢复了旧数据或相同版本内容不同，不自动把较新稿件换成旧稿', async () => {
    for (const revision of [2, 5]) {
      const test = setup({ initial: { session, base: doc(pack('新稿'), 5) }, local: pack('新稿') })
      test.remote = doc(pack('被恢复的旧稿'), revision)
      await test.controller.tick()
      expect(test.controller.view.status).toBe('conflict')
      expect(test.current.title).toBe('新稿')
    }
  })
  it('尚未提交的输入期间延迟接收远端稿，输入结束后正常接收', async () => {
    let local = pack('原稿'), typing = true
    const remote = doc(pack('远端新稿'), 2)
    const controller = new SyncController({
      initial: { session, base: doc(local) }, getLocal: () => local, hasDraft: () => true, paused: () => false,
      canReceive: () => !typing, applyRemote: (p) => { local = p; return true }, save: () => {},
      transport: { read: async () => remote, write: async () => { throw new Error('不应上传') }, archive: async () => {} },
    })
    await controller.tick(); expect(local.title).toBe('原稿'); expect(controller.view.status).toBe('pending')
    typing = false; await controller.tick(); expect(local.title).toBe('远端新稿')
  })
})
