import { useEffect, useRef, useState } from 'react'
import { combatKeys, decayKey, type AudioTrack, type ContentPack, type Presentation, type SimulationRules } from '../../core'
import { readImage } from '../media'
import defaultScene from '../../assets/mountains.svg'

type Props = { pack: ContentPack; onChange: (patch: Partial<ContentPack>) => void }

export function RuleEditor({ pack, onChange }: Props) {
  const patch = (part: SimulationRules) => onChange({ rules: { ...pack.rules, ...part } })
  const fields = combatKeys(pack)
  const key = decayKey(pack)
  const options = pack.attrs.map(a => <option key={a.id} value={a.id}>{a.name || a.id}</option>)
  return <details className="rules-editor">
    <summary>年度变化与战斗属性</summary>
    <label className="field">每年自动减一的属性
      <select aria-label="年度递减属性" value={pack.attrs.some(a => a.id === key) ? key : ''} onChange={e => patch({ decayAttr: e.target.value })}>
        <option value="">不自动扣减</option>{options}
      </select>
    </label>
    <p>数值最低减至该属性的下限；如需结束游戏，请另设结局条件。</p>
    <div className="grid3">{['体质', '内力', '攻击'].map((label, i) =>
      <label className="field" key={label}>战斗 · {label}
        <select aria-label={label + '对应属性'} value={fields[i]} onChange={e => {
          const combat: [string, string, string] = [...fields]
          combat[i] = e.target.value
          patch({ combat })
        }}>
          {!pack.attrs.some(a => a.id === fields[i]) && <option value={fields[i]}>未定义 · {fields[i]}</option>}
          {options}
        </select>
      </label>)}</div>
    <p>战斗数值取自作品属性。更换映射后请核对已有对手的属性值；旧值保留在原编号下。</p>
    <button onClick={() => patch({ combat: undefined, decayAttr: undefined })}>还原默认映射</button>
  </details>
}

async function readAudio(file: File): Promise<AudioTrack> {
  const kind = file.type.toLowerCase().replace('audio/mp3','audio/mpeg').replace('audio/x-wav','audio/wav').replace('audio/x-m4a','audio/mp4')
  if (!['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4'].includes(kind) || !file.size || file.size > 768 * 1024) {
    throw new Error('请选择不超过 768 KB 的 MP3、OGG、WAV 或 M4A 短循环。')
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('无法读取音频。'))
    reader.readAsDataURL(file.slice(0, file.size, kind))
  })
  return { name: file.name.replace(/\.[^.]+$/, ''), data }
}

export function AppearanceEditor({ pack, onChange }: Props) {
  const appearance = pack.presentation ?? {}
  const tracks = appearance.tracks ?? []
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef({ appearance, onChange })
  latest.current = { appearance, onChange }
  const ticket = useRef(0)
  useEffect(() => () => { ticket.current++ }, [])
  const patch = (part: Partial<Presentation>) => latest.current.onChange({ presentation: { ...latest.current.appearance, ...part } })
  const trackPatch = (index: number, change: Partial<AudioTrack>) => patch({
    tracks: tracks.map((t, i) => i === index ? { ...t, ...change } : t),
  })
  async function upload(kind: 'audio' | 'cover', file?: File) {
    if (!file || busy) return
    const id = ++ticket.current
    setStatus(''); setBusy(true)
    try {
      if (kind === 'audio') {
        const track = await readAudio(file)
        if (ticket.current !== id) return
        const items = [...(latest.current.appearance.tracks ?? []), track]
        if (items.reduce((sum, t) => sum + t.data.length, 0) > 1450000) throw new Error('配乐合计过大，请先缩短或压缩音频。')
        patch({ tracks: items })
      } else {
        const cover = await readImage(file, true)
        if (ticket.current === id) patch({ cover })
      }
    } catch (e) {
      if (ticket.current === id) setStatus(e instanceof DOMException ? '素材无法读取，请检查格式。' : String((e as Error).message))
    } finally { if (ticket.current === id) setBusy(false) }
  }
  return <div className="appearance-editor">
    <section className="section">
      <h3>封面与题记</h3>
      <div className="art-grid">
        <div className="cover-swatch" data-theme={appearance.theme ?? 'jade'}>
          <img src={appearance.cover || defaultScene} alt="作品封面预览" />
          <div><b>{pack.title || '未命名作品'}</b><p>{appearance.intro || ''}</p></div>
        </div>
        <div>
          <label className="field">封面题记<textarea rows={3} aria-label="封面题记" value={appearance.intro ?? ''} onChange={e => patch({ intro: e.target.value })} placeholder="留空则只显示作品名" /></label>
          <label className="field">阅读配色<select aria-label="阅读配色" value={appearance.theme ?? 'jade'} onChange={e => patch({ theme: e.target.value as Presentation['theme'] })}>
            <option value="jade">松石</option><option value="dusk">暮蓝</option><option value="vermilion">朱砂</option>
          </select></label>
          <div className="row">
            <label className="art-upload">{appearance.cover ? '更换封面' : '上传封面'}<input type="file" aria-label="选择封面文件" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e => { void upload('cover', e.target.files?.[0]); e.target.value = '' }} /></label>
            {appearance.cover && <button disabled={busy} onClick={() => patch({ cover: undefined })}>使用默认山水</button>}
          </div>
          <p>支持 PNG、WebP、JPEG，建议使用横图，主要画面放在右侧。图片会自动压缩。</p>
        </div>
      </div>
    </section>
    <section className="section">
      <h3>作品配乐</h3>
      <p>默认无音乐。只添加已获授权的短循环，单首不超过 768 KB，合计约 1 MB。曲目随 JSON 和玩家版一起导出。</p>
      {tracks.map((t, i) => <div className="track-row" key={i}>
        <div className="grid3">
          <label className="field">曲名<input value={t.name} onChange={e => trackPatch(i, { name: e.target.value })} /></label>
          <label className="field">合集（可选）<input value={t.group ?? ''} onChange={e => trackPatch(i, { group: e.target.value })} /></label>
          <label className="field">来源与授权<input value={t.credit ?? ''} onChange={e => trackPatch(i, { credit: e.target.value })} /></label>
        </div>
        <div className="row"><audio controls src={t.data} preload="none" />
          <button onClick={() => patch({ tracks: tracks.filter((_, j) => j !== i) })}>移除此曲</button></div>
      </div>)}
      <label className="art-upload">添加配乐<input disabled={busy} type="file" aria-label="选择配乐文件" accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.m4a" onChange={e => { void upload('audio', e.target.files?.[0]); e.target.value = '' }} /></label>
      <p>离线存储空间有限，作品较大时请定期导出 JSON。播放器在用户操作后开始播放。</p>
    </section>
    {(status || busy) && <p role="status" className="asset-feedback">{status || '正在处理素材…'}</p>}
  </div>
}
