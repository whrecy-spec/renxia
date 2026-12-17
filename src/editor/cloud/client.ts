import type { ContentPack } from '../../core/types'
import type { SyncBackup, SyncDocument, SyncSession } from '../../sync/protocol'
import { validatePackShape } from '../store'
import type { SyncTransport } from '../sync/client'
import { SyncError } from '../sync/errors'
import { provider, cloudNote } from '../../instance/service'
import { workshop } from '../../instance/settings'

export interface CloudIdentity { uid: string; username: string }
export interface CloudGateway {
  identity(): Promise<CloudIdentity | null>
  rpc(name: string, args?: Record<string, unknown>): Promise<unknown>
}

function connection() {
  if (!provider) throw new SyncError(503, cloudNote)
  return provider
}
const app = () => connection().open()
const cloudServiceId = (uid: string) => connection().serviceId(uid)

function failure(error: unknown): SyncError {
  if (error instanceof SyncError) return error
  const message = `${(error as { code?: string })?.code ?? ''} ${error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error)}`
  if (/WUXIA_OWNER_REQUIRED/.test(message)) return new SyncError(403, '这个账号尚未获准访问私人书案，请用配置好的创作账号登录。')
  if (/WUXIA_LOGIN_REQUIRED|unauthorized|unauthenticated|login_required|invalid.*token|expired.*token/i.test(message)) return new SyncError(401, '登录已失效，请重新登录；本机稿件仍然保留。')
  if (/WUXIA_INVALID_PACK/.test(message)) return new SyncError(400, '稿件结构不完整或超过 25 MB，请先导出备份。')
  if (/WUXIA_BACKUP_NOT_FOUND/.test(message)) return new SyncError(404, '这份历史备份已不存在，请刷新列表。')
  if (/PGRST202|wuxia_sync_.*(not found|does not exist)|function.*wuxia_sync_/i.test(message)) return new SyncError(503, '云端书案尚未完成初始化，请先完成项目里的云端部署。')
  if (/invalid.*(credential|password)|wrong_password|incorrect.*password|user.*not.*found|InvalidParameter.*(Password|User)/i.test(message)) return new SyncError(401, '账号或密码不正确，请重新输入。')
  if (/provider_not_enabled|login_method_disabled|login_type_disabled/i.test(message)) return new SyncError(503, '云端尚未开启账号密码登录，请在身份认证中开启后重试。')
  if (/domain|origin|cors/i.test(message)) return new SyncError(403, '当前网址尚未加入云端安全域名，请检查部署配置。')
  return new SyncError(0, '暂时连不上云端，修改仍保存在本机。联网后会自动重试；若登录过期，请重新登录。')
}

export async function cloudIdentity(): Promise<CloudIdentity | null> {
  try {
    const result = await (await app()).auth().getSession()
    if (result.error && /^(unauthenticated|login_required|invalid_grant)$/.test(result.error.code ?? '')) return null
    if (result && 'error' in result && result.error) throw result.error
    const user = result.data?.user ?? result.data?.session?.user
    return user?.id ? { uid: String(user.id), username: String(user.user_metadata?.username ?? user.user_metadata?.name ?? '创作账号') } : null
  } catch (error) { throw failure(error) }
}

export async function cloudSignIn(username: string, password: string): Promise<CloudIdentity> {
  try {
    const result = await (await app()).auth().signInWithPassword({ username: username.trim(), password })
    if (result.error) throw result.error
    const identity = await cloudIdentity()
    if (!identity) throw new SyncError(401, '未能完成登录，请重新输入账号和密码。')
    return identity
  } catch (error) { throw failure(error) }
}
export async function cloudSignOut() {
  try {
    const result = await (await app()).auth().signOut()
    if (result && 'error' in result && result.error) throw result.error
  } catch (error) { throw failure(error) }
}

const gateway: CloudGateway = {
  identity: cloudIdentity,
  async rpc(name, args = {}) {
    try {
      const db = (await app()).rdb()
      const result = await db.rpc(name, args)
      if (result.error) throw result.error
      return result.data
    } catch (error) { throw failure(error) }
  },
}

