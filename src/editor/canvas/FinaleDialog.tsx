import { useEffect, useRef, useState } from 'react'
import type { ContentPack, EndingDef, EventDef } from '../../core'
import { eventRoutes } from '../../core/eventRoutes'
import { newId } from '../store'

export type FinaleSelection = { source: EventDef; ending?: never } | { ending: EndingDef; source?: never }

/** 直接连到无条件出场的专属结局。“或”空集不会按年度误触发，其他分支不受影响。 */
export function finishScene(pack: ContentPack, source: EventDef, ending: EndingDef): Partial<ContentPack> | null {
  if (!pack.events.includes(source) || source.choices?.length || eventRoutes(source).length) return null
  if (pack.endings.some(e => e.id === ending.id && e !== ending)) return null
  return {
    events: pack.events.map(e => e === source ? { ...e, ending: { endingId: ending.id } } : e),
    endings: pack.endings.includes(ending) ? pack.endings : [...pack.endings, ending],
  }
}

export function FinaleDialog({ selection, pack, apply, close }: {
  selection: FinaleSelection; pack: ContentPack
  apply: (patch: Partial<ContentPack>) => void; close: () => void
}) {
  const { source, ending } = selection
  const [title, setTitle] = useState(ending?.title ?? '')
  const [text, setText] = useState(ending?.text ?? '')
  const [target, setTarget] = useState('')
  const selected = target ? pack.endings.find(e => e.id === target) : null
  const stale = source ? !pack.events.includes(source) : !pack.endings.includes(ending!)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (el.showModal) el.showModal(); else el.setAttribute('open', '')
    return () => el.close?.()
  }, [])
  const invalid = stale || (target ? !selected : !title.trim() || !text.trim())
  return <dialog ref={ref} className="branch-dialog" aria-label="画布结局" onCancel={close}>
    <form onSubmit={e => {
      e.preventDefault()
      if (invalid) return
      const content = { title: title.trim(), text: text.trim() }
      if (source) {
        const patch = finishScene(pack, source, selected ?? { ...content, id: newId('end'), requires: { any: [] }, priority: 0 })
        if (patch) apply(patch)
      } else {
        apply({ endings: pack.endings.map(end => end === ending ? { ...end, ...content } : end) })
      }
    }}>
      <h2>{source ? '为「' + source.title + '」收尾' : '编辑结局'}</h2>
      {source && pack.endings.length > 0 && <label className="field">结局来源
        <select aria-label="结局来源" value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">写一个新结局</option>
          {pack.endings.map(end => <option key={end.id} value={end.id}>{end.title}</option>)}
        </select>
      </label>}
      {selected ? <p>{selected.text}</p> : <>
        <label className="field">结局标题<input aria-label="结局标题" autoFocus value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field">结局正文<textarea aria-label="结局正文" rows={4} value={text} onChange={e => setText(e.target.value)} /></label>
      </>}
      <p className="small muted">{stale ? '原节点已变化，请重新打开。' : ending
        ? '所有指向该结局的分支共用这里的文字。自动触发条件可在世界设定中修改。'
        : selected ? '本篇结算后进入已有结局，不更改它原有的触发条件。'
        : '本篇结算后直接进入新结局。它默认只由连线触发，不会在其他年份自动出现。'}</p>
      <div className="row">
        <button type="button" onClick={close}>取消</button>
        <button className="primary" disabled={invalid}>{ending ? '保存结局' : '连到结局'}</button>
      </div>
    </form>
  </dialog>
}
