import { useMemo, useState } from 'react'
import type { CharacterDef, ContentPack } from '../../core'
import { characterUses, packRefs } from '../authoring'
import { PortraitEditor } from './PortraitEditor'
import { newId } from '../store'

export function CharacterEditor({ pack, onChange, onOpenEvent }: { pack: ContentPack; onChange: (patch: Partial<ContentPack>) => void; onOpenEvent: (id: string) => void }) {
  const [selected, setSelected] = useState('')
  const [search, setSearch] = useState('')
  const characters = pack.characters ?? []
  const active = characters.find((c) => c.id === selected) ?? characters[0]
  const legacy = useMemo(() => [...packRefs(pack).relations].filter((id) => id && !pack.characters?.some((c) => c.id === id)), [pack])
  const uses = useMemo(() => active ? characterUses(pack, active.id) : [], [pack, active])
  const add = (oldId?: string) => {
    const id = oldId ?? newId('npc')
    onChange({ characters: [...characters, { id, name: oldId || '新人物', subtitle: '', bio: '', note: '', memories: [] }] })
    setSelected(id); setSearch('')
  }
  const patch = (change: Partial<CharacterDef>) => { if (active) onChange({ characters: characters.map((c) => c.id === active.id ? { ...c, ...change } : c) }) }
  return <div>
    <div className="authoring-heading"><div><span className="workspace-eyebrow">人物簿 / 一面之缘，一生牵挂</span><h1>人物档案与记忆</h1><p>写下他是谁，也写下你们之间发生过什么。</p></div><button className="primary" onClick={() => add()}>+ 新建人物</button></div>
    <div className="character-layout">
      <aside className="character-index">
        <input aria-label="搜索人物" placeholder="找一位故人" value={search} onChange={(e) => setSearch(e.target.value)} />
        {characters.filter((c) => `${c.name} ${c.subtitle}`.includes(search)).map((c) => <button key={c.id} className={active?.id === c.id ? 'active' : ''} onClick={() => setSelected(c.id)}><span className="character-monogram">{c.name.slice(0, 1) || '人'}</span><span><b>{c.name || '未命名人物'}</b><small>{c.subtitle || '身份待书'} · {c.memories.length} 段记忆</small></span></button>)}
        {legacy.length > 0 && <div className="legacy-characters"><h3>故事中已有的人名</h3><p className="small muted">建档会沿用旧编号，已有关系与条件无需重写。</p>{legacy.filter((id) => id.includes(search)).map((id) => <button key={id} onClick={() => add(id)}>为「{id}」建档 ＋</button>)}</div>}
      </aside>
      {active ? <main className="character-sheet">
        <div className="character-sheet-heading"><span className="character-monogram large">{active.name.slice(0, 1) || '人'}</span><div><h2>{active.name || '未命名人物'}</h2><span className="small muted">{active.subtitle || '身份待书'} · {uses.length} 处故事关联</span></div></div>
        <div className="grid2"><label className="field">姓名<input aria-label="人物姓名" value={active.name} onChange={(e) => patch({ name: e.target.value })} /></label><label className="field">身份 / 称谓<input aria-label="人物身份" value={active.subtitle} placeholder="如：青云门掌门" onChange={(e) => patch({ subtitle: e.target.value })} /></label></div>
        <PortraitEditor key={active.id} person={active} patch={patch} />
        <label className="field">相识后的简介<textarea aria-label="人物简介" rows={3} value={active.bio} onChange={(e) => patch({ bio: e.target.value })} placeholder="玩家认识此人后会看到这段话。隐藏身世请留在作者备注或待解锁的记忆里。" /></label>
        <details className="reference-panel"><summary>作者备注与固定编号</summary><label className="field">作者备注（玩家看不到）<textarea aria-label="人物作者备注" rows={3} value={active.note ?? ''} onChange={(e) => patch({ note: e.target.value })} /></label><div className="small muted">固定编号：<code>{active.id}</code>。改姓名会同步更新选单与玩家称呼；正文中手写的名字不会自动改写，可插入人物姓名变量。</div></details>
        <div className="row memory-heading"><h2>共同记忆</h2><span className="spacer" /><button onClick={() => patch({ memories: [...active.memories, { id: newId('memory'), title: '新的共同经历', text: '', bond: '' }] })}>+ 添加记忆</button></div>
        <div className="note">这里定义记忆的内容；在事件选项的“效果”中选择“记住一段共同经历”才会获得。之后可在条件中检查“记得共同经历”。再次记住不会刷出重复条目。</div>
        {active.memories.length === 0 && <div className="chapter-empty">你们的故事，还未开始。</div>}
        {active.memories.map((m) => {
          const refs = characterUses(pack, active.id, m.id)
          const update = (p: Partial<typeof m>) => patch({ memories: active.memories.map((x) => x.id === m.id ? { ...x, ...p } : x) })
          return <section key={m.id} className="memory-editor">
            <div className="grid2"><label className="field">记忆名称<input aria-label="记忆名称" value={m.title} onChange={(e) => update({ title: e.target.value })} /></label><label className="field">关系称谓（可留空）<input aria-label="记忆关系称谓" value={m.bond ?? ''} placeholder="如：救命之恩、失约之人" onChange={(e) => update({ bond: e.target.value })} /></label></div>
            <label className="field">记忆叙述<textarea aria-label="记忆叙述" rows={3} value={m.text} onChange={(e) => update({ text: e.target.value })} placeholder="当玩家获得这段记忆时，在故人档案中看到的文字。" /></label>
            <div className="row small muted"><span>{refs.length} 处引用</span><span className="spacer" /><button className="ghost danger" disabled={refs.length > 0} title={refs.length ? '先移除相关事件、条件或开局中的引用，再删除记忆' : '删除记忆定义，可撤销'} onClick={() => { if (confirm(`删除记忆「${m.title}」？可撤销。`)) patch({ memories: active.memories.filter((x) => x.id !== m.id) }) }}>删除记忆</button></div>
            {refs.length > 0 && <div className="small muted">删除前需先解除引用：{refs.map((r, i) => r.eventId ? <button className="ghost" key={i} onClick={() => onOpenEvent(r.eventId!)}>{r.label} ↗</button> : <span key={i}>{r.label}；</span>)}</div>}
          </section>
        })}
        <section className="section"><h3>与此人有关的故事</h3>{uses.length === 0 ? <p className="small muted">尚未有关联。将人物加入事件的“出场人物”，或在条件和效果中引用此人。</p> : <div className="row">{uses.map((r, i) => r.eventId ? <button key={i} onClick={() => onOpenEvent(r.eventId!)}>{r.label} ↗</button> : <span className="chip" key={i}>{r.label}</span>)}</div>}</section>
        <button className="ghost danger" disabled={uses.length > 0} title={uses.length ? '先解除故事关联，避免出现不存在的人物' : '可撤销'} onClick={() => { if (confirm(`删除人物「${active.name}」及其记忆定义？可撤销。`)) { onChange({ characters: characters.filter((c) => c.id !== active.id) }); setSelected('') } }}>删除人物档案</button>
        {uses.length > 0 && <span className="small muted"> 请先解除上方故事关联，才能删除档案。</span>}
      </main> : <div className="authoring-empty"><span className="chapter-mark">人</span><h2>让故事里的人，有迹可循。</h2><p>新建人物，或为左侧已有的人名建档。<br />出场人物会在事件结束后被玩家认识；未发生的记忆不会提前透露。</p><button onClick={() => add()}>写下第一位人物</button></div>}
    </div>
  </div>
}
