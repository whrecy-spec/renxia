import type { ContentPack, Condition, GameState } from './types'
import type { Rng } from './rng'
import { characterName, memoryDefinition } from './characters'
import { martialArtName } from './martialArts'

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

export function compare(a: number, op: string, b: number): boolean {
  switch (op) {
    case '>':
      return a > b
    case '>=':
      return a >= b
    case '<':
      return a < b
    case '<=':
      return a <= b
    case '==':
      return a === b
    case '!=':
      return a !== b
    default:
      return false
  }
}

/**
 * 求值条件。纯函数（chance 需要 rng）。
 * 未知属性 = 0；未知标签/事件 = 未拥有/未发生。
 */
export function evalCondition(cond: Condition | undefined, state: GameState, rng: Rng): boolean {
  if (!cond) return true
  if ('all' in cond) return cond.all.every((c) => evalCondition(c, state, rng))
  if ('any' in cond) return cond.any.some((c) => evalCondition(c, state, rng))
  if ('not' in cond) return !evalCondition(cond.not, state, rng)
  if ('attr' in cond) {
    const value = num(state.attrs[cond.attr], 0)
    return compare(value, cond.op, num(cond.value))
  }
  if ('age' in cond) return compare(state.age, cond.age, num(cond.value))
  if ('flag' in cond) {
    const v = state.flags[cond.flag] ?? false
    return cond.value === undefined ? v : v === cond.value
  }
  if ('tag' in cond) return state.tags.includes(cond.tag)
  if ('noTag' in cond) return !state.tags.includes(cond.noTag)
  if ('martialArt' in cond) return !!state.martialArts?.includes(cond.martialArt)
  if ('noMartialArt' in cond) return !!cond.noMartialArt && !state.martialArts?.includes(cond.noMartialArt)
  if ('eventDone' in cond) return num(state.eventCounts[cond.eventDone], 0) > 0
  if ('eventNotDone' in cond) return num(state.eventCounts[cond.eventNotDone], 0) === 0
  if ('choiceDone' in cond) return num(state.choiceCounts?.[cond.choiceDone], 0) > 0
  if ('choiceNotDone' in cond) return num(state.choiceCounts?.[cond.choiceNotDone], 0) === 0
  if ('achievement' in cond) return (state.achievements ?? []).includes(cond.achievement)
  if ('origin' in cond) return state.originId === cond.origin
  if ('talent' in cond) return (state.talentIds ?? []).includes(cond.talent)
  if ('item' in cond) return num(state.items?.[cond.item], 0) > 0
  if ('relation' in cond) return compare(num(state.relations?.[cond.relation], 0), cond.op, num(cond.value))
  if ('memory' in cond) return Object.hasOwn(state.memories ?? {}, cond.memory)
  if ('noMemory' in cond) return !Object.hasOwn(state.memories ?? {}, cond.noMemory)
  if ('chance' in cond) return rng.next() < num(cond.chance)
  return true
}

/** 静态引用集合（linter 与编辑器共用） */
export interface RefSet {
  attrs: Set<string>
  tags: Set<string>
  flags: Set<string>
  events: Set<string>
  endings: Set<string>
  /** "eventId:choiceId" */
  choices: Set<string>
  achievements: Set<string>
  origins: Set<string>
  talents: Set<string>
  items: Set<string>
  relations: Set<string>
  memories?: Set<string>
  martialArts?: Set<string>
}

/** 供 linter / 编辑器做静态引用检查：收集条件里引用的属性/标签/事件/选项/成就/出身/天赋/flag */
export function collectConditionRefs(cond: Condition | undefined, out: RefSet): void {
  if (!cond) return
  if ('all' in cond) cond.all.forEach((c) => collectConditionRefs(c, out))
  else if ('any' in cond) cond.any.forEach((c) => collectConditionRefs(c, out))
  else if ('not' in cond) collectConditionRefs(cond.not, out)
  else if ('attr' in cond) out.attrs.add(cond.attr)
  else if ('tag' in cond) out.tags.add(cond.tag)
  else if ('noTag' in cond) out.tags.add(cond.noTag)
  else if ('martialArt' in cond) out.martialArts?.add(cond.martialArt)
  else if ('noMartialArt' in cond) out.martialArts?.add(cond.noMartialArt)
  else if ('eventDone' in cond) out.events.add(cond.eventDone)
  else if ('eventNotDone' in cond) out.events.add(cond.eventNotDone)
  else if ('choiceDone' in cond) out.choices.add(cond.choiceDone)
  else if ('choiceNotDone' in cond) out.choices.add(cond.choiceNotDone)
  else if ('achievement' in cond) out.achievements.add(cond.achievement)
  else if ('origin' in cond) out.origins.add(cond.origin)
  else if ('talent' in cond) out.talents.add(cond.talent)
  else if ('item' in cond) out.items.add(cond.item)
  else if ('relation' in cond) out.relations.add(cond.relation)
  else if ('memory' in cond) out.memories?.add(cond.memory)
  else if ('noMemory' in cond) out.memories?.add(cond.noMemory)
  else if ('flag' in cond) out.flags.add(cond.flag)
}