export function cloudSession(identity: CloudIdentity, name: string): SyncSession {
  const serviceId = cloudServiceId(identity.uid)
  const key = workshop.device
  let deviceId = localStorage.getItem(key)
  if (!deviceId) { deviceId = crypto.randomUUID(); localStorage.setItem(key, deviceId) }
  // 授权令牌由官方 SDK 维护及续期，同步检查点只存身份，绝不另存密码或 JWT。
  return { mode: 'cloud', token: 'cloudbase-sdk-session', ownerUid: identity.uid, deviceId, serviceId, name: name.trim().slice(0, 32) || '随身书案' }
}

export function decodeCloudDocument(value: unknown): SyncDocument {
  const row = value as { revision?: number; packText?: string | null; updatedAt?: string | null; deviceName?: string }
  let pack: ContentPack | null = null
  if (!row || !Number.isSafeInteger(row.revision) || row.revision! < 0 || !(typeof row.packText === 'string' || row.packText === null)) throw new SyncError(500, '云端返回的稿件不完整，已保留本机稿。')
  if (row.packText !== null) {
    try { pack = JSON.parse(row.packText!) } catch { throw new SyncError(500, '云端稿件无法读取，已保留本机稿。') }
    if (!validatePackShape(pack)) throw new SyncError(500, '云端稿件结构不完整，已保留本机稿。')
  }
  return { revision: row.revision!, pack, updatedAt: row.updatedAt ?? null, deviceName: row.deviceName ?? '' }
}

/** RPC 返回前后都核对账号，账号切换期间的旧响应不能进入另一份书案。 */
export function createCloudTransport(net: CloudGateway, identify = cloudServiceId) {
  const cache = new Map<string, { document: SyncDocument; etag: string }>()
  const remember = (session: SyncSession, result: unknown) => {
    const document = decodeCloudDocument(result)
    cache.set(session.serviceId, { document, etag: String((result as { etag?: string }).etag ?? '') })
    return document
  }
  const assertOwner = async (session: SyncSession) => {
    const identity = await net.identity()
    if (!identity || session.mode !== 'cloud' || session.ownerUid !== identity.uid || session.serviceId !== identify(identity.uid)) throw new SyncError(401, '创作账号已退出或发生变化，请重新连接；本机稿件仍保留。')
  }
  const call = async (session: SyncSession, name: string, args?: Record<string, unknown>) => {
    await assertOwner(session)
    const result = await net.rpc(name, args)
    await assertOwner(session)
    return result
  }
  const transport: SyncTransport = {
    async read(session) {
      const previous = cache.get(session.serviceId)
      const result = await call(session, 'wuxia_sync_read', { p_known_revision: previous?.document.revision ?? -1, p_known_etag: previous?.etag ?? '' })
      if ((result as { notModified?: boolean })?.notModified === true) {
        if (!previous) throw new SyncError(500, '云端版本核对未完成，请重新连接。')
        return previous.document
      }
      return remember(session, result)
    },
    async write(session, pack, revision) {
      const result = await call(session, 'wuxia_sync_write', { p_pack_text: JSON.stringify(pack), p_base_revision: revision, p_device_name: session.name })
      if ((result as { conflict?: boolean })?.conflict) throw new SyncError(409, '另一台设备已更新云端稿件，请先比较两份稿件。', decodeCloudDocument((result as { document: unknown }).document))
      return remember(session, result)
    },
    archive: (session, pack) => call(session, 'wuxia_sync_archive', { p_pack_text: JSON.stringify(pack) }),
  }
  return {
    ...transport,
    async backups(session: SyncSession): Promise<SyncBackup[]> {
      const result = await call(session, 'wuxia_sync_backups')
      if (!Array.isArray(result)) throw new SyncError(500, '备份列表无法读取，请稍后重试。')
      return result as SyncBackup[]
    },
    async backup(session: SyncSession, id: string): Promise<ContentPack> {
      const result = await call(session, 'wuxia_sync_backup', { p_id: id }) as { packText: string }
      const document = decodeCloudDocument({ ...result, revision: 0 })
      if (!document.pack) throw new SyncError(500, '备份内容为空，未修改本机稿。')
      return document.pack
    },
  }
}
export const cloudTransport = createCloudTransport(gateway)
