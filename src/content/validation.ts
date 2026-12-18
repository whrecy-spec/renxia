import type { ContentPack } from '../core/types'

type Row = Record<string, unknown>
type Check = (item: unknown) => boolean
const row = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const bool: Check = v => typeof v === 'boolean'
const oneOf = (...keys: string[]): Check => v => str(v) && keys.includes(v)
const optional = (v: unknown, check: Check) => v === undefined || check(v)
const list = (v: unknown, check: Check): boolean => Array.isArray(v) && v.every(check)
const strings = (v: unknown) => list(v, str)
const def = (v: unknown): v is Row => row(v) && str(v.id)
const named = (v: unknown): v is Row => def(v) && str(v.name)
const image: Check = v => str(v) && /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
const audio: Check = v => str(v) && /^data:audio\/(?:mpeg|ogg|wav|mp4);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
const compare = oneOf('>', '>=', '<', '<=', '==', '!=')

// 仅校验结构和数据类型。缺失引用、空标题、重复编号等创作中间态交给质检面板。
function condition(v: unknown, depth = 0): boolean {
  if (!row(v) || depth > 64) return false
  const sub = (child: unknown) => condition(child, depth + 1)
  if ('all' in v) return list(v.all, sub)
  if ('any' in v) return list(v.any, sub)
  if ('not' in v) return sub(v.not)
  if ('attr' in v || 'relation' in v) return str(v.attr ?? v.relation) && compare(v.op) && num(v.value)
  if ('age' in v) return compare(v.age) && num(v.value)
  if ('flag' in v) return str(v.flag) && optional(v.value, bool)
  if ('chance' in v) return num(v.chance)
  return ['tag', 'noTag', 'martialArt', 'noMartialArt', 'eventDone', 'eventNotDone', 'choiceDone',
    'choiceNotDone', 'achievement', 'origin', 'talent', 'item', 'memory', 'noMemory'].some(k => str(v[k]))
}
function effects(v: unknown, depth = 0): boolean {
  return depth <= 64 && list(v, e => {
    if (!row(e)) return false
    switch (e.op) {
      case 'branch': return condition(e.when) && effects(e.then, depth + 1) && optional(e.else, other => effects(other, depth + 1))
      case 'triggerEvent': return str(e.eventId)
      case 'endGame': return str(e.endingId)
      case 'addAttr': case 'setAttr': return str(e.attr) && num(e.value)
      case 'clampAttr': return str(e.attr) && optional(e.min, num) && optional(e.max, num)
      case 'setFlag': return str(e.flag) && optional(e.value, bool)
      case 'addTag': case 'removeTag': return str(e.tag)
      case 'learnMartialArt': case 'forgetMartialArt': return str(e.martialArtId)
      case 'addItem': return str(e.item) && optional(e.count, num)
      case 'addRelation': return str(e.npc) && num(e.value)
      case 'remember': case 'forgetMemory': return str(e.memoryId)
      case 'log': return str(e.text)
      default: return false
    }
  })
}
const bound = (lo:number, hi:number, integer=false):Check => v => num(v) && v >= lo && v <= hi && (!integer || Number.isInteger(v))
function martialMove(m:unknown) {
  return named(m) && str(m.attr) && bound(0,999)(m.base) && bound(0,10)(m.scale) && bound(0,20,true)(m.cd)
    && oneOf('slash','impact','palm','ward','step')(m.vfx) && optional(m.status,s => row(s)
      && oneOf('evade','guard','weaken')(s.kind) && bound(0,100)(s.value) && bound(1,20,true)(s.duration)
      && oneOf('cast','hit')(s.trigger))
}
function battle(b:unknown) {
  return row(b) && str(b.name) && row(b.attrs) && Object.values(b.attrs).every(num) && strings(b.martialArts)
    && effects(b.win) && effects(b.lose) && optional(b.gender,oneOf('male','female'))
    && optional(b.interactive,bool) && optional(b.background,image) && optional(b.portrait,image) && optional(b.characterId,str)
}
function choice(c: unknown) {
  if (!def(c) || !str(c.text) || !optional(c.hiddenWhenUnmet, bool)
    || !optional(c.requires, condition) || !effects(c.effects)) return false
  return optional(c.battle,battle)
}
function event(e: unknown) {
  return def(e) && optional(e.battle,battle) && str(e.title) && str(e.text) && oneOf('random', 'chapter', 'chain', 'flavor')(e.kind)
    && strings(e.tags) && num(e.weight) && optional(e.note, str)
    && ['priority', 'cooldownYears', 'minAge', 'maxAge'].every(k => optional(e[k], num))
    && ['enabled', 'once', 'checkChainRequires'].every(k => optional(e[k], bool))
    && ['excludeTags', 'children', 'characters'].every(k => optional(e[k], strings))
    && optional(e.requires, condition) && optional(e.effects, effects) && optional(e.choices, v => list(v, choice))
    && optional(e.ending, end => row(end) && str(end.endingId) && optional(end.when, condition))
    && optional(e.story, s => row(s) && str(s.lineId) && optional(s.chapterId, str) && optional(s.order, num))
}
function character(c: unknown) {
  return named(c) && str(c.subtitle) && str(c.bio) && optional(c.note, str)
    && optional(c.portrait, image) && optional(c.preferMonogram, bool) && optional(c.entrance, bool)
    && optional(c.entranceStyle, oneOf('petals', 'fade', 'still'))
    && optional(c.entranceMs, v => num(v) && v >= 1000 && v <= 12000)
    && list(c.memories, m => def(m) && str(m.title) && str(m.text) && optional(m.bond, str))
}
function opening(v: unknown) {
  return named(v) && num(v.weight) && str(v.desc) && effects(v.effects)
}

