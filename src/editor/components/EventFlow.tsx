import type { ContentPack, EventDef } from '../../core'
import { eventRoutes, randomEntry } from '../../core/eventRoutes'
import { EventSelect } from './EventSelect'
import './event-flow.css'

interface Props {
  pack: ContentPack
  event: EventDef
  onChange: (patch: Partial<EventDef>) => void
  onOpenEvent?: (id: string) => void
}

export function EventFlow({ pack, event, onChange, onOpenEvent }: Props) {
  const routes = eventRoutes(event)
  if (!routes.length) return null
  const byId = new Map(pack.events.map(e => [e.id, e]))
  return <section className="flow-map" aria-label="剧情去向">
    <strong>剧情去向</strong>
    {routes.map(({ target, label, shared, ending }, i) => {
      const next = byId.get(target)
      const duplicate = shared && !ending && routes.some(r => !r.shared && !r.ending && r.target === target)
      return <div className="flow-line" key={i}>
        <span>{label}</span><span aria-hidden>→</span>
        <div>{ending ? '结局 · ' + (pack.endings.find(e => e.id === target)?.title || target)
          : next && onOpenEvent ? <button className="flow-link" onClick={() => onOpenEvent(target)}>{next.title || target} ↗</button>
          : next?.title || target || '未选择'}
          {!ending && next && (next.enabled === false ? <small>已停用</small> : randomEntry(next) && <small>也会随机出现</small>)}
          {duplicate && <button className="flow-fix" onClick={() => onChange({ children: event.children?.filter(id => id !== target) })}>从共同后续移除</button>}
        </div>
      </div>
    })}
  </section>
}

export function SharedRoutes({ pack, event, onChange }: Props) {
  const ids = event.children ?? []
  const move = (index: number, offset: number) => {
    const next = [...ids]
    next.splice(index + offset, 0, ...next.splice(index, 1))
    onChange({ children: next })
  }
  return <div className="shared-routes">
    <p className="small muted">{event.choices?.length
      ? '所有选择都会接上这里的事件。先走选项分支，再按下列顺序继续。若只有某个选择能进入，请在那个选项下添加后续。'
      : '玩家点「继续」后，先执行效果，再按下列顺序进入后续。'}</p>
    {ids.map((id, i) => {
      const name = pack.events.find(e => e.id === id)?.title || id
      return <div key={i} className="row flow-step">
        <span>{i + 1}　{name}</span>
        <button disabled={!i} aria-label={'上移' + name} onClick={() => move(i, -1)}>↑</button>
        <button disabled={i === ids.length - 1} aria-label={'下移' + name} onClick={() => move(i, 1)}>↓</button>
        <button aria-label={'移除' + name} onClick={() => onChange({ children: ids.filter((_, j) => j !== i) })}>移除</button>
      </div>
    })}
    <EventSelect pack={pack} name="后续事件" value="" emptyLabel="+ 选择后续事件"
      excludeIds={[event.id, ...ids]} onChange={id => id && onChange({ children: [...ids, id] })} />
  </div>
}
