import type {
  AttrDef,
  ContentPack,
  Effect,
  GameState,
  ItemChange,
  RelationChange,
} from './types'
import type { Rng } from './rng'
import { collectConditionRefs, evalCondition, type RefSet } from './condition'
import { meetCharacter, memoryDefinition } from './characters'

/**
 * 效果执行结果。
 * 除属性变化外，还记录标签 / 物品 / 关系的变化，供播放器做「结算反馈」，
 * 让玩家看得见「获得了什么、失去了什么」。
 */
export interface EffectResult {
  changes: { attr: string; name: string; delta: number; after: number }[]
  /** 本次真正获得的状态标签 id（原本没有才算） */
  tagGained: string[]
  /** 本次真正失去的状态标签 id（原本没有不算） */
  tagLost: string[]
  /** 物品数量变化（按执行顺序，一次 addItem 一条） */
  itemChanges: ItemChange[]
  /** 与各人的关系变化（按执行顺序，一次 addRelation 一条） */
  relationChanges: RelationChange[]
  /** 触发的事件 id（chain） */
  trigger: string[]
  /** 直接结束的结局 id */
  endingId?: string
  /** 需要追加到日志的文本 */
  logs: string[]
  memoriesGained: string[]
  memoriesLost: string[]
  martialArtsLearned: string[]
  martialArtsForgotten: string[]
}

export function collectEffectRefs(effects: Effect[] | undefined, refs: RefSet) {
  for (const e of effects ?? []) {
    if (e.op === 'addAttr' || e.op === 'setAttr' || e.op === 'clampAttr') refs.attrs.add(e.attr)
    else if (e.op === 'addTag' || e.op === 'removeTag') refs.tags.add(e.tag)
    else if (e.op === 'setFlag') refs.flags.add(e.flag)
    else if (e.op === 'triggerEvent') refs.events.add(e.eventId)
    else if (e.op === 'endGame') refs.endings.add(e.endingId)
    else if (e.op === 'addItem') refs.items.add(e.item)
    else if (e.op === 'addRelation') refs.relations.add(e.npc)
    else if (e.op === 'remember' || e.op === 'forgetMemory') refs.memories?.add(e.memoryId)
    else if (e.op === 'learnMartialArt' || e.op === 'forgetMartialArt') refs.martialArts?.add(e.martialArtId)
    else if (e.op === 'branch') {
      collectConditionRefs(e.when, refs)
      collectEffectRefs(e.then, refs)
      collectEffectRefs(e.else, refs)
    }
  }
}

function clamp(v: number, def: AttrDef | undefined): number {
  if (!def) return v
  return Math.max(def.min, Math.min(def.max, v))
}

function attrName(pack: ContentPack, id: string): string {
  return pack.attrs.find((a) => a.id === id)?.name ?? id
}

/**
 * 顺序执行效果。返回变化（用于日志）、链式事件、结局。
 * 注意：trigger 事件不在这里执行，由引擎加入队列。
 */