/** 粗检「条件永远不成立」：只处理最明显的年龄区间自相矛盾 */
export function isImpossibleAgeRange(minAge: number | undefined, maxAge: number | undefined): boolean {
  return minAge !== undefined && maxAge !== undefined && minAge > maxAge
}

/** 简单可读性：把条件翻译成中文（编辑器/调试用） */
export function describeCondition(cond: Condition | undefined, pack?: ContentPack): string {
  if (!cond) return '无条件'
  const attrName = (id: string) => pack?.attrs.find((a) => a.id === id)?.name ?? id
  const tagName = (id: string) => pack?.tags?.find((t) => t.id === id)?.name ?? id
  const opText = (op: string) =>
    ({ '>': '>', '>=': '≥', '<': '<', '<=': '≤', '==': '=', '!=': '≠' } as Record<string, string>)[op] ?? op
  if ('all' in cond) return cond.all.length === 0 ? '总是满足' : cond.all.map((c) => 'any' in c ? `（${describeCondition(c, pack)}）` : describeCondition(c, pack)).join(' 且 ')
  if ('any' in cond) return cond.any.length === 0 ? '不会满足（空的或条件）' : cond.any.map((c) => 'all' in c ? `（${describeCondition(c, pack)}）` : describeCondition(c, pack)).join(' 或 ')
  if ('not' in cond) return '非(' + describeCondition(cond.not, pack) + ')'
  if ('attr' in cond) return `${attrName(cond.attr)} ${opText(cond.op)} ${cond.value}`
  if ('age' in cond) return `年龄 ${opText(cond.age)} ${cond.value}`
  if ('flag' in cond) return `剧情开关「${cond.flag}」${cond.value === false ? '关闭' : '开启'}`
  if ('tag' in cond) return `拥有「${tagName(cond.tag)}」`
  if ('noTag' in cond) return `没有「${tagName(cond.noTag)}」`
  if ('martialArt' in cond || 'noMartialArt' in cond) {
    const id = 'martialArt' in cond ? cond.martialArt : cond.noMartialArt
    const name = id ? martialArtName(pack, id) : '未选择武学'
    return `${'martialArt' in cond ? '掌握' : '未掌握'}「${name}」`
  }
  if ('eventDone' in cond) return `经历过「${cond.eventDone}」`
  if ('eventNotDone' in cond) return `未经历「${cond.eventNotDone}」`
  if ('choiceDone' in cond) return `曾选择「${cond.choiceDone}」`
  if ('choiceNotDone' in cond) return `未曾选择「${cond.choiceNotDone}」`
  if ('achievement' in cond) return `获得成就「${cond.achievement}」`
  if ('origin' in cond) {
    const name = pack?.origins?.find((o) => o.id === cond.origin)?.name ?? cond.origin
    return `出身是「${name}」`
  }
  if ('talent' in cond) {
    const name = pack?.talents?.find((t) => t.id === cond.talent)?.name ?? cond.talent
    return `拥有天赋「${name}」`
  }
  if ('item' in cond) return `拥有物品「${cond.item}」`
  if ('relation' in cond) return `与「${characterName(pack, cond.relation)}」的关系 ${opText(cond.op)} ${cond.value}`
  if ('memory' in cond || 'noMemory' in cond) {
    const id = 'memory' in cond ? cond.memory : cond.noMemory
    const def = memoryDefinition(pack, id)
    return `${'memory' in cond ? '记得' : '没有'}「${def ? `${def.character.name} · ${def.memory.title}` : id}」`
  }
  if ('chance' in cond) return `${Math.round(cond.chance * 100)}% 概率`
  return '未知条件'
}
