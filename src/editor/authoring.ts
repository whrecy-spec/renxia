import { eventRoutes } from '../core/eventRoutes'
import { choiceEffects } from '../core'
import type { Condition, ContentPack, EventDef } from '../core'
import { collectConditionRefs, collectEffectRefs, type RefSet } from '../core'

function emptyRefs(): RefSet {
  return { attrs: new Set(), tags: new Set(), flags: new Set(), events: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set(), memories: new Set(), martialArts: new Set() }
}

export function eventRefs(event: EventDef) {
  const refs = emptyRefs()
  collectConditionRefs(event.requires, refs)
  collectConditionRefs(event.ending?.when, refs)
  collectEffectRefs(event.effects, refs)
  for (const c of event.choices ?? []) { collectConditionRefs(c.requires, refs); collectEffectRefs(choiceEffects(c), refs); c.battle?.martialArts.forEach(id => refs.martialArts?.add(id)) }
  if (event.battle) {
    collectEffectRefs(event.battle.win, refs); collectEffectRefs(event.battle.lose, refs)
    event.battle.martialArts.forEach(id => refs.martialArts?.add(id))
  }
  for (const battle of [event.battle, ...(event.choices ?? []).map(c => c.battle)]) {
    if (battle?.characterId) refs.relations.add(battle.characterId)
  }
  for (const id of event.characters ?? []) refs.relations.add(id)
  for (const match of event.text.matchAll(/\{npc:([^{}]+)\}/g)) refs.relations.add(match[1])
  return refs
}

export function packRefs(pack: ContentPack) {
  const refs = emptyRefs()
  const merge = (sub: RefSet) => {
    for (const key of Object.keys(refs) as (keyof RefSet)[]) for (const id of sub[key] ?? []) refs[key]?.add(id)
  }
  pack.events.forEach((e) => merge(eventRefs(e)))
  for (const e of [...pack.endings, ...(pack.achievements ?? [])]) collectConditionRefs(e.requires, refs)
  for (const e of [...(pack.origins ?? []), ...(pack.talents ?? [])]) collectEffectRefs(e.effects, refs)
  return refs
}

export interface StoryLink { from: string; to: string; kind: 'event' | 'ending'; label: string }
/** 仅展示真实配置的关联；编排顺序不会暗中生成触发效果。 */
export function storyLinks(pack: ContentPack): StoryLink[] {
  const links: StoryLink[] = []
  const conditions = (to: string, c: Condition | undefined, kind: StoryLink['kind'], label: string) => {
    if (!c) return
    if ('all' in c || 'any' in c) ('all' in c ? c.all : c.any).forEach((x) => conditions(to, x, kind, `${label}${'any' in c ? '（或）' : ''}`))
    else if ('not' in c) conditions(to, c.not, kind, `${label}（取反）`)
    else if ('eventDone' in c || 'eventNotDone' in c) links.push({ from: 'eventDone' in c ? c.eventDone : c.eventNotDone, to, kind, label: `${label} · ${'eventDone' in c ? '经历过' : '未经历'}` })
    else if ('choiceDone' in c || 'choiceNotDone' in c) {
      const [id, choice] = ('choiceDone' in c ? c.choiceDone : c.choiceNotDone).split(':')
      const name = pack.events.find((e) => e.id === id)?.choices?.find((x) => x.id === choice)?.text ?? choice
      links.push({ from: id, to, kind, label: `${label} · ${'choiceDone' in c ? '选过' : '未选'}「${name}」` })
    }
  }
  for (const e of pack.events) {
    for (const route of eventRoutes(e)) {
      links.push({ from: e.id, to: route.target, kind: route.ending ? 'ending' : 'event', label: route.label })
    }
    for (const c of e.choices ?? []) {
      conditions(e.id, c.requires, 'event', `选项「${c.text}」的条件`)
    }
    conditions(e.id, e.requires, 'event', '前置条件')
    conditions(e.id, e.ending?.when, 'event', '结局生效条件')
  }
  for (const e of pack.endings) conditions(e.id, e.requires, 'ending', '结局条件')
  return links.filter((link, i) => links.findIndex((x) => x.from === link.from && x.to === link.to && x.kind === link.kind && x.label === link.label) === i)
}

interface ContentUse { label: string; eventId?: string }

function forEachContentUse(pack: ContentPack, visit: (refs: RefSet, use: ContentUse) => void) {
  for (const e of pack.events) visit(eventRefs(e), { label: `事件 · ${e.title}`, eventId: e.id })
  for (const e of [...pack.endings, ...(pack.achievements ?? [])]) {
    const refs = emptyRefs(); collectConditionRefs(e.requires, refs)
    visit(refs, { label: 'title' in e ? `结局 · ${e.title}` : `成就 · ${e.name}` })
  }
  for (const e of [...(pack.origins ?? []), ...(pack.talents ?? [])]) {
    const refs = emptyRefs(); collectEffectRefs(e.effects, refs)
    visit(refs, { label: `开局 · ${e.name}` })
  }
}

export function characterUses(pack: ContentPack, characterId: string, memoryId?: string) {
  const memoryIds = new Set(memoryId ? [memoryId] : pack.characters?.find((c) => c.id === characterId)?.memories.map((m) => m.id) ?? [])
  const uses: ContentUse[] = []
  forEachContentUse(pack, (refs, use) => {
    if ((!memoryId && refs.relations.has(characterId)) || [...(refs.memories ?? [])].some((id) => memoryIds.has(id))) uses.push(use)
  })
  return uses
}

export function martialArtUses(pack: ContentPack): Map<string, ContentUse[]> {
  const uses = new Map<string, ContentUse[]>()
  forEachContentUse(pack, (refs, use) => {
    for (const id of refs.martialArts ?? []) {
      const list = uses.get(id)
      if (list) list.push(use)
      else uses.set(id, [use])
    }
  })
  return uses
}
