import { workshop } from '../../instance/settings'
import { cloudNote } from '../../instance/service'
import { useEffect, useState } from 'react'
import type { ContentPack } from '../../core/types'
import type { Pairing, SyncBackup, SyncInfo, SyncSession } from '../../sync/protocol'
import { downloadJson } from '../store'
import { SyncController, syncRequest, type SyncView } from '../sync/client'
import { SyncConflict } from './SyncConflict'

export function SyncPanel({ pack, view, controller, onClose, pairCode, onCloud }: { pack: ContentPack; view: SyncView; controller: SyncController; onClose: () => void; pairCode: string; onCloud?: () => void }) {
  const [info, setInfo] = useState<SyncInfo | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState(pairCode)
  const [name, setName] = useState('手机')
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [linkIndex, setLinkIndex] = useState(0)
  const [backups, setBackups] = useState<SyncBackup[] | null>(null)
  const [devices, setDevices] = useState<{ id: string; name: string; createdAt: string }[]>([])
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(Date.now())
  const task = async (action: () => Promise<void>) => { setBusy(true); setError(''); try { await action() } catch (e) { setError(e instanceof Error ? e.message : '操作未完成，请重试。') } finally { setBusy(false) } }
  useEffect(() => {
    let alive = true
    void syncRequest<SyncInfo>('info').then((value) => { if (alive) setInfo(value) }).catch((e) => { if (alive) setError(e.message) })
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => { alive = false; clearInterval(timer) }
  }, [])
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [onClose])
  const session = view.session
  const pairedElsewhere = info && session && info.serviceId !== session.serviceId
  const currentLink = pairing?.links[linkIndex] ?? pairing?.links[0]
  const expired = pairing && new Date(pairing.expiresAt).getTime() <= now
  const refreshDevices = async () => { if (session) setDevices(await syncRequest('devices', 'GET', undefined, session)) }
  const connect = async (local: boolean) => {
    const next = await syncRequest<SyncSession>(local ? 'local-session' : 'connect', 'POST', local ? {} : { code: code.trim(), name: name.trim() || '手机' })
    await controller.connect(next)
    setCode('')
    await controller.tick()
  }
  return <div className="sync-mask"><section className="sync-panel" role="dialog" aria-modal="true" aria-labelledby="sync-title">
    <header className="sync-heading"><div><span className="workspace-eyebrow">随身书案 / 字句相续</span><h2 id="sync-title">手机同步</h2></div><button onClick={onClose} autoFocus aria-label="关闭手机同步">关闭</button></header>
    <div className="sync-content">
      {!onCloud && <p className="small muted">{cloudNote}</p>}
      {onCloud && <div className="cloud-switch"><span>希望电脑关机后也能在手机写作？</span><button onClick={onCloud}>使用云端书案</button></div>}
      <div className={`sync-status is-${view.status}`} role="status"><b>{view.status === 'synced' ? '稿件已同步' : view.status === 'conflict' ? '需要比较两份稿件' : session ? '已连接私人书案' : '把书案带到手机上'}</b><p>{view.message}</p>{view.lastSynced && <small>最近核对：{new Date(view.lastSynced).toLocaleTimeString()}</small>}</div>
      <p className="small muted">手机和电脑连接同一 Wi-Fi，保持电脑与同步服务运行。同步范围包括作品设定、事件、剧情线和人物记忆；玩家游玩进度各自保存。</p>
      {error && <div className="sync-error" role="alert">{error}</div>}
      {!info && <div className="sync-start-help"><h3>先在电脑开启同步服务</h3><p>在项目文件夹运行 <b>{workshop.startSync}</b>，等窗口提示已开启，再回到这里点“重新检查”。</p><button disabled={busy} onClick={() => task(async () => setInfo(await syncRequest('info')))}>重新检查</button><p className="small muted">已在 {workshop.editorPort} 编辑的稿件，可直接从本窗口开启同步，无需先换地址。</p></div>}
      {pairedElsewhere && <div className="note">这台设备连接的是另一份同步服务，请先暂停连接，再与当前电脑重新配对。</div>}
      {info && !session && <>
        {info.localAdmin ? (
          <div className="sync-step"><span className="sync-step-number">一</span><div>
            <h3>用当前作品开启同步</h3>
            <p>当前作品《{pack.title}》会与电脑上的同步稿核对。已有不同稿件时，会先让你比较。</p>
            <button className="primary" disabled={busy} onClick={() => task(() => connect(true))}>以当前作品开启同步</button>
          </div></div>
        ) : (
          <div className="sync-step"><span className="sync-step-number">一</span><div>
            <h3>与创作电脑配对</h3>
            <p>在电脑的“手机同步”中生成连接，扫码后点“连接”，或手动输入六位配对码。</p>
            <label className="field">本机名称<input aria-label="同步设备名称" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} /></label>
            {code.length > 6 ? <div className="note">已读取扫码连接，可直接连接创作电脑。<button className="ghost" onClick={() => setCode('')}>改为手动输入</button></div>
              : <label className="field">配对码<input aria-label="手机配对码" autoComplete="off" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="输入电脑上的六位数字" /></label>}
            <button className="primary" disabled={busy || !code.trim()} onClick={() => task(() => connect(false))}>连接创作电脑</button>
          </div></div>
        )}
      </>}
      {session && !pairedElsewhere && <>
        {view.status === 'conflict' && view.remote && <SyncConflict pack={pack} remote={view.remote} busy={busy} resolve={(use) => void task(() => controller.resolve(use))} />}
        <div className="row sync-actions"><button disabled={busy} onClick={() => task(() => controller.tick())}>立即同步</button><button disabled={busy} onClick={() => task(async () => { await controller.disconnect(); setPairing(null) })}>暂停本机同步</button><span className="small muted">本机名称：{session.name}</span></div>
        {info?.localAdmin && <section className="sync-pairing">
          <div className="row"><h3>让手机接着写</h3><span className="spacer" /><button className="primary" disabled={busy || view.status !== 'synced'} onClick={() => task(async () => { setPairing(await syncRequest('pairing', 'POST', {}, session)); setLinkIndex(0); setCopied(false) })}>{pairing ? '生成新的连接' : '生成手机连接'}</button></div>
          {view.status !== 'synced' && <p className="small muted">请先完成当前稿件的同步，再生成手机连接。</p>}
          {pairing && <><div className="sync-pair-grid"><div className={`sync-qr${expired ? ' expired' : ''}`}>{currentLink ? <img src={currentLink.qr} alt="用手机扫描，打开私人编辑器" width={240} height={240} /> : <p>没有找到可供手机使用的 Wi-Fi 地址。请先连接 Wi-Fi，再生成连接。</p>}</div><div><p>手机扫码，进入后点“连接创作电脑”。<br />只能使用一次，十分钟后过期。</p><div className="sync-code" aria-label="当前配对码">{pairing.code}</div><p className="small muted">{expired ? '连接已过期，请重新生成' : `有效至 ${new Date(pairing.expiresAt).toLocaleTimeString()}`}</p>{currentLink && <><label className="field">手机访问地址<select aria-label="手机访问地址" value={linkIndex} onChange={(e) => { setLinkIndex(Number(e.target.value)); setCopied(false) }}>{pairing.links.map((l, i) => <option key={i} value={i}>{l.url.split('#')[0]}</option>)}</select></label><button onClick={() => task(async () => {
              if (!navigator.clipboard?.writeText) { setError('此浏览器无法自动复制，可在下方长按选中链接。'); return }
              await navigator.clipboard.writeText(currentLink.url); setCopied(true)
            })}>{copied ? '已复制' : '复制配对链接'}</button><details className="sync-link-fallback"><summary>手动复制链接</summary><p>{currentLink.url}</p></details></>}</div></div><p className="small muted">扫不开时，确认同一 Wi-Fi；多个地址可切换后再扫。微信内可选择“在浏览器打开”。电脑防火墙提示时，仅允许专用网络。</p></>}
        </section>}
        <details className="sync-history"><summary onClick={() => { if (!backups) void task(async () => setBackups(await syncRequest('backups', 'GET', undefined, session))) }}>历史备份 · 最近 100 份</summary>
          <button disabled={busy} onClick={() => task(async () => setBackups(await syncRequest('backups', 'GET', undefined, session)))}>刷新备份列表</button>
          {backups?.length === 0 && <p className="small muted">首次同步尚未产生旧版本，后续更新前会自动保留一份。</p>}
          <div className="sync-backups">{backups?.map((b) => <div key={b.id}><span><b>{b.title}</b><small>{new Date(b.savedAt).toLocaleString()} · {b.reason}</small></span><button disabled={busy} onClick={() => task(async () => { const saved = await syncRequest<{ pack: ContentPack }>(`backups/${b.id}`, 'GET', undefined, session); downloadJson(`${b.title}-同步备份.json`, saved.pack) })}>下载</button></div>)}</div>
        </details>
        {info?.localAdmin && <details className="sync-history"><summary onClick={() => { void task(refreshDevices) }}>已配对设备</summary><div className="sync-backups">{devices.map((d) => <div key={d.id}><span>{d.name}{d.id === session.deviceId ? '（本机）' : ''}</span><button disabled={busy || d.id === session.deviceId} onClick={() => task(async () => { await syncRequest(`devices/${d.id}`, 'DELETE', undefined, session); await refreshDevices() })}>取消连接权限</button></div>)}</div></details>}
      </>}
    </div>
  </section></div>
}
