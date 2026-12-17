import { describe, expect, it, vi } from 'vitest'
import { parseTarget } from '../../scripts/self-host.mjs'
import { cloudbase } from '../../src/platform/cloud'
import { createCloudTransport } from '../../src/editor/cloud/client'
import type { SyncSession } from '../../src/sync/protocol'
import { mechanicsPack } from '../fixtures/mechanics'

const target = { envId: 'example-qa0001', region: 'ap-shanghai' }
const setup = { provider: 'cloudbase', enabled: true, ...target }

describe('自建云配置：无隐式默认值', () => {
  it('只传公开的环境和地域给站点', () => {
    expect(parseTarget(JSON.stringify(setup))).toEqual(target)
    expect(parseTarget('\uFEFF' + JSON.stringify(setup))).toEqual(target)
  })
  it('拒绝损坏、额外字段、地址、无效环境和缺失的开关', () => {
    for (const raw of ['', '{}', '{', 'null', '[]', ' '.repeat(1025),
      ...[{ enabled: false }, { enabled: undefined }, { enabled: 'true' }, { provider: 'other' },
        { region: 'arbitrary' }, { envId: 'a:b' }, { envId: '../relative' },
        { envId: 'example.invalid' }, { privateKey: 'x' }, { endpoint: '/local' }]
        .map(item => JSON.stringify({ ...setup, ...item }))]) expect(parseTarget(raw)).toBeNull()
  })
  it('按实例与账号分隔，延迟加载并复用成功的 SDK，首次失败后可重试', async () => {
    const init = vi.fn(() => ({ auth: () => null }))
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ default: { init } })
    const provider = cloudbase(target, load)
    expect(load).not.toHaveBeenCalled()
    expect(provider.serviceId('a')).not.toEqual(provider.serviceId('b'))
    expect(provider.serviceId('a')).not.toEqual(cloudbase({ ...target, region: 'ap-beijing' }, load).serviceId('a'))
    await expect(provider.open()).rejects.toThrow('offline')
    await Promise.all([provider.open(), provider.open()])
    expect(load).toHaveBeenCalledTimes(2)
    expect(init).toHaveBeenCalledExactlyOnceWith({ env: target.envId, region: target.region, endPointMode: 'GATEWAY', timeout: 12000 })
  })
})

describe('真实同步协议、内存替身网关', () => {
  const identify = (uid: string) => 'test:' + uid
  const s: SyncSession = { mode: 'cloud', token: '', name: '测试设备', deviceId: 'qa', serviceId: 'test:a', ownerUid: 'a' }
  const row = { revision: 3, packText: JSON.stringify(mechanicsPack), etag: 'v3' }
  it('账号和环境不相符时不执行 RPC；请求中的账号切换不能写入缓存', async () => {
    let uid = 'a'
    const rpc = vi.fn(async () => { uid = 'b'; return row })
    const client = createCloudTransport({ identity: async () => ({ uid, username: 'test' }), rpc }, identify)
    await expect(client.read({ ...s, serviceId: 'other' })).rejects.toMatchObject({ status: 401 })
    expect(rpc).not.toHaveBeenCalled()
    await expect(client.read(s)).rejects.toMatchObject({ status: 401 })
    uid = 'a'
    rpc.mockImplementation(async () => row)
    expect((await client.read(s)).pack).toEqual(mechanicsPack)
    expect(rpc).toHaveBeenLastCalledWith('wuxia_sync_read', { p_known_revision: -1, p_known_etag: '' })
  })
  it('正常读取、增量核对、冲突、归档和下载使用同一协议', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce({ notModified: true })
      .mockResolvedValueOnce({ conflict: true, document: row }).mockResolvedValueOnce({})
      .mockResolvedValueOnce([{ id: 'one' }]).mockResolvedValueOnce(row)
    const client = createCloudTransport({ identity: async () => ({ uid: 'a', username: 'test' }), rpc }, identify)
    expect((await client.read(s)).revision).toBe(3)
    expect((await client.read(s)).revision).toBe(3)
    expect(rpc).toHaveBeenLastCalledWith('wuxia_sync_read', { p_known_revision: 3, p_known_etag: 'v3' })
    await expect(client.write(s, mechanicsPack, 2)).rejects.toMatchObject({ status: 409 })
    await client.archive(s, mechanicsPack)
    expect((await client.backups(s))[0].id).toBe('one')
    expect(await client.backup(s, 'one')).toEqual(mechanicsPack)
  })
})
