import type { BattleDef, Condition, ContentPack, Effect, EventDef } from '../core/types'
import { validatePackShape, packError } from './validation'

/** JSON 备份保留扩展字段；公开作品仅包含运行时需要、经过校验的字段。 */
function pick<T extends object, K extends keyof T>(source: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.filter(k => Object.hasOwn(source, k)).map(k => [k, source[k]])) as Pick<T, K>
}

function rule(c: Condition): Condition
function rule(c?: Condition): Condition | undefined
function rule(c?: Condition): Condition | undefined {
  if (!c) return
  if ('all' in c) return { all: c.all.map(v => rule(v)) }
  if ('any' in c) return { any: c.any.map(v => rule(v)) }
  if ('not' in c) return { not: rule(c.not) }
  if ('attr' in c) return pick(c, 'attr', 'op', 'value')
  if ('relation' in c) return pick(c, 'relation', 'op', 'value')
  if ('age' in c) return pick(c, 'age', 'value')
  if ('flag' in c) return pick(c, 'flag', 'value')
  if ('chance' in c) return pick(c, 'chance')
  for (const key of ['tag', 'noTag', 'martialArt', 'noMartialArt', 'eventDone', 'eventNotDone',
    'choiceDone', 'choiceNotDone', 'achievement', 'origin', 'talent', 'item', 'memory', 'noMemory']) {
    if (Object.hasOwn(c, key) && typeof Reflect.get(c, key) === 'string') return { [key]: Reflect.get(c, key) } as Condition
  }
  throw new Error(packError)
}

function effect(e: Effect): Effect {
  switch (e.op) {
    case 'branch': return { op: e.op, when: rule(e.when), then: e.then.map(effect), else: e.else?.map(effect) }
    case 'addAttr': case 'setAttr': return pick(e, 'op', 'attr', 'value')
    case 'clampAttr': return pick(e, 'op', 'attr', 'min', 'max')
    case 'setFlag': return pick(e, 'op', 'flag', 'value')
    case 'addTag': case 'removeTag': return pick(e, 'op', 'tag')
    case 'learnMartialArt': case 'forgetMartialArt': return pick(e, 'op', 'martialArtId')
    case 'addItem': return pick(e, 'op', 'item', 'count')
    case 'addRelation': return pick(e, 'op', 'npc', 'value')
    case 'remember': case 'forgetMemory': return pick(e, 'op', 'memoryId')
    case 'triggerEvent': return pick(e, 'op', 'eventId')
    case 'log': return pick(e, 'op', 'text')
    case 'endGame': return pick(e, 'op', 'endingId')
  }
}

function fight(b: BattleDef): BattleDef {
  return { ...pick(b, 'name','attrs','martialArts','interactive','portrait','characterId','background','gender'),
    win: b.win.map(effect), lose: b.lose.map(effect) }
}

function scene(e: EventDef): EventDef {
  return {
    ...pick(e, 'id', 'kind', 'title', 'text', 'tags', 'checkChainRequires', 'excludeTags', 'weight',
      'priority', 'cooldownYears', 'once', 'minAge', 'maxAge', 'children', 'characters', 'enabled'),
    battle: e.battle && fight(e.battle),
    requires: rule(e.requires), effects: e.effects?.map(effect),
    ending: e.ending && { endingId: e.ending.endingId, when: rule(e.ending.when) },
    choices: e.choices?.map(c => ({
      ...pick(c, 'id', 'text', 'hiddenWhenUnmet'),
      requires: rule(c.requires),
      effects: c.effects.map(effect),
      battle: c.battle && fight(c.battle),
    })),
  }
}

/** 所有人物和结局都属于作品。导出前仍须人工审阅内容、素材和授权。 */
export function playerPack(pack: ContentPack, withAudio = true): ContentPack {
  if (!validatePackShape(pack)) throw new Error(packError)
  const { startConfig, presentation, rules } = pack
  const events = pack.events.filter(e => e.enabled !== false).map(scene)
  if (!events.length) throw new Error('请先写一篇已启用的事件。')
  return {
    schemaVersion: 1, ...pick(pack, 'packId', 'title', 'startAge', 'maxAge'), events,
    attrs: pack.attrs.map(a => pick(a, 'id', 'name', 'min', 'max', 'init', 'hidden', 'desc')),
    tags: pack.tags?.map(t => pick(t, 'id', 'name', 'desc')),
    martialArts: pack.martialArts?.map(t => ({...pick(t,'id','name','desc','kind'),
      moves:t.moves?.map(m => ({...pick(m,'id','name','base','attr','scale','cd','vfx'),
        status:m.status && pick(m.status,'kind','value','duration','trigger')}))})),
    endings: pack.endings.map(e => ({ ...pick(e, 'id', 'title', 'text', 'priority'), requires: rule(e.requires) })),
    achievements: pack.achievements?.map(a => ({ ...pick(a, 'id', 'name', 'desc', 'hidden'), requires: rule(a.requires) })),
    origins: pack.origins?.map(o => ({ ...pick(o, 'id', 'name', 'desc', 'weight'), effects: o.effects.map(effect) })),
    talents: pack.talents?.map(t => ({
      ...pick(t, 'id', 'name', 'desc', 'rarity', 'weight', 'exclude'), effects: t.effects.map(effect),
    })),
    startConfig: startConfig && pick(startConfig, 'originChoices', 'talentCount', 'rerolls', 'showTalentEffects'),
    rules: rules && pick(rules, 'decayAttr', 'combat'),
    presentation: presentation && {
      ...pick(presentation, 'intro', 'cover', 'theme'),
      tracks: withAudio ? presentation.tracks?.map(t => pick(t, 'name', 'data', 'credit', 'group')) : undefined,
    },
    characters: pack.characters?.map(c => ({
      ...pick(c, 'id', 'name', 'subtitle', 'bio', 'portrait', 'entrance', 'entranceStyle', 'entranceMs'),
      memories: c.memories.map(m => pick(m, 'id', 'title', 'text', 'bond')),
    })),
  }
}
