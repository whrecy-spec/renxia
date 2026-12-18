import { eventRoutes, randomEntry } from './eventRoutes'
import { choiceEffects } from './battle'
import type { ContentPack, EventDef, Condition, Effect } from './types'
import type { RefSet } from './condition'
import { collectConditionRefs } from './condition'
import { collectEffectRefs } from './effect'
import { findTemplateRefs } from './text'

export type LintLevel = 'error' | 'warn' | 'info'

export interface LintIssue {
  level: LintLevel
  code: string
  message: string
  eventId?: string
  /** 编辑器用来定位字段 */
  where?: 'text' | 'choices' | 'requires' | 'effects' | 'tags' | 'meta' | 'ending'
}

/** 找 children/triggerEvent 的环（DFS） */
function findCycles(pack: ContentPack): string[][] {
  const edges = new Map<string, string[]>()
  for (const ev of pack.events) {
    edges.set(ev.id, eventRoutes(ev).filter(r => !r.ending).map(r => r.target))
  }
  const cycles: string[][] = []
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const stack: string[] = []
  const dfs = (id: string) => {
    if (visiting.has(id)) {
      const idx = stack.indexOf(id)
      cycles.push(stack.slice(idx).concat(id))
      return
    }
    if (visited.has(id)) return
    visiting.add(id)
    stack.push(id)
    for (const n of edges.get(id) ?? []) dfs(n)
    stack.pop()
    visiting.delete(id)
    visited.add(id)
  }
  for (const ev of pack.events) dfs(ev.id)
  return cycles
}

/** 收集效果里设置的 flag（用于「只在条件里出现、从未被设置」检查） */
function collectSetFlags(effects: Effect[] | undefined, out: Set<string>) {
  if (!effects) return
  for (const e of effects) {
    if (e.op === 'setFlag') out.add(e.flag)
    else if (e.op === 'branch') {
      collectSetFlags(e.then, out)
      collectSetFlags(e.else, out)
    }
  }
}