export function validatePackShape(v: unknown): v is ContentPack {
  if (!row(v) || (v.schemaVersion !== undefined && v.schemaVersion !== 1) || !str(v.packId) || !str(v.title)
    || !num(v.startAge) || !num(v.maxAge)
    || !list(v.attrs, a => named(a) && num(a.min) && num(a.max) && num(a.init) && optional(a.desc, str) && optional(a.hidden, bool))
    || !list(v.events, event) || !list(v.endings, e => def(e) && str(e.title) && str(e.text)
      && optional(e.requires, condition) && num(e.priority))) return false
  const many = (key: string, check: Check) => optional(v[key], val => list(val, check))
  return many('characters', character) && many('origins', opening)
    && many('talents', t => row(t) && opening(t) && num(t.rarity) && optional(t.exclude, strings))
    && many('achievements', a => named(a) && str(a.desc) && optional(a.hidden, bool) && optional(a.requires, condition))
    && many('tags',x => named(x) && optional(x.desc,str))
    && many('martialArts',x => named(x) && optional(x.desc,str) && optional(x.kind,oneOf('external','internal','movement'))
      && optional(x.moves,m => list(m,martialMove)))
    && many('storylines', l => def(l) && str(l.title) && str(l.summary) && list(l.chapters, c => def(c) && str(c.title)))
    && optional(v.startConfig, s => row(s) && ['originChoices', 'talentCount', 'rerolls'].every(k => optional(s[k], num))
      && optional(s.showTalentEffects, bool))
    && optional(v.rules, r => row(r) && optional(r.decayAttr, str)
      && optional(r.combat, keys => Array.isArray(keys) && keys.length === 3 && strings(keys)))
    && optional(v.presentation, p => row(p) && optional(p.intro, str) && optional(p.cover, image)
      && optional(p.theme, oneOf('jade', 'dusk', 'vermilion'))
      && optional(p.tracks, ts => list(ts, t => row(t) && str(t.name) && audio(t.data) && optional(t.credit, str) && optional(t.group, str))))
}

export const packError = '无法读取该作品。请使用兼容的 JSON 内容包，检查事件、条件和素材格式。'
export function parsePack(text: string): ContentPack {
  let value: unknown
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw new Error('文件不是有效的 JSON。') }
  if (!validatePackShape(value)) throw new Error(packError)
  return value
}
