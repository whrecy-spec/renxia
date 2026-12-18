import { useEffect, useState } from 'react'
import type { ContentPack } from '../../core/types'
import type { SyncBackup } from '../../sync/protocol'
import { downloadJson } from '../store'
import type { SyncController, SyncView } from '../sync/client'
import { cloudIdentity, cloudSession, cloudSignIn, cloudSignOut, cloudTransport, type CloudIdentity } from '../cloud/client'
import { cloudNote } from '../../instance/service'
import { SyncConflict } from './SyncConflict'
import { InstallApp, shell } from '../../instance/shell'
import { brand } from '../../instance/settings'

export function CloudSyncPanel({ pack, view, controller, onClose, onLan }: { pack: ContentPack; view: SyncView; controller: SyncController; onClose: () => void; onLan: () => void }) {
  const [identity, setIdentity] = useState<CloudIdentity | null>(null)
  const [checking, setChecking] = useState(true)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState(() => /Android|iPhone|iPad/i.test(navigator.userAgent) ? '手机书案' : '创作电脑')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [backups, setBackups] = useState<SyncBackup[] | null>(null)
  const session = view.session?.mode === 'cloud' ? view.session : null
  const task = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (e) { setError(e instanceof Error ? e.message : '操作未完成，请重试。') } finally { setBusy(false) } }
  useEffect(() => {
    let alive = true
    void cloudIdentity().then((user) => { if (alive) setIdentity(user) }).catch((e) => { if (alive) setError(e.message) }).finally(() => { if (alive) setChecking(false) })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  const connect = async (user: CloudIdentity) => {
    // 先验证账号确实属于私人书案，再切换现有同步连接。
    const next = cloudSession(user, name)
    await cloudTransport.read(next)
    // 同账号重新登录保留离线修改的比较基准，不能退回首次连接流程。
    if (view.session?.mode !== 'cloud' || view.session.ownerUid !== user.uid || view.session.serviceId !== next.serviceId) await controller.connect(next)
    setBackups(null)
    await controller.tick()
  }
  const login = async () => {
    const user = await cloudSignIn(username, password)
    setPassword(''); setIdentity(user)
    await connect(user)
  }
  const listBackups = async () => { if (session) setBackups(await cloudTransport.backups(session)) }
  const connected = session && identity?.uid === session.ownerUid
  return <div className="sync-mask"><section className="sync-panel cloud-panel" role="dialog" aria-modal="true" aria-labelledby="cloud-title">
    <header className="sync-heading"><div><span className="workspace-eyebrow">随身书案 / {brand.title}</span><h2 id="cloud-title">云端书案</h2></div><button onClick={onClose} autoFocus aria-label="关闭云端同步">关闭</button></header>
    <div className="sync-content">
      <div className="cloud-intro"><span className="cloud-seal" aria-hidden="true">续</span><div><h3>在另一处，续写同一个江湖</h3><p>手机与电脑登录同一个创作账号，便能接着写。电脑可以关机，手机也可以离线落笔。</p></div></div>
      {error && <div className="sync-error" role="alert">{error}</div>}
      {session && <div className={`sync-status is-${view.status}`} role="status"><b>{view.status === 'synced' ? '稿件已同步到私人云端' : view.status === 'conflict' ? '需要比较两份稿件' : view.status === 'offline' ? '已留在本机，等待联网' : '私人书案已连接'}</b><p>{view.message}</p>{view.lastSynced && <small>最近核对：{new Date(view.lastSynced).toLocaleTimeString()}</small>}</div>}
      {checking ? <p role="status">正在检查创作账号…</p> : !identity ? <form className="cloud-login" onSubmit={(e) => { e.preventDefault(); void task(login) }}>
        <h3>{session ? '重新登录，继续同步' : '登录私人创作账号'}</h3>
        <p className="small muted">{cloudNote}</p>
        <label className="field">创作账号<input autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required maxLength={128} /></label>
        <label className="field">密码<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={128} /></label>
        <label className="field">这台设备的名称<input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} required /></label>
        <button className="primary" disabled={busy || !username.trim() || !password}>{busy ? '正在连接…' : '登录并核对稿件'}</button>
      </form> : <section className="cloud-account">
        <div className="row"><span className="cloud-account-dot" /><b>{identity.username}</b><span className="small muted">私人创作账号</span></div>
        {!connected && <><p>当前作品《{pack.title}》将与云端核对。遇到不同稿件时，会先让你比较。</p><label className="field">这台设备的名称<input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} /></label><button className="primary" disabled={busy} onClick={() => void task(() => connect(identity))}>用此账号开启云端同步</button></>}
        <div className="row sync-actions">{connected && <><button disabled={busy} onClick={() => void task(() => controller.tick())}>立即同步</button><button disabled={busy} onClick={() => void task(async () => { await controller.disconnect() })}>暂停本机同步</button></>}<button disabled={busy} onClick={() => void task(async () => { if (session) await controller.disconnect(); await cloudSignOut(); setIdentity(null); setPassword(''); setBackups(null) })}>退出创作账号</button></div>
      </section>}
      {connected && view.status === 'conflict' && view.remote && <SyncConflict pack={pack} remote={view.remote} busy={busy} resolve={(use) => void task(() => controller.resolve(use))} />}
      {connected && <details className="sync-history"><summary onClick={() => { if (!backups) void task(listBackups) }}>云端历史备份 · 最近 100 份</summary><button disabled={busy} onClick={() => void task(listBackups)}>刷新备份列表</button>{backups?.length === 0 && <p className="small muted">后续更新前会自动保留旧版本。</p>}<div className="sync-backups">{backups?.map((b) => <div key={b.id}><span><b>{b.title}</b><small>{new Date(b.savedAt).toLocaleString()} · {b.reason}</small></span><button disabled={busy} onClick={() => void task(async () => downloadJson(`${b.title}-云端备份.json`, await cloudTransport.backup(session!, b.id)))}>下载</button></div>)}</div></details>}
      <InstallApp />
      <div className="cloud-footnote"><p>作品设定、事件、剧情线与人物记忆一起同步。写完后等“已同步”再切换设备；离线期间的修改会在下次打开并联网时上传。</p><p>历史备份也占云端空间，重要版本请另存到电脑。玩家进度仍在各自设备保存。</p>{!shell.hosted && !shell.fileMode && <button className="ghost" onClick={onLan}>使用同一 Wi-Fi 同步</button>}</div>
    </div>
  </section></div>
}