export function lint(pack: ContentPack): LintIssue[] {
  const issues: LintIssue[] = []
  const push = (level: LintLevel, code: string, message: string, eventId?: string, where?: LintIssue['where']) =>
    issues.push({ level, code, message, eventId, where })

  // ---------- 世界设定 ----------
  const attrIds = new Set<string>()
  for (const a of pack.attrs) {
    if (attrIds.has(a.id)) push('error', 'attr_dup', `属性编号重复：${a.id}`)
    attrIds.add(a.id)
    if (a.min >= a.max) push('error', 'attr_range', `属性「${a.name}」范围无效：最小值 ${a.min} 不小于最大值 ${a.max}`)
    if (a.init < a.min || a.init > a.max)
      push('error', 'attr_init', `属性「${a.name}」初始值 ${a.init} 不在 [${a.min}, ${a.max}] 内`)
  }
  const tagIds = new Set((pack.tags ?? []).map((t) => t.id))
  const endingIds = new Set(pack.endings.map((e) => e.id))
  const achievementIds = new Set((pack.achievements ?? []).map((a) => a.id))
  const originIds = new Set((pack.origins ?? []).map((o) => o.id))
  const talentIds = new Set((pack.talents ?? []).map((t) => t.id))

  /** 校验 "eventId:choiceId" 引用 */
  const checkChoiceRef = (ref: string, label: string) => {
    const [eid, cid] = ref.split(':')
    const ev = pack.events.find((e) => e.id === eid)
    if (!ev) {
      push('error', 'choice_ref_event', `${label}引用了不存在的事件：${eid}`)
      return
    }
    if (!(ev.choices ?? []).some((c) => c.id === cid))
      push('error', 'choice_ref_choice', `${label}引用了「${ev.title}」里不存在的选项：${cid}`)
  }

  // ---------- 结局 ----------
  for (const end of pack.endings) {
    if (!end.title.trim()) push('error', 'ending_title', `结局「${end.id}」标题为空`, undefined, 'ending')
    if (!end.text.trim()) push('error', 'ending_text', `结局「${end.id}」正文为空`, undefined, 'ending')
    if (!end.requires)
      push('warn', 'ending_no_requires', `结局「${end.title}」没有条件 = 永远成立，会抢在所有结局之前触发（试跑会立即结束）`, undefined, 'ending')
    const refs = { attrs: new Set<string>(), tags: new Set<string>(), events: new Set<string>(), flags: new Set<string>(), endings: new Set<string>(), choices: new Set<string>(), achievements: new Set<string>(), origins: new Set<string>(), talents: new Set<string>(), items: new Set<string>(), relations: new Set<string>() }
    collectConditionRefs(end.requires, refs)
    for (const a of refs.attrs) if (!attrIds.has(a)) push('error', 'ending_attr', `结局「${end.title}」引用了不存在的属性：${a}`, undefined, 'ending')
    for (const e of refs.events) if (!pack.events.some((x) => x.id === e)) push('error', 'ending_event', `结局「${end.title}」引用了不存在的事件：${e}`, undefined, 'ending')
    for (const c of refs.choices) checkChoiceRef(c, `结局「${end.title}」`)
    for (const a of refs.achievements)
      if (!achievementIds.has(a)) push('error', 'ending_achievement', `结局「${end.title}」引用了不存在的成就：${a}`, undefined, 'ending')
    for (const o of refs.origins)
      if (!originIds.has(o)) push('error', 'ending_origin', `结局「${end.title}」引用了不存在的出身：${o}`, undefined, 'ending')
    for (const t of refs.talents)
      if (!talentIds.has(t)) push('error', 'ending_talent', `结局「${end.title}」引用了不存在的天赋：${t}`, undefined, 'ending')
  }
  if (pack.events.length && !pack.endings.length) push('info', 'no_endings', '未设置结局，到达最大年龄后将使用默认终章。')

  // ---------- 事件 ----------
  const sources = new Map<string, Set<string>>()
  for (const event of pack.events) {
    if (event.enabled === false) continue
    for (const route of eventRoutes(event)) {
      if (route.ending) continue
      if (!sources.has(route.target)) sources.set(route.target, new Set())
      sources.get(route.target)!.add(event.title)
    }
  }
  const seenIds = new Set<string>()
  const referencedAsChild = new Set<string>()
  for (const ev of pack.events) {
    if (seenIds.has(ev.id)) push('error', 'event_dup', `事件编号重复：${ev.id}`, ev.id)
    seenIds.add(ev.id)
    if (ev.enabled !== false) {
      const incoming = sources.get(ev.id)
      if (incoming && randomEntry(ev)) {
        push('warn', 'route_random', `「${ev.title}」由「${[...incoming].join('、')}」引出，也可能独立随机出现。若必须先经历前文，请改为链式事件。`, ev.id, 'meta')
      }
      const routes = eventRoutes(ev)
      for (const id of new Set(ev.children)) {
        const branch = routes.find(r => !r.ending && !r.shared && r.target === id)
        if (branch) push('warn', 'route_shared', `「${branch.label}」和共同后续都指向「${pack.events.find(e => e.id === id)?.title ?? id}」。同次只触发一次，其他选择也会进入这段剧情。`, ev.id, 'choices')
      }
      if (ev.ending && !ev.ending.when && routes.some(r => !r.ending)) push('warn', 'route_ending', '直接进入结局会跳过已安排的后续事件。', ev.id, 'ending')
    }
    if (!ev.title.trim()) push('warn', 'event_title', `事件「${ev.id}」标题为空`, ev.id, 'meta')
    if (!ev.text.trim()) push('error', 'event_text', `事件「${ev.title || ev.id}」正文为空`, ev.id, 'text')
    if (ev.kind !== 'chain' && ev.minAge !== undefined && ev.maxAge !== undefined && ev.minAge > ev.maxAge)
      push('error', 'event_age', `事件「${ev.title}」年龄范围无效：${ev.minAge} > ${ev.maxAge}`, ev.id, 'meta')
    if (ev.enabled !== false && ev.kind === 'random' && (ev.weight ?? 0) <= 0)
      push('warn', 'event_weight', `事件「${ev.title}」权重为 0，不会被随机抽到（适合只能被别的故事引出的链式事件；想让它随机出现请调高权重）`, ev.id, 'meta')
    if (ev.enabled !== false && (ev.choices?.length ?? 0) === 0 && (ev.effects?.length ?? 0) === 0 && (ev.children?.length ?? 0) === 0 && !ev.ending && !ev.battle)
      push('warn', 'event_empty', `事件「${ev.title}」既无选项也无效果，玩家点了不会有任何变化`, ev.id, 'meta')

    // 选项 id 重复
    const choiceIds = new Set<string>()
    for (const c of ev.choices ?? []) {
      if (c.battle && !c.battle.name.trim()) push('error', 'battle_name', `「${ev.title}」请填写对手姓名`, ev.id, 'choices')
      if (choiceIds.has(c.id)) push('error', 'choice_dup', `事件「${ev.title}」选项 id 重复：${c.id}`, ev.id, 'choices')
      choiceIds.add(c.id)
      if (!c.text.trim()) push('warn', 'choice_text', `事件「${ev.title}」有选项文字为空`, ev.id, 'choices')
    }

    // 条件/效果引用
    const refs = { attrs: new Set<string>(), tags: new Set<string>(), events: new Set<string>(), flags: new Set<string>(), endings: new Set<string>(), choices: new Set<string>(), achievements: new Set<string>(), origins: new Set<string>(), talents: new Set<string>(), items: new Set<string>(), relations: new Set<string>() }
    collectConditionRefs(ev.requires, refs)
    for (const c of ev.choices ?? []) collectConditionRefs(c.requires, refs)
    collectEffectRefs(ev.effects, refs); collectEffectRefs(ev.battle?.win,refs); collectEffectRefs(ev.battle?.lose,refs)
    for (const c of ev.choices ?? []) collectEffectRefs(choiceEffects(c), refs)
    for (const a of refs.attrs)
      if (!attrIds.has(a)) push('error', 'event_attr', `事件「${ev.title}」引用了不存在的属性：${a}`, ev.id)
    for (const e of refs.events)
      if (!seenIds.has(e) && !pack.events.some((x) => x.id === e))
        push('error', 'event_ref', `事件「${ev.title}」引用了不存在的事件：${e}`, ev.id)
    for (const e of refs.endings)
      if (!endingIds.has(e)) push('error', 'event_ending_ref', `事件「${ev.title}」引用了不存在的结局：${e}`, ev.id)
    for (const c of refs.choices) checkChoiceRef(c, `事件「${ev.title}」`)
    for (const ac of refs.achievements)
      if (!achievementIds.has(ac)) push('error', 'event_achievement', `事件「${ev.title}」引用了不存在的成就：${ac}`, ev.id)
    for (const o of refs.origins)
      if (!originIds.has(o)) push('error', 'event_origin', `事件「${ev.title}」引用了不存在的出身：${o}`, ev.id)
    for (const t of refs.talents)
      if (!talentIds.has(t)) push('error', 'event_talent', `事件「${ev.title}」引用了不存在的天赋：${t}`, ev.id)
    for (const t of ev.excludeTags ?? []) if (!tagIds.has(t)) push('info', 'tag_undef', `事件「${ev.title}」的互斥状态未在世界设定里定义：${t}`, ev.id, 'tags')
    for (const t of refs.tags) if (!tagIds.has(t)) push('info', 'tag_undef', `事件「${ev.title}」引用的标签未定义：${t}`, ev.id, 'tags')

    // 模板
    for (const key of findTemplateRefs(ev.text)) {
      if (key === 'age') continue
      if (key.startsWith('attr:') && !attrIds.has(key.slice(5)))
        push('error', 'template_attr', `事件「${ev.title}」正文变量引用了不存在的属性：${key}`, ev.id, 'text')
      else if (key.startsWith('attrName:') && !attrIds.has(key.slice(9)))
        push('error', 'template_attr', `事件「${ev.title}」正文变量引用了不存在的属性：${key}`, ev.id, 'text')
      else if (key.startsWith('npc:') && !pack.characters?.some((c) => c.id === key.slice(4)))
        push('error', 'template_character', `事件「${ev.title}」引用了不存在的人物：${key.slice(4)}`, ev.id, 'text')
      else if (!key.startsWith('attr:') && !key.startsWith('attrName:') && !key.startsWith('tag:') && !key.startsWith('npc:'))
        push('warn', 'template_unknown', `事件「${ev.title}」正文里有未知变量：{${key}}`, ev.id, 'text')
    }

    for (const child of ev.children ?? []) referencedAsChild.add(child)
  }

  // 引用不存在的事件（children 也要查）
  for (const ev of pack.events) {
    for (const child of ev.children ?? []) {
      if (!pack.events.some((e) => e.id === child))
        push('error', 'event_child', `事件「${ev.title}」的「后续事件」引用了不存在的事件：${child}`, ev.id, 'meta')
    }
  }
  // 事件引用的 endingId
  for (const ev of pack.events) {
    if (ev.ending && !endingIds.has(ev.ending.endingId))
      push('error', 'event_ending', `事件「${ev.title}」的结局引用不存在：${ev.ending.endingId}`, ev.id, 'meta')
  }

  // 循环
  for (const cycle of findCycles(pack)) {
    push('error', 'cycle', `事件互相触发，会无限循环：${cycle.join(' → ')}`, cycle[0], 'meta')
  }

  // 不可达提示：一次性随机事件 + 权重0 + 没人引用（章节/强制事件不算，它们靠 priority 触发）
  for (const ev of pack.events) {
    if (ev.enabled !== false && ev.kind === 'random' && ev.once && (ev.weight ?? 0) <= 0 && !referencedAsChild.has(ev.id)) {
      const triggered = pack.events.some((x) => {
        const all = [
          ...(x.effects ?? []), ...(x.battle?.win ?? []), ...(x.battle?.lose ?? []),
          ...(x.choices ?? []).flatMap((c) => choiceEffects(c)),
        ]
        return JSON.stringify(all).includes(ev.id)
      })
      if (!triggered)
        push('warn', 'unreachable', `事件「${ev.title}」无法被触发：只发生一次 + 权重 0 + 没有事件引用它`, ev.id, 'meta')
    }
  }

  // 属性未被使用（info）
  const usedAttrs = new Set<string>((pack.martialArts ?? []).flatMap(a => (a.moves ?? []).filter(m=>m.scale!==0).map(m=>m.attr)))
  for (const ev of pack.events) {
    const refs = { attrs: new Set<string>(), tags: new Set<string>(), events: new Set<string>(), flags: new Set<string>(), endings: new Set<string>(), choices: new Set<string>(), achievements: new Set<string>(), origins: new Set<string>(), talents: new Set<string>(), items: new Set<string>(), relations: new Set<string>() }
    collectConditionRefs(ev.requires, refs)
    for (const c of ev.choices ?? []) collectConditionRefs(c.requires, refs)
    collectEffectRefs(ev.effects, refs); collectEffectRefs(ev.battle?.win,refs); collectEffectRefs(ev.battle?.lose,refs)
    for (const c of ev.choices ?? []) collectEffectRefs(choiceEffects(c), refs)
    for (const a of refs.attrs) usedAttrs.add(a)
  }
  for (const end of pack.endings) {
    const refs = { attrs: new Set<string>(), tags: new Set<string>(), events: new Set<string>(), flags: new Set<string>(), endings: new Set<string>(), choices: new Set<string>(), achievements: new Set<string>(), origins: new Set<string>(), talents: new Set<string>(), items: new Set<string>(), relations: new Set<string>() }
    collectConditionRefs(end.requires, refs)
    for (const a of refs.attrs) usedAttrs.add(a)
  }
  for (const a of pack.attrs) {
    if (!usedAttrs.has(a.id) && !a.hidden)
      push('info', 'attr_unused', `属性「${a.name}」没有被任何事件或结局使用`)
  }

  // 剧情开关：条件里引用、但没有任何事件设置它 → 大概率是拼写错误或漏配
  const usedFlags = new Set<string>()
  const setFlags = new Set<string>()
  for (const ev of pack.events) {
    const refs: RefSet = { attrs: new Set(), tags: new Set(), events: new Set(), flags: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set() }
    collectConditionRefs(ev.requires, refs)
    for (const c of ev.choices ?? []) collectConditionRefs(c.requires, refs)
    for (const f of refs.flags) usedFlags.add(f)
    collectSetFlags(ev.effects, setFlags); collectSetFlags(ev.battle?.win,setFlags); collectSetFlags(ev.battle?.lose,setFlags)
    for (const c of ev.choices ?? []) collectSetFlags(choiceEffects(c), setFlags)
  }
  for (const end of pack.endings) {
    const refs: RefSet = { attrs: new Set(), tags: new Set(), events: new Set(), flags: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set() }
    collectConditionRefs(end.requires, refs)
    for (const f of refs.flags) usedFlags.add(f)
  }
  for (const f of usedFlags) {
    if (!setFlags.has(f))
      push('warn', 'flag_never_set', `剧情开关「${f}」只在条件里出现，没有任何事件设置它（条件可能永远不成立，检查拼写/漏配）`)
  }

  // ---------- 开局：出身 / 天赋 ----------
  const checkOpeningEffects = (label: string, effects: Effect[], code: string) => {
    const refs: RefSet = { attrs: new Set(), tags: new Set(), events: new Set(), flags: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set() }
    collectEffectRefs(effects, refs)
    for (const a of refs.attrs)
      if (!attrIds.has(a)) push('error', `${code}_attr`, `${label}引用了不存在的属性：${a}`)
    for (const e of refs.events)
      if (!seenIds.has(e)) push('error', `${code}_event`, `${label}引用了不存在的事件：${e}`)
    for (const en of refs.endings)
      if (!endingIds.has(en)) push('error', `${code}_ending`, `${label}引用了不存在的结局：${en}`)
  }

  const originSeen = new Set<string>()
  for (const o of pack.origins ?? []) {
    if (originSeen.has(o.id)) push('error', 'origin_dup', `出身编号重复：${o.id}`)
    originSeen.add(o.id)
    if (!o.name.trim()) push('warn', 'origin_name', `出身「${o.id}」名称为空`)
    checkOpeningEffects(`出身「${o.name || o.id}」`, o.effects, 'origin')
  }

  const talentSeen = new Set<string>()
  for (const t of pack.talents ?? []) {
    if (talentSeen.has(t.id)) push('error', 'talent_dup', `天赋编号重复：${t.id}`)
    talentSeen.add(t.id)
    if (!t.name.trim()) push('warn', 'talent_name', `天赋「${t.id}」名称为空`)
    if (![0, 1, 2, 3].includes(t.rarity)) push('warn', 'talent_rarity', `天赋「${t.name}」稀有度 ${t.rarity} 超出 0–3`)
    for (const ex of t.exclude ?? []) {
      if (!(pack.talents ?? []).some((x) => x.id === ex))
        push('error', 'talent_exclude', `天赋「${t.name}」的互斥项不存在：${ex}`)
    }
    checkOpeningEffects(`天赋「${t.name || t.id}」`, t.effects, 'talent')
  }

  const cfg = pack.startConfig
  if (cfg) {
    if (cfg.originChoices > (pack.origins?.length ?? 0) && cfg.originChoices > 0)
      push('warn', 'origin_pool_small', `开局要展示 ${cfg.originChoices} 个出身，但出身库只有 ${pack.origins?.length ?? 0} 个`)
    if (cfg.talentCount > (pack.talents?.length ?? 0) && cfg.talentCount > 0)
      push('warn', 'talent_pool_small', `开局要抽 ${cfg.talentCount} 个天赋，但天赋库只有 ${pack.talents?.length ?? 0} 个`)
  }

  // ---------- 成就 ----------
  const achIds = new Set<string>()
  for (const a of pack.achievements ?? []) {
    if (achIds.has(a.id)) push('error', 'achievement_dup', `成就 id 重复：${a.id}`)
    achIds.add(a.id)
    if (!a.name.trim()) push('warn', 'achievement_name', `成就「${a.id}」名称为空`)
    if (!a.requires) push('warn', 'achievement_no_requires', `成就「${a.name}」没有达成条件，会开局即解锁`)
    const refs: RefSet = { attrs: new Set(), tags: new Set(), events: new Set(), flags: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set() }
    collectConditionRefs(a.requires, refs)
    for (const at of refs.attrs)
      if (!attrIds.has(at)) push('error', 'achievement_attr', `成就「${a.name}」引用了不存在的属性：${at}`)
    for (const e of refs.events)
      if (!seenIds.has(e)) push('error', 'achievement_event', `成就「${a.name}」引用了不存在的事件：${e}`)
    for (const c of refs.choices) checkChoiceRef(c, `成就「${a.name}」`)
    for (const ac of refs.achievements) {
      if (ac === a.id) push('error', 'achievement_self', `成就「${a.name}」的条件引用了自己`)
      else if (!achievementIds.has(ac)) push('error', 'achievement_ref', `成就「${a.name}」引用了不存在的成就：${ac}`)
    }
  }

  // ---------- 剧情线与人物记忆（均为可选字段，旧作品无需迁移） ----------
  const lineIds = new Set<string>()
  for (const line of pack.storylines ?? []) {
    if (!line.id || lineIds.has(line.id)) push('error', 'storyline_dup', `剧情线编号为空或重复：${line.id}`)
    lineIds.add(line.id)
    const chapters = new Set<string>()
    for (const chapter of line.chapters) {
      if (!chapter.id || chapters.has(chapter.id)) push('error', 'chapter_dup', `剧情线「${line.title}」内章节编号为空或重复：${chapter.id}`)
      chapters.add(chapter.id)
    }
  }
  const characterIds = new Set<string>(), memoryIds = new Set<string>(), gainedMemories = new Set<string>()
  for (const c of pack.characters ?? []) {
    if (!c.id || characterIds.has(c.id)) push('error', 'character_dup', `人物编号为空或重复：${c.id}`)
    characterIds.add(c.id)
    if (!c.name.trim()) push('warn', 'character_name', `人物「${c.id}」尚未填写姓名`)
    for (const m of c.memories) {
      if (!m.id || memoryIds.has(m.id)) push('error', 'memory_dup', `记忆编号为空或重复：${m.id}`)
      memoryIds.add(m.id)
      if (!m.title.trim() || !m.text.trim()) push('warn', 'memory_text', `人物「${c.name}」的记忆「${m.title || m.id}」还缺名称或叙述`)
    }
  }
  const martialArtIds = new Set<string>()
  for (const art of pack.martialArts ?? []) {
    if (!art.id.trim() || martialArtIds.has(art.id)) push('error', 'martial_art_dup', `武学编号为空或重复：${art.id}`)
    martialArtIds.add(art.id)
    const moveIds=new Set<string>()
    for(const m of art.moves ?? []) {
      if (!m.id.trim() || moveIds.has(m.id)) push('error','move_duplicate',`武学「${art.name}」中招式编号重复或为空`)
      moveIds.add(m.id)
      if(!m.name.trim()) push('warn','move_name',`武学「${art.name}」有未命名招式`)
      if(m.scale && !attrIds.has(m.attr)) push('warn','move_attr',`招式「${m.name}」的加成属性不存在`)
    }
    if (!art.name.trim()) push('warn', 'martial_art_name', `武学「${art.id}」尚未填写名称`)
  }
  const freshRefs = (): RefSet => ({ attrs: new Set(), tags: new Set(), flags: new Set(), events: new Set(), endings: new Set(), choices: new Set(), achievements: new Set(), origins: new Set(), talents: new Set(), items: new Set(), relations: new Set(), memories: new Set(), martialArts: new Set() })
  const checkDefinitionRefs = (label: string, refs: RefSet, eventId?: string) => {
    for (const id of refs.memories ?? []) if (!memoryIds.has(id)) push('error', 'memory_ref', `${label}引用了不存在的记忆：${id || '（未选择）'}`, eventId)
    for (const id of refs.martialArts ?? []) if (typeof id !== 'string' || !id.trim() || !martialArtIds.has(id)) push('error', 'martial_art_ref', `${label}引用了不存在的武学：${id || '（未选择）'}`, eventId)
  }
  const gains = (effects: Effect[] | undefined) => {
    for (const e of effects ?? []) {
      if (e.op === 'remember') gainedMemories.add(e.memoryId)
      if (e.op === 'branch') { gains(e.then); gains(e.else) }
    }
  }
  for (const ev of pack.events) {
    if (ev.story) {
      const line = pack.storylines?.find((l) => l.id === ev.story!.lineId)
      if (!line) push('warn', 'storyline_ref', `事件「${ev.title}」所属剧情线已不存在，已列入待编排`, ev.id)
      else if (ev.story.chapterId && !line.chapters.some((c) => c.id === ev.story!.chapterId)) push('warn', 'chapter_ref', `事件「${ev.title}」所属章节已不存在，已列入未分章`, ev.id)
    }
    for (const id of ev.characters ?? []) if (!characterIds.has(id)) push('error', 'character_ref', `事件「${ev.title}」出场人物不存在：${id}`, ev.id)
    const refs = freshRefs()
    collectConditionRefs(ev.requires, refs); collectConditionRefs(ev.ending?.when, refs); collectEffectRefs(ev.effects, refs); collectEffectRefs(ev.battle?.win,refs); collectEffectRefs(ev.battle?.lose,refs); gains(ev.effects)
    for (const c of ev.choices ?? []) { collectConditionRefs(c.requires, refs); collectEffectRefs(choiceEffects(c), refs); gains(choiceEffects(c)); c.battle?.martialArts.forEach(id => refs.martialArts?.add(id)) }
    for (const b of [ev.battle,...(ev.choices??[]).map(c=>c.battle)]) {
      if(!b) continue
      if(b.characterId && !characterIds.has(b.characterId)) push('warn','battle_portrait_ref',`「${ev.title}」敌人的人物引用已失效，将使用专属或默认立绘`, ev.id)
      for (const id of b.martialArts) refs.martialArts?.add(id)
    }
    gains(ev.battle?.win); gains(ev.battle?.lose)
    checkDefinitionRefs(`事件「${ev.title}」`, refs, ev.id)
  }
  for (const end of [...pack.endings, ...(pack.achievements ?? [])]) {
    const refs = freshRefs(); collectConditionRefs(end.requires, refs)
    checkDefinitionRefs(`「${'title' in end ? end.title : end.name}」`, refs)
  }
  for (const opening of [...(pack.origins ?? []), ...(pack.talents ?? [])]) {
    const refs = freshRefs(); collectEffectRefs(opening.effects, refs); gains(opening.effects)
    checkDefinitionRefs(`开局「${opening.name}」`, refs)
  }
  for (const c of pack.characters ?? []) for (const m of c.memories) {
    if (!gainedMemories.has(m.id)) push('info', 'memory_never_gained', `记忆「${c.name} · ${m.title}」尚未接到任何“记住”效果中，玩家不会获得它`)
  }
  return issues
}

/** 统计各等级问题数 */
export function lintSummary(issues: LintIssue[]) {
  return {
    error: issues.filter((i) => i.level === 'error').length,
    warn: issues.filter((i) => i.level === 'warn').length,
    info: issues.filter((i) => i.level === 'info').length,
    total: issues.length,
  }
}


