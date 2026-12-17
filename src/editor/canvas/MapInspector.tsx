import { useEffect, useRef, useState } from 'react'
import type { ContentPack, EventDef } from '../../core'
import type { StoryRoute } from '../../core/eventRoutes'
import { editRoute, type inspectGraph } from './graph'
import { EventSelect } from '../components/EventSelect'

export interface EdgeSelection {
  source: EventDef
  route: StoryRoute
}

export function EdgeDialog({ selection, pack, close, apply }: {
  selection: EdgeSelection; pack: ContentPack; close: () => void; apply: (event: EventDef) => void
}) {
  const { source, route } = selection
  const [target, setTarget] = useState(route.target)
  const ref = useRef<HTMLDialogElement>(null)
  const choices = route.ending ? pack.endings : pack.events
  const original = choices.find(e => e.id === route.target)
  const stale = pack.events.find(e => e.id === source.id) !== source
  const next = editRoute(source, route, target)
  useEffect(() => {
    const el = ref.current!
    if (el.showModal) el.showModal(); else el.setAttribute('open', '')
    return () => el.close?.()
  }, [])
  return <dialog ref={ref} className="branch-dialog edge-dialog" aria-label="编辑连线" onCancel={close}>
    <h2>编辑连线</h2>
    <p>{source.title} · {route.label}<br />→ {original?.title ?? '缺失：' + route.target}</p>
    {route.ending
      ? <label className="field">新结局<select value={target} onChange={e => setTarget(e.target.value)}>
        {!original && <option value={route.target}>未找到原结局</option>}
        {pack.endings.map(end => <option key={end.id} value={end.id}>{end.title}</option>)}
      </select></label>
      : <EventSelect pack={pack} name="修改目标" value={target} excludeIds={[source.id]} emptyLabel="选择事件" onChange={setTarget} />}
    <p className="small muted">{stale ? '来源已修改，请重新选择连线。'
      : next === source && target !== route.target ? '此目标与公共跳转重叠，请选择其他事件。'
      : '只修改这条跳转，保留选项、奖励和其他连线。可以用撤销恢复。'}</p>
    <div className="row">
      <button className="danger ghost" disabled={stale} onClick={() => {
        if (confirm('解除这条连线？保留两端内容，可撤销。')) apply(editRoute(source, route, null))
      }}>解除连线</button>
      <button onClick={close}>取消</button>
      <button className="primary" disabled={stale || next === source || !choices.some(e => e.id === target)} onClick={() => apply(next)}>保存去向</button>
    </div>
  </dialog>
}

type Graph = ReturnType<typeof inspectGraph>
export function MapInspector({ inspect, graph, events, visible, locate, close, edit }: {
  inspect: string | null; graph: Graph; events: Map<string, EventDef>; visible: Set<string>
  locate: (id: string) => void; edit: (id: string) => void; close: () => void
}) {
  const current = inspect && events.get(inspect)
  const entries = [...graph.findings].filter(([id]) => visible.has(id))
  const [limit, setLimit] = useState(40)
  const trace = inspect && graph.trace(inspect)
  const list = (ids: Set<string>) => [...ids].slice(0,limit).map(id => <button key={id} className="trace-row"
    onClick={() => visible.has(id) ? locate(id) : edit(id)}>{events.get(id)?.title || id}{!visible.has(id) && ' · 线外 ↗'}</button>)
  return <aside className="graph-inspector" aria-label={current ? '关联脉络' : '画布巡检'}>
    <div className="inspect-header"><strong>{current ? '关联脉络' : '画布巡检'}</strong><button aria-label="关闭巡检与脉络" onClick={close}>×</button></div>
    {current && trace ? <>
      <h3>{current.title}</h3>
      <p>选中节点的所有上下游已标色。停用事件不参与追踪。</p>
      <h4 className="trace-before">上游 · {trace.before.size}</h4>{list(trace.before)}
      <h4 className="trace-after">下游 · {trace.after.size}</h4>{list(trace.after)}
      {(trace.before.size > limit || trace.after.size > limit) && <button onClick={() => setLimit(n => n+40)}>显示更多</button>}
    </> : <>
      <p>按全作品的跳转检查本画布。条件和概率会影响实际触发，回环也可能是有意的。</p>
      {!entries.length && <p>当前画布没有发现结构问题。</p>}
      {entries.slice(0,limit).map(([id, findings]) => <div className="inspect-row" key={id}>
        <button onClick={() => locate(id)}>{events.get(id)?.title || id} ↗</button>
        <div>{[...findings].join(' · ')}</div>
        <button className="ghost" aria-label={'巡检编辑 ' + events.get(id)?.title} onClick={() => edit(id)}>编辑</button>
      </div>)}
      {entries.length > limit && <button onClick={() => setLimit(n => n+40)}>再显示 40 项</button>}
    </>}
  </aside>
}
