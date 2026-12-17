import { useMemo } from 'react'
import type { ContentPack, MartialArtDef } from '../../core'
import { martialArtUses } from '../authoring'
import { newId } from '../store'

interface Props {
  pack: ContentPack
  onChange: (patch: Partial<ContentPack>) => void
  onOpenEvent: (id: string) => void
}

export function MartialArtsEditor({ pack, onChange, onOpenEvent }: Props) {
  const arts = pack.martialArts ?? []
  const usages = useMemo(() => martialArtUses(pack), [pack])
  const update = (index: number, patch: Partial<MartialArtDef>) => {
    onChange({ martialArts: arts.map((art, i) => i === index ? { ...art, ...patch } : art) })
  }
  const remove = (index: number) => {
    const art = arts[index]
    if (usages.has(art.id) || !confirm(`删除武学「${art.name || art.id}」？可撤销。`)) return
    onChange({ martialArts: arts.filter((_, i) => i !== index) })
  }

  return (
    <section className="martial-catalog" aria-labelledby="martial-catalog-title">
      <div className="authoring-heading">
        <div>
          <h1 id="martial-catalog-title">武学</h1>
          <p>先在这里定义武学，再到事件、选项或开局里添加「学会武学」。剧情条件可以检查玩家是否掌握。每门武学在交手时增加 3 点攻击，也可为对手配置。</p>
        </div>
        <button className="primary" onClick={() => onChange({ martialArts: [...arts, { id: newId('art'), name: '新武学' }] })}>+ 添加武学</button>
      </div>
      {arts.length === 0 && <p className="chapter-empty">尚未添加武学。</p>}
      <div className="martial-catalog-list">
        {arts.map((art, i) => {
          const uses = usages.get(art.id) ?? []
          return (
            <article className="section martial-card" key={`${art.id}:${i}`}>
              <label className="field">武学名称<input value={art.name} onChange={(e) => update(i, { name: e.target.value })} /></label>
              <label className="field"><span>描述 <small className="muted">（选填）</small></span><textarea rows={2} value={art.desc ?? ''} onChange={(e) => update(i, { desc: e.target.value })} /></label>
              <div className="martial-card-footer">
                <code>{art.id}</code>
                <button className="ghost danger" disabled={uses.length > 0} onClick={() => remove(i)}>删除武学</button>
              </div>
              {uses.length > 0 && (
                <details className="martial-references">
                  <summary>{uses.length} 处引用</summary>
                  <ul>{uses.map(({ label, eventId }, j) => (
                    <li key={j}>{eventId ? <button className="ghost" onClick={() => onOpenEvent(eventId)}>{label} ↗</button> : label}</li>
                  ))}</ul>
                  <p className="small muted">解除这些引用后即可删除。</p>
                </details>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
