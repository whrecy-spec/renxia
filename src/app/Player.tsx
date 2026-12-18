import { useEffect, useState } from 'react'
import type { ContentPack } from '../core'
import { readPreview, readLegacyPreview } from '../content/preview'
import { validatePackShape, parsePack } from '../content/validation'
import { featured } from './featured'
import { routes, type PlayerMode } from './routes'
import { Game } from '../player/portable/Game'
import '../player/portable/reader.css'

declare global {
  interface Window { __WUXIA_SHARE_CONTENT__?: unknown }
}
interface Source { pack?: ContentPack; fromShare?: boolean; error?: string }

function initialSource(mode: PlayerMode, legacy: boolean): Source | null {
  // 早期的内嵌玩家版：损坏时终止，不回退到本地编辑器的稿件。
  const injected = window.__WUXIA_SHARE_CONTENT__
  if (injected !== undefined) {
    return validatePackShape(injected)
      ? { pack: injected, fromShare: true } : { error: '分享版内容包读取失败，请让作者重新导出。' }
  }
  if (mode === 'featured') return featured && validatePackShape(featured.pack)
    ? { pack: featured.pack } : { error: '原创故事暂未上线。' }
  if (mode === 'preview') {
    if (!legacy) return null
    try {
      const pack = readLegacyPreview()
      if (pack?.events.some(e => e.enabled !== false)) return { pack }
    } catch { return { error: '当前作品读取失败，请在编辑器恢复稿件。' } }
    return { error: '还没有可预览的事件，先回编辑器写下第一篇吧。' }
  }
  return {}
}

export const LegacyPlayer = (props: { mode?: PlayerMode }) => <PlayerApp {...props} legacy />

export default function PlayerApp({ mode = 'preview', legacy = false }: { mode?: PlayerMode; legacy?: boolean }) {
  const [source, setSource] = useState<Source | null>(() => initialSource(mode, legacy))
  useEffect(() => {
    if (initialSource(mode, legacy) !== null) return
    let mounted = true
    void readPreview().then(pack => {
      if (!mounted) return
      setSource(pack?.events.some(e => e.enabled !== false) ? { pack } : { error: '还没有可预览的事件，先回编辑器写下第一篇吧。' })
    }).catch(() => { if (mounted) setSource({ error: '当前作品读取失败，请在编辑器恢复稿件。' }) })
    return () => { mounted = false }
  }, [mode, legacy])
  const [busy, setBusy] = useState(false)
  async function open(file?: File) {
    if (!file || busy) return
    setBusy(true)
    try {
      const pack = parsePack(await file.text())
      if (!pack.events.some(e => e.enabled !== false)) throw new Error('作品没有已启用的事件，请联系作者检查。')
      setSource({ pack })
    } catch (e) { setSource({ error: e instanceof Error ? e.message : '无法读取文件，请重试。' }) }
    finally { setBusy(false) }
  }
  if (source === null) return <p role="status">正在读取本机作品…</p>
  if (source.pack) return <Game pack={source.pack} fromShare={source.fromShare} navigation={source.fromShare ? undefined : <>
    <a href={routes.home}>首页</a>
    {mode === 'preview' ? <a href={routes.editor}>返回书案</a>
      : <button className="player-link-button" onClick={() => setSource({})}>切换作品</button>}
  </>} />
  return <main className="reader-gate">
    <section onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void open(e.dataTransfer.files[0]) }}>
      <a href={routes.home}>‹ 返回首页</a>
      <span className="reader-stamp">阅</span>
      <h1>打开作品</h1><p>拖入 JSON 作品，或从本机选择文件。<br />游玩不会替换编辑器里的稿件。</p>
      {source.error && <p className="reader-alert" role="alert">{source.error}</p>}
      <label>{busy ? '正在读取…' : '选择作品文件'}
        <input aria-label="选择作品文件" disabled={busy} type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ''; void open(file)
        }} />
      </label>
      <small>收到的是 HTML 玩家版？双击文件即可游玩。</small>
      <a href={routes.editor}>去编辑器创作 ↗</a>
    </section>
  </main>
}