export function applyEffects(
  effects: Effect[] | undefined,
  state: GameState,
  pack: ContentPack,
  rng: Rng,
): EffectResult {
  const res: EffectResult = {
    changes: [],
    tagGained: [],
    tagLost: [],
    itemChanges: [],
    relationChanges: [],
    trigger: [],
    logs: [],
    memoriesGained: [],
    memoriesLost: [],
    martialArtsLearned: [],
    martialArtsForgotten: [],
  }
  if (!effects) return res

  for (const e of effects) {
    switch (e.op) {
      case 'addAttr': {
        const before = state.attrs[e.attr] ?? 0
        const def = pack.attrs.find((a) => a.id === e.attr)
        const after = clamp(before + e.value, def)
        state.attrs[e.attr] = after
        if (after !== before) {
          res.changes.push({ attr: e.attr, name: attrName(pack, e.attr), delta: after - before, after })
        }
        break
      }
      case 'setAttr': {
        const def = pack.attrs.find((a) => a.id === e.attr)
        const after = clamp(e.value, def)
        const before = state.attrs[e.attr] ?? 0
        state.attrs[e.attr] = after
        if (after !== before) {
          res.changes.push({ attr: e.attr, name: attrName(pack, e.attr), delta: after - before, after })
        }
        break
      }
      case 'clampAttr': {
        const attr = e.attr
        const def = pack.attrs.find((a) => a.id === attr)
        const min = e.min ?? def?.min
        const max = e.max ?? def?.max
        const before = state.attrs[attr] ?? 0
        const after = Math.max(min ?? before, Math.min(max ?? before, before))
        state.attrs[attr] = after
        if (after !== before) {
          res.changes.push({ attr, name: attrName(pack, attr), delta: after - before, after })
        }
        break
      }
      case 'setFlag':
        state.flags[e.flag] = e.value ?? true
        break
      case 'addTag':
        // 已经有的标签不算「获得」，避免播放器重复提示
        if (!state.tags.includes(e.tag)) {
          state.tags.push(e.tag)
          res.tagGained.push(e.tag)
        }
        break
      case 'removeTag': {
        // 本来就没有的标签不算「失去」
        const had = state.tags.includes(e.tag)
        state.tags = state.tags.filter((t) => t !== e.tag)
        if (had) res.tagLost.push(e.tag)
        break
      }
      case 'learnMartialArt': {
        if (!e.martialArtId || !pack.martialArts?.some((art) => art.id === e.martialArtId)) break
        const known = state.martialArts ??= []
        if (!known.includes(e.martialArtId)) {
          known.push(e.martialArtId)
          res.martialArtsLearned.push(e.martialArtId)
        }
        break
      }
      case 'forgetMartialArt': {
        if (state.martialArts?.includes(e.martialArtId)) {
          state.martialArts = state.martialArts.filter((id) => id !== e.martialArtId)
          res.martialArtsForgotten.push(e.martialArtId)
        }
        break
      }
      case 'addItem': {
        // 物品数量下限 0：用负数「消耗物品」时，最多扣到 0，不会变成负数。
        const delta = e.count ?? 1
        const before = state.items[e.item] ?? 0
        const after = Math.max(0, before + delta)
        state.items[e.item] = after
        const actual = after - before
        if (actual !== 0) res.itemChanges.push({ item: e.item, delta: actual, after })
        break
      }
      case 'addRelation': {
        meetCharacter(state, e.npc)
        const before = state.relations[e.npc] ?? 0
        const after = before + e.value
        state.relations[e.npc] = after
        if (e.value !== 0) res.relationChanges.push({ npc: e.npc, delta: e.value, after })
        break
      }
      case 'remember': {
        const def = memoryDefinition(pack, e.memoryId)
        if (!def) break
        meetCharacter(state, def.character.id)
        state.memories ??= {}
        if (!Object.hasOwn(state.memories, e.memoryId)) {
          state.memories[e.memoryId] = { age: state.age }
          res.memoriesGained.push(e.memoryId)
        }
        break
      }
      case 'forgetMemory': {
        if (Object.hasOwn(state.memories ?? {}, e.memoryId)) {
          delete state.memories![e.memoryId]
          res.memoriesLost.push(e.memoryId)
        }
        break
      }
      case 'triggerEvent':
        res.trigger.push(e.eventId)
        break
      case 'log':
        res.logs.push(e.text)
        break
      case 'endGame':
        res.endingId = e.endingId
        break
      case 'branch': {
        const sub = evalCondition(e.when, state, rng) ? e.then : e.else
        if (sub) {
          const nested = applyEffects(sub, state, pack, rng)
          res.changes.push(...nested.changes)
          res.tagGained.push(...nested.tagGained)
          res.tagLost.push(...nested.tagLost)
          res.itemChanges.push(...nested.itemChanges)
          res.relationChanges.push(...nested.relationChanges)
          res.trigger.push(...nested.trigger)
          res.logs.push(...nested.logs)
          res.memoriesGained.push(...nested.memoriesGained)
          res.memoriesLost.push(...nested.memoriesLost)
          res.martialArtsLearned.push(...nested.martialArtsLearned)
          res.martialArtsForgotten.push(...nested.martialArtsForgotten)
          if (nested.endingId) res.endingId = nested.endingId
        }
        break
      }
    }
  }
  return res
}
