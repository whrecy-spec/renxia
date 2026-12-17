import { useEffect, useRef, useState } from 'react'
import type { ContentPack } from '../../core'
import { fileStem, playerPack, standaloneHtml } from '../../content/portable'
import { downloadJson } from '../store'
import './share.css'

/** 和“导出备份”分开，避免把作者备注和编排资料当成公开作品。 */
export function ShareButton({ pack, errors = 0 }: { pack: ContentPack; errors?: number }) {
  const [show, setShow] = useState(false)
  const active = pack.events.filter(e => e.enabled !== false).length
  return <>
    <button type="button" disabled={!active} title="生成单文件 HTML 或可导入的公开 JSON"
      onClick={() => setShow(true)}>导出玩家版</button>
    {show && <ShareDialog pack={pack} active={active} errors={errors} close={() => setShow(false)} />}
  </>
}

function ShareDialog({ pack, active, errors, close }: {
  pack: ContentPack; active: number; errors: number; close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [includeAudio, setIncludeAudio] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    const node = ref.current!
    if (node.showModal) node.showModal(); else node.setAttribute('open', '')
    return () => node.close?.()
  }, [])
  async function download(html: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (html) {
        const { default: runtime } = await import('virtual:player-bundle')
        const text = standaloneHtml(pack, runtime, includeAudio)
        const url = URL.createObjectURL(new Blob([text], { type: 'text/html;charset=utf-8' }))
        const link = document.createElement('a')
        link.href = url
        link.download = fileStem(pack.title) + '.html'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 30000)
      } else {
        downloadJson(fileStem(pack.title) + '-玩家版.json', playerPack(pack, includeAudio))
      }
      close()
    } catch (e) {
      setError('生成失败：' + (e instanceof Error ? e.message : String(e)))
      setBusy(false)
    }
  }
  const tracks = pack.presentation?.tracks?.length ?? 0
  return <dialog ref={ref} className="share-dialog" aria-label="生成玩家版"
    onCancel={e => { e.preventDefault(); if (!busy) close() }}>
    <h2>导出《{pack.title || '未命名作品'}》</h2>
    <p>包含 {active} 篇启用事件、全部人物与记忆、结局和图片。两种文件都可以查看内容，分享前请核对素材授权和未公开的文字。</p>
    <p className="share-omits">已排除作者备注、剧情编排和 {pack.events.length - active} 篇停用事件。继续编辑请另存「导出备份」。</p>
    {tracks > 0 && <label><input type="checkbox" checked={includeAudio} disabled={busy}
      onChange={e => setIncludeAudio(e.target.checked)} /> 包含 {tracks} 首配乐</label>}
    {errors > 0 && <p className="share-warn">质检发现 {errors} 处错误，建议先检查跳转与引用。</p>}
    {error && <p role="alert" className="share-warn">{error}</p>}
    <div className="share-choices">
      <button type="button" className="primary" aria-label="下载 HTML 玩家版" disabled={busy} onClick={() => void download(true)}>
        <strong>{busy ? '生成中…' : '下载 HTML 玩家版'}</strong><span>收到后双击即可游玩</span>
      </button>
      <button type="button" aria-label="下载 JSON 作品" disabled={busy} onClick={() => void download(false)}>
        <strong>下载 JSON 作品</strong><span>首页「导入游玩」打开</span>
      </button>
    </div>
    <button type="button" className="ghost" disabled={busy} onClick={close}>取消</button>
  </dialog>
}
