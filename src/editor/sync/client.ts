import { draftSlot, migrateStoredValue, saveStoredValue } from '../../content/draftDb'
import { workshop } from '../../instance/settings'
import { provider } from '../../instance/service'
import type { ContentPack } from '../../core/types'
import type { SyncCheckpoint, SyncDocument, SyncSession } from '../../sync/protocol'
import { samePack } from '../../sync/protocol'
import { validatePackShape } from '../store'
import { SyncError } from './errors'
import { cloudTransport } from '../cloud/client'
export { SyncError } from './errors'

export const SYNC_KEY = workshop.sync
export async function syncRequest<T>(route: string, method = 'GET', data?: unknown, session?: SyncSession): Promise<T> {
  const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 10000)
  try {
    const response = await fetch(`/api/sync/${route}`, {
      method, signal: abort.signal, cache: 'no-store',
      headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(session ? { Authorization: `Bearer ${session.token}` } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    let json: any
    try { json = await response.json() } catch { throw new SyncError(503, '同步服务未启动。请在电脑运行 ' + workshop.startSync + '。') }
    if (!response.ok) throw new SyncError(response.status, json.error || '另一台设备已更新稿件，请先处理版本差异。', response.status === 409 ? json : undefined)
    return json as T
  } catch (error) {
    if (error instanceof SyncError) throw error
    throw new SyncError(0, '暂时连不上电脑，修改仍保存在本机。恢复同一 Wi-Fi 后会自动重试。')
  } finally { clearTimeout(timeout) }
}

export function loadCheckpoint(): SyncCheckpoint | null {
  try { return checkCheckpoint(JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null')) }
  catch { return null }
}

export function openCheckpoint(): Promise<SyncCheckpoint | null> {
  return migrateStoredValue<SyncCheckpoint | null>(draftSlot(SYNC_KEY), loadCheckpoint).then(checkCheckpoint)
}
export function storeCheckpoint(value: SyncCheckpoint | null): Promise<void> {
  return saveStoredValue(draftSlot(SYNC_KEY), value)
}

function checkCheckpoint(value: SyncCheckpoint | null): SyncCheckpoint | null {
  try {
    if (!value || typeof value.session?.token !== 'string' || !value.session.serviceId || !value.session.deviceId) return null
    // 关闭或更换实例后不向新服务发送旧稿；不删除未匹配的旧检查点。
    if (value.session.mode !== undefined) {
      const s = value.session
      if (s.mode !== 'cloud' || !provider || typeof s.ownerUid !== 'string' || !s.ownerUid ||
        s.serviceId !== provider.serviceId(s.ownerUid)) return null
    }
    if (value.base !== null && !validDocument(value.base)) return null
    return value
  } catch { return null }
}
function validDocument(doc: SyncDocument): boolean {
  return !!doc && Number.isSafeInteger(doc.revision) && doc.revision >= 0 && (doc.pack === null || validatePackShape(doc.pack))
}
export type SyncStatus = 'off' | 'pending' | 'checking' | 'synced' | 'offline' | 'conflict' | 'error'
export interface SyncView { status: SyncStatus; message: string; session: SyncSession | null; remote?: SyncDocument; lastSynced?: string }
export interface SyncTransport {
  read(session: SyncSession): Promise<SyncDocument>
  write(session: SyncSession, pack: ContentPack, revision: number): Promise<SyncDocument>
  archive(session: SyncSession, pack: ContentPack): Promise<unknown>
}
const transport: SyncTransport = {
  read: async (session) => session.mode === 'cloud' ? cloudTransport.read(session) : syncRequest('document', 'GET', undefined, session),
  write: async (session, pack, baseRevision) => session.mode === 'cloud' ? cloudTransport.write(session, pack, baseRevision) : syncRequest('document', 'PUT', { pack, baseRevision }, session),
  archive: async (session, pack) => session.mode === 'cloud' ? cloudTransport.archive(session, pack) : syncRequest('backups', 'POST', { pack }, session),
}

/** 串行收发 + 乐观版本检查。迟到的网络响应不能覆盖新的本机输入。 */
export class SyncController {
  private checkpoint: SyncCheckpoint | null
  private busy = false
  private generation = 0
  private connecting: void | Promise<void> = undefined
  private listeners = new Set<(view: SyncView) => void>()
  view: SyncView
  constructor(private options: {
    getLocal: () => ContentPack
    applyRemote: (pack: ContentPack) => boolean | Promise<boolean>
    hasDraft: () => boolean
    paused: () => boolean
    canReceive?: () => boolean
    save: (checkpoint: SyncCheckpoint | null) => void | Promise<void>
    initial?: SyncCheckpoint | null
    transport?: SyncTransport
  }) {
    this.checkpoint = options.initial ?? null
    this.view = { status: this.checkpoint ? 'pending' : 'off', message: this.checkpoint ? '正在核对同步稿…' : '尚未开启跨设备同步', session: this.checkpoint?.session ?? null }
  }
  subscribe(listener: (view: SyncView) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private emit(status: SyncStatus, message: string, remote?: SyncDocument) {
    this.view = { ...this.view, status, message, session: this.checkpoint?.session ?? null, remote }
    this.listeners.forEach((fn) => fn(this.view))
  }
  private synced(base: SyncDocument, message: string) {
    if (this.options.paused() || !samePack(this.options.getLocal(), base.pack)) this.emit('pending', '本机有新修改尚未同步。')
    else this.emit('synced', message)
  }
  private async persist(base: SyncDocument, generation: number) {
    const candidate = { ...this.checkpoint!, base }
    await this.options.save(candidate)
    if (generation !== this.generation) return false
    this.checkpoint = candidate
    this.view = { ...this.view, lastSynced: new Date().toISOString() }
    return true
  }
  connect(session: SyncSession) {
    this.generation++
    const checkpoint = { session, base: null }
    this.checkpoint = checkpoint
    this.emit('pending', session.mode === 'cloud' ? '已登录，正在核对本机与云端稿件…' : '已配对，正在核对两端稿件…')
    return this.rememberConnection(checkpoint)
  }
  disconnect() {
    this.generation++
    this.checkpoint = null
    this.emit('off', '本机已暂停同步，已有稿件仍然保留。')
    return this.rememberConnection(null)
  }
  private rememberConnection(value: SyncCheckpoint | null) {
    const generation = this.generation
    const save = this.options.save(value)
    this.connecting = save instanceof Promise ? save.catch(() => {
      if (generation === this.generation) {
        this.checkpoint = null
        this.emit('error', '无法保存同步设置，未继续同步。请导出作品并检查浏览器存储。')
      }
      return
    }) : undefined
    return this.connecting
  }
  changed() {
    if (!this.checkpoint || this.view.status === 'conflict') return
    if (!samePack(this.options.getLocal(), this.checkpoint.base?.pack ?? null)) this.emit('pending', `本机有新修改，等待同步到${this.checkpoint.session.mode === 'cloud' ? '云端' : '电脑'}…`)
  }
  async tick() {
    if (this.connecting) await this.connecting
    if (!this.checkpoint || this.busy || this.view.status === 'conflict') return
    if (this.options.paused()) { this.emit('error', '本机保存尚未完成或处于稿件恢复模式。确认本机已保存后再同步。'); return }
    this.busy = true
    const generation = this.generation, session = this.checkpoint.session
    const target = session.mode === 'cloud' ? '云端' : '电脑'
    const stale = () => generation !== this.generation
    const net = this.options.transport ?? transport
    try {
      this.emit('checking', '正在核对两端稿件…')
      const remote = await net.read(session)
      if (stale() || this.options.paused()) return
      if (!validDocument(remote)) throw new SyncError(500, `${target}返回的稿件不完整，已保留本机稿。`)
      const local = this.options.getLocal(), base = this.checkpoint!.base
      if (base && (remote.revision < base.revision || (remote.revision === base.revision && !samePack(remote.pack, base.pack)))) {
        this.emit('conflict', `${target}上的同步记录可能被恢复过，请先比较稿件，避免换成旧版本。`, remote); return
      }
      if (!base && !remote.pack && !this.options.hasDraft()) {
        if (session.mode === 'cloud') {
          this.emit('pending', '还没有云端稿件。编辑当前作品，或在原来的电脑书案登录并同步。'); return
        }
        if (session.name !== '创作电脑') {
          this.emit('pending', '电脑尚未上传作品，请先在电脑上完成首次同步。'); return
        }
      }
      if (samePack(local, remote.pack)) {
        if (!await this.persist(remote, generation)) return
        this.synced(remote, `两端已同步 · 第 ${remote.revision} 版`); return
      }
      const clean = base ? samePack(local, base.pack) : !this.options.hasDraft()
      if (remote.pack && clean) {
        if (this.options.canReceive?.() === false) {
          this.emit('pending', '另一台设备有更新；结束当前输入后会接收，正在输入的内容保持原样。'); return
        }
        if (!await this.options.applyRemote(remote.pack)) throw new SyncError(500, '本机保存空间不足，未替换稿件。请先导出备份。')
        if (stale() || !await this.persist(remote, generation)) return
        this.synced(remote, `已收到${remote.deviceName || '另一台设备'}的修改 · 第 ${remote.revision} 版`); return
      }
      if (base && remote.revision !== base.revision || (!base && remote.pack)) {
        this.emit('conflict', base ? '两端都修改了稿件，已暂停同步，请比较后选择。' : `本机稿与${target}同步稿不同，请先选择要继续使用的版本。`, remote); return
      }
      const written = await net.write(session, local, remote.revision)
      if (stale()) return
      if (!await this.persist(written, generation)) return
      this.synced(written, `修改已同步到${target} · 第 ${written.revision} 版`)
    } catch (error) {
      if (!stale()) this.failure(error)
    } finally { this.busy = false }
  }
  private failure(error: unknown) {
    if (error instanceof SyncError && error.status === 409 && error.document && validDocument(error.document)) this.emit('conflict', '另一台设备刚刚更新了稿件，已保留你的修改。', error.document)
    else this.emit(error instanceof SyncError && (error.status === 0 || error.status === 503) ? 'offline' : 'error', error instanceof Error ? error.message : '同步失败，本机稿件仍保留。')
  }
  async resolve(use: 'local' | 'remote') {
    if (!this.checkpoint || !this.view.remote || this.busy || this.options.paused()) return
    const session = this.checkpoint.session, remote = this.view.remote, generation = this.generation
    const net = this.options.transport ?? transport
    this.busy = true
    try {
      const local = this.options.getLocal()
      // 先完整保存本机分支；同步稿被更新前由服务端另存一份。
      await net.archive(session, local)
      if (generation !== this.generation) return
      if (!samePack(local, this.options.getLocal())) { this.emit('conflict', '备份期间又有新输入，请重新比较后选择。', remote); return }
      if (use === 'local') {
        const written = await net.write(session, local, remote.revision)
        if (generation !== this.generation) return
        if (!await this.persist(written, generation)) return
        this.synced(written, '已保留两份备份，并将本机稿设为同步稿。')
      } else {
        // 再次核对，避免用户比较期间同步稿又变了。
        const latest = await net.read(session)
        if (generation !== this.generation) return
        if (latest.revision !== remote.revision) { this.emit('conflict', '同步稿又有更新，请按最新内容比较。', latest); return }
        if (!samePack(local, this.options.getLocal())) { this.emit('conflict', '比较期间又有新输入，请重新选择。', latest); return }
        if (!latest.pack || !await this.options.applyRemote(latest.pack)) throw new SyncError(500, '未能保存到本机，原稿仍保留。')
        if (generation !== this.generation || !await this.persist(latest, generation)) return
        this.synced(latest, '已备份本机稿，并接收最新同步稿。')
      }
    } catch (error) {
      // 处理冲突失败时维持暂停，绝不在下一次轮询中自动上传。
      if (generation !== this.generation) return
      const document = error instanceof SyncError && error.document ? error.document : remote
      this.emit('conflict', error instanceof Error ? error.message : '处理未完成，两份稿件均已保留，请重试。', document)
    } finally { this.busy = false }
  }
}
