import { choiceEffects } from '../core'
import type { Condition, ContentPack, Effect } from '../core'

export interface EventReference { kind: string; id: string; name: string; eventId?: string }

/** 只检查引用字段，正文或备注恰好包含编号不算引用。 */
export function findEventReferences(pack: ContentPack, ids: string[]): EventReference[] {
  const targets = new Set(ids)
  const condition = (c?: Condition): boolean => {
    if (!c) return false
    if ('all' in c) return c.all.some(condition)
    if ('any' in c) return c.any.some(condition)
    if ('not' in c) return condition(c.not)
    if ('eventDone' in c) return targets.has(c.eventDone)
    if ('eventNotDone' in c) return targets.has(c.eventNotDone)
    if ('choiceDone' in c) return targets.has(c.choiceDone.split(':')[0])
    if ('choiceNotDone' in c) return targets.has(c.choiceNotDone.split(':')[0])
    return false
  }
  const effects = (list?: Effect[]): boolean => (list ?? []).some((e) =>
    e.op === 'triggerEvent' ? targets.has(e.eventId) :
      e.op === 'branch' && (condition(e.when) || effects(e.then) || effects(e.else)))
  const refs: EventReference[] = []
  for (const event of pack.events) {
    if (targets.has(event.id)) continue
    if (event.children?.some((id) => targets.has(id)) || condition(event.requires) || condition(event.ending?.when) ||
      effects(event.effects) || effects(event.battle?.win) || effects(event.battle?.lose) || event.choices?.some((c) => condition(c.requires) || effects(choiceEffects(c)))) {
      refs.push({ kind: '事件', id: event.id, name: event.title, eventId: event.id })
    }
  }
  for (const e of pack.endings) if (condition(e.requires)) refs.push({ kind: '结局', id: e.id, name: e.title })
  for (const a of pack.achievements ?? []) if (condition(a.requires)) refs.push({ kind: '成就', id: a.id, name: a.name })
  for (const o of pack.origins ?? []) if (effects(o.effects)) refs.push({ kind: '出身', id: o.id, name: o.name })
  for (const t of pack.talents ?? []) if (effects(t.effects)) refs.push({ kind: '天赋', id: t.id, name: t.name })
  return refs
}
