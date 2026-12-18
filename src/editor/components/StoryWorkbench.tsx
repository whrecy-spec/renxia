import { useState } from 'react'
import type { ContentPack, EventDef, StorylineDef } from '../../core'
import { newId } from '../store'
import { type Places, membersOf } from '../canvas/layout'
import { StoryMap } from '../canvas/StoryMap'

type Props = {
  pack: ContentPack
  onChange: (patch: Partial<ContentPack>) => void
  onOpenEvent: (id: string) => void
  onTrial: (id: string) => void
  onAdd: (story?: EventDef['story'], kind?: EventDef['kind']) => string
  activeId: string | null
  layoutEpoch: number
  onLayout: (line: string, places: Places) => void
}

export function StoryWorkbench({ pack, onChange, onOpenEvent, onTrial, onAdd, activeId, layoutEpoch, onLayout }: Props) {
  const [selected, setSelected] = useState(pack.storylines?.[0]?.id ?? 'unassigned')
  const [manage, setManage] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const line = pack.storylines?.find((l) => l.id === selected)
  const members = membersOf(pack, line?.id)
  const filtered = members.filter((e) => `${e.title} ${e.text} ${e.note ?? ''}`.includes(search))
  const sorted = [...filtered].sort((a, b) => (a.story?.order ?? 0) - (b.story?.order ?? 0))
  const pageCount = Math.max(1, Math.ceil(sorted.length / 60))
  const currentPage = Math.min(page, pageCount - 1)
  const shown = new Set(sorted.slice(currentPage * 60, currentPage * 60 + 60).map((e) => e.id))
  const patchLine = (patch: Partial<StorylineDef>) => onChange({ storylines: pack.storylines?.map((l) => l.id === line?.id ? { ...l, ...patch } : l) })
  const selectLine = (id: string) => { setSelected(id); setPage(0); setSearch('') }
  const create = () => {
    const id = newId('line')
    onChange({ storylines: [...(pack.storylines ?? []), { id, title: '新剧情线', summary: '', chapters: [] }] })
    selectLine(id)
    setManage(true)
  }
  const move = (event: EventDef, direction: number, group: EventDef[]) => {
    const ids = group.map((e) => e.id)
    const from = ids.indexOf(event.id), to = from + direction
    if (!line || to < 0 || to >= ids.length) return
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    onChange({ events: pack.events.map((e) => ids.includes(e.id) ? { ...e, story: { ...e.story!, order: ids.indexOf(e.id) } } : e) })
  }
  const groups = line ? [...line.chapters, { id: '', title: '未分章' }] : [{ id: '', title: '待编入剧情线' }]
  return <div className="story-workbench">
    <div className="canvas-lines">
      <strong>剧情线</strong>
      <nav className="story-index" aria-label="剧情线目录">
        <button className={!line ? 'active' : ''} onClick={() => selectLine('unassigned')}>待编排 <b>{pack.events.filter((e) => !e.story || !pack.storylines?.some((l) => l.id === e.story?.lineId)).length}</b></button>
        {(pack.storylines ?? []).map((l) => <button key={l.id} className={line?.id === l.id ? 'active' : ''} onClick={() => selectLine(l.id)}><span>{l.title || '未命名剧情线'}</span><b>{pack.events.filter((e) => e.story?.lineId === l.id).length}</b></button>)}
      </nav>
      <button onClick={create}>＋ 新建剧情线</button>
    </div>
    <StoryMap key={JSON.stringify([pack.packId, line?.id, layoutEpoch])} onLayout={onLayout} lineId={line?.id} pack={pack} onChange={onChange}
      onOpenEvent={onOpenEvent} onTrial={onTrial} activeId={activeId} onAdd={onAdd}
      manage={manage} onManage={setManage}>
        {line ? <details open className="section story-settings">
          <summary>{line.title || '未命名剧情线'} · 编排设置</summary>
          <label className="field">剧情线名称<input aria-label="剧情线名称" value={line.title} onChange={(e) => patchLine({ title: e.target.value })} /></label>
          <label className="field">创作提要<textarea aria-label="剧情线提要" rows={2} value={line.summary} onChange={(e) => patchLine({ summary: e.target.value })} placeholder="这条线写谁、要做什么选择、最终走向何处……" /></label>
          <div className="row"><button onClick={() => patchLine({ chapters: [...line.chapters, { id: newId('chapter'), title: `第 ${line.chapters.length + 1} 章` }] })}>+ 添加章节</button>
            <button className="ghost danger" onClick={() => {
              if (!confirm(`移除剧情线「${line.title}」？其中 ${members.length} 个事件会退回待编排，正文与触发规则保留。`)) return
              onChange({ storylines: pack.storylines?.filter((l) => l.id !== line.id), events: pack.events.map((e) => e.story?.lineId === line.id ? { ...e, story: undefined } : e) }); selectLine('unassigned')
            }}>移除剧情线</button></div>
        </details> : <div className="note">待编排事件可通过目标剧情线的「添加事件」编入。</div>}
        <div className="row story-search"><input aria-label="搜索本线事件" placeholder="搜索本线标题、正文或备注" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} /><span className="small muted">{filtered.length} 篇事件</span></div>
        {groups.map((chapter) => {
          const group = sorted.filter((e) => !line || (e.story?.chapterId ?? '') === chapter.id || (!chapter.id && !line.chapters.some((c) => c.id === e.story?.chapterId)))
          return <section key={chapter.id} className="story-chapter">
            <div className="row chapter-heading">
              <span className="chapter-mark">卷</span>
              {chapter.id && line ? <input aria-label={`章节名称 ${chapter.title}`} value={chapter.title} onChange={(e) => patchLine({ chapters: line.chapters.map((c) => c.id === chapter.id ? { ...c, title: e.target.value } : c) })} /> : <h2>{chapter.title}</h2>}
              <span className="small muted">{group.length} 篇</span><span className="spacer" />
              {chapter.id && line && <button className="ghost" aria-label={`移除章节 ${chapter.title}`} onClick={() => {
                if (!confirm(`移除章节「${chapter.title}」？事件会回到本线的“未分章”，内容保留。`)) return
                onChange({ storylines: pack.storylines?.map((l) => l.id === line.id ? { ...l, chapters: l.chapters.filter((c) => c.id !== chapter.id) } : l), events: pack.events.map((e) => e.story?.lineId === line.id && e.story.chapterId === chapter.id ? { ...e, story: { ...e.story, chapterId: undefined } } : e) })
              }}>移除章</button>}
            </div>
            <div className="story-flow">
              {group.filter((e) => shown.has(e.id)).map((e, i) => {
                return <article key={e.id} className={`story-node${activeId === e.id ? ' active' : ''}${e.enabled === false ? ' is-disabled' : ''}`}>
                  <div className="row"><button className="story-event-title" onClick={() => { onOpenEvent(e.id) }}>{e.title || '未命名事件'} ↗</button><span className="spacer" /><span className="chip">{e.enabled === false ? '已停用' : e.kind === 'chain' ? '后续' : e.kind === 'chapter' ? '主线' : '江湖事'}</span></div>
                  <div className="row">
                    {line && <><button aria-label={`上移 ${e.title}`} disabled={search !== '' || group.indexOf(e) === 0} onClick={() => move(e, -1, group)}>↑</button><button aria-label={`下移 ${e.title}`} disabled={search !== '' || group.indexOf(e) === group.length - 1} onClick={() => move(e, 1, group)}>↓</button></>}
                  </div>
                </article>
              })}
              {group.length === 0 && <div className="chapter-empty">此卷尚空，等你落笔。</div>}
            </div>
          </section>
        })}
        {pageCount > 1 && <div className="row"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>上一页</button><span>{currentPage + 1} / {pageCount}</span><button disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</button></div>}
    </StoryMap>
  </div>
}
