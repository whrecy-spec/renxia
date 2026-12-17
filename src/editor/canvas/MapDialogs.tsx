import { useEffect, useRef, useState } from 'react'
import type { ContentPack, EventDef } from '../../core'
import { eventRoutes, randomEntry, type BranchSlot } from '../../core/eventRoutes'
import { newId } from '../store'
import { EventSelect } from '../components/EventSelect'

export type Branch = { source: string; slot?: BranchSlot; label: string; target?: string }

export function BranchDialog({ pack, branch, close, save, finish }: {
  finish: (source: EventDef) => void
  pack: ContentPack; branch: Branch; close: () => void; save: (target: EventDef, create: boolean, slot?: BranchSlot, newChoice?: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [create, setCreate] = useState(!branch.target)
  const [operation, setOperation] = useState(branch.slot ? JSON.stringify(branch.slot) : '')
  const [choice, setChoice] = useState('')
  const [title, setTitle] = useState('')
  const [selected, setSelected] = useState(branch.target ?? '')
  const source = pack.events.find(e => e.id === branch.source)
  const existing = pack.events.find(e => e.id === selected)
  useEffect(() => {
    const dialog = ref.current
    if (dialog?.showModal) dialog.showModal()
    else dialog?.setAttribute('open', '')
    return () => dialog?.close?.()
  }, [])
  if (!source) return null
  const slots = eventRoutes(source, true).filter(r => r.slot)
  const slot = slots.find(r => JSON.stringify(r.slot) === operation)?.slot
  const addChoice = operation === 'new'
  const stale = !!operation && !addChoice && !slot
  const exclude = [source.id, ...(source.children ?? [])]
  const sharedOverlap = !operation && eventRoutes(source).some(r => !r.ending && r.target === selected)
  const disabled = stale || (addChoice && !choice.trim()) || (create ? !title.trim() : !existing || exclude.includes(selected) || sharedOverlap)
  const apply = (event: EventDef, fresh: boolean) => save(event, fresh, slot, addChoice ? choice.trim() : undefined)
  return <dialog ref={ref} className="branch-dialog" aria-label="续写剧情" onCancel={close}>
    <form onSubmit={e => {
      e.preventDefault()
      if (disabled) return
      if (!create) return apply(existing!, false)
      const story = source.story
      const order = pack.events.reduce((n, ev) => ev.story?.lineId === story?.lineId ? Math.max(n, ev.story?.order ?? 0) : n, 0)
      apply({ id: newId('evt'), kind: 'chain', title: title.trim(), text: '', tags: [], weight: 0,
        priority: 0, checkChainRequires: true, story: story && { ...story, order: order + 1 } }, true)
    }}>
      <h2>续写「{source.title}」</h2>
      {branch.slot ? <p>仅接在「{branch.label}」之后</p> : <>
        <label className="field">连接方式<select aria-label="连接方式" value={operation} onChange={e => setOperation(e.target.value)}>
          <option value="">共同后续 · 结局前各选项共用</option>
          {slots.map(r => <option key={JSON.stringify(r.slot)} value={JSON.stringify(r.slot)}>仅接在「{r.label}」之后</option>)}
          {(!!source.choices?.length || !source.effects?.length) && <option value="new">新建一个选项</option>}
        </select></label>
        {addChoice && <label className="field">新选项文字<input aria-label="新选项文字" value={choice} onChange={e => setChoice(e.target.value)} /></label>}
      </>}
      <div className="map-switch">
        <button type="button" aria-pressed={create} onClick={() => setCreate(true)}>新建链式事件</button>
        <button type="button" aria-pressed={!create} onClick={() => setCreate(false)}>连接已有事件</button>
        {!branch.target && !source.choices?.length && !eventRoutes(source).length &&
          <button type="button" onClick={() => finish(source)}>写结局</button>}
      </div>
      {create ? <label className="field">后续标题<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="为这段故事取个名字" /></label>
        : <EventSelect name="连接目标" pack={pack} excludeIds={exclude} value={selected} emptyLabel="选择要连接的事件" onChange={setSelected} />}
      <p className="small muted">{stale ? '原分支已发生变化，请取消后重新选择。' : create ? '新事件沿用当前剧情线与章节，创建后可直接写正文。'
        : sharedOverlap ? '该事件已在分支中，不能重复添加为共同后续。'
        : existing?.enabled === false ? '该事件已停用，启用后才能触发。'
        : existing && randomEntry(existing) ? '该事件仍可独立随机出现。如只想由上文引出，请将它改为链式事件。'
        : '仅添加跳转，保留目标事件原来的归属和触发方式。'}</p>
      <div className="row"><button type="button" onClick={close}>取消</button>
        <button className="primary" disabled={disabled}>{create ? '创建并编辑' : '确认连接'}</button></div>
    </form>
  </dialog>
}

export function AddDialog({pack, lineId, close, add}: {
  pack: ContentPack; lineId?: string; close: () => void
  add: (kind: EventDef['kind'], chapter: string, existing?: EventDef) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [existing, setExisting] = useState(false)
  const [selected, setSelected] = useState('')
  const [kind, setKind] = useState<EventDef['kind']>('random')
  const [chapter, setChapter] = useState('')
  const line = pack.storylines?.find(l => l.id === lineId)
  const event = pack.events.find(e => e.id === selected)
  const former = pack.storylines?.find(l => l.id === event?.story?.lineId)
  useEffect(() => {
    const dialog = ref.current!
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open','')
    return () => dialog.close?.()
  }, [])
  return <dialog ref={ref} className="branch-dialog" aria-label="添加事件" onCancel={close}>
    <h2>添加到「{line?.title ?? '待编排'}」</h2>
    <div className="map-switch">
      <button aria-pressed={!existing} onClick={() => setExisting(false)}>新建事件</button>
      <button aria-pressed={existing} onClick={() => setExisting(true)}>编入已有事件</button>
    </div>
    {existing ? <EventSelect pack={pack} name="编入已有事件" value={selected} onChange={id => {
        const story = pack.events.find(e => e.id === id)?.story
        setSelected(id)
        setChapter(story?.lineId === lineId ? story?.chapterId ?? '' : '')
      }} emptyLabel="选择事件" />
      : <label className="field">事件类型<select value={kind} onChange={e => setKind(e.target.value as EventDef['kind'])}>
        <option value="random">随机事件</option><option value="chapter">主线事件</option><option value="chain">链式事件</option>
      </select></label>}
    {line && <label className="field">编入章节<select value={chapter} onChange={e => setChapter(e.target.value)}>
      <option value="">未分章</option>{line.chapters.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
    </select></label>}
    <p className="small">{existing && former && former.id !== lineId
      ? '这个事件将从「' + former.title + '」移出，保留正文和原有跳转。可撤销。'
      : '摆放位置不影响剧情走向。要连接事件，请使用卡片上的「＋」或「续写此选项」。'}</p>
    <div className="row"><button onClick={close}>取消</button>
      <button className="primary" disabled={existing && !event} onClick={() => add(kind,chapter,existing ? event : undefined)}>
        {!existing ? '创建并编辑' : former && former.id !== lineId ? '确认移动' : '放到画布'}</button></div>
  </dialog>
}
