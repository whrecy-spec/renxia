import type { Condition, ContentPack, EventDef, GameState } from './types'
import { describeCondition, evalCondition } from './condition'
import { createRng } from './rng'

export type CheckStatus = 'pass' | 'fail' | 'random'
export interface ConditionCheck { label: string; status: CheckStatus; children?: ConditionCheck[] }

/** 不消耗正式随机数。概率保留为「待抽签」，且/或/非按三值逻辑解释。 */
export function inspectCondition(cond: Condition | undefined, state: GameState, pack: ContentPack): ConditionCheck {
  if (!cond) return { label: '无前置条件', status: 'pass' }
  if ('all' in cond || 'any' in cond) {
    const all = 'all' in cond
    const children = (all ? cond.all : cond.any).map((c) => inspectCondition(c, state, pack))
    const status = all
      ? children.some((c) => c.status === 'fail') ? 'fail' : children.some((c) => c.status === 'random') ? 'random' : 'pass'
      : children.some((c) => c.status === 'pass') ? 'pass' : children.some((c) => c.status === 'random') ? 'random' : 'fail'
    return { label: all ? '全部满足（且）' : '满足其一（或）', status, children }
  }
  if ('not' in cond) {
    const child = inspectCondition(cond.not, state, pack)
    return { label: '以下条件不成立（非）', status: child.status === 'random' ? 'random' : child.status === 'pass' ? 'fail' : 'pass', children: [child] }
  }
  let current = ''
  if ('attr' in cond) current = `；当前 ${state.attrs[cond.attr] ?? 0}`
  if ('age' in cond) current = `；当前 ${state.age} 岁`
  if ('relation' in cond) current = `；当前 ${state.relations[cond.relation] ?? 0}`
  if ('item' in cond) current = `；持有 ${state.items[cond.item] ?? 0} 件`
  const status = 'chance' in cond ? cond.chance <= 0 ? 'fail' : cond.chance >= 1 ? 'pass' : 'random'
    : evalCondition(cond, state, createRng(1)) ? 'pass' : 'fail'
  return { label: describeCondition(cond, pack) + current, status }
}

export function inspectEvent(event: EventDef, state: GameState, pack: ContentPack): ConditionCheck[] {
  const row = (label: string, pass: boolean): ConditionCheck => ({ label, status: pass ? 'pass' : 'fail' })
  const checks = [row('事件已启用', event.enabled !== false)]
  checks.push(row(`发生次数 ${state.eventCounts[event.id] ?? 0}${event.once ? '；仅限一次' : '；允许重复'}`, !event.once || !(state.eventCounts[event.id] > 0)))
  if (event.kind === 'chain') {
    if (event.checkChainRequires) checks.push(inspectCondition(event.requires, state, pack))
    return checks
  }
  checks.push(row(`年龄 ${event.minAge ?? '不限'}–${event.maxAge ?? '不限'} 岁；当前 ${state.age} 岁`,
    (event.minAge === undefined || state.age >= event.minAge) && (event.maxAge === undefined || state.age <= event.maxAge)))
  const last = state.lastFiredAge[event.id]
  checks.push(row(`冷却 ${event.cooldownYears ?? 0} 年；${last === undefined ? '尚未发生' : `上次 ${last} 岁`}`,
    !(event.cooldownYears && last !== undefined && state.age - last < event.cooldownYears)))
  checks.push(row(`互斥状态：${event.excludeTags?.map((t) => pack.tags?.find((x) => x.id === t)?.name ?? t).join('、') || '无'}`,
    !(event.excludeTags ?? []).some((t) => state.tags.includes(t))))
  checks.push(inspectCondition(event.requires, state, pack))
  return checks
}
