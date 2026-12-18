import { withEventBattle } from './battleChoices'
import { decayKey } from './battle'
import type {
  AttrChange,
  ChoiceDef,
  ContentPack,
  EventDef,
  GameState,
  LifeResult,
  LogEntry,
} from './types'
import { createRng, weightedSample, type Rng } from './rng'
import { evalCondition } from './condition'
import { applyEffects } from './effect'
import { renderText } from './text'
import { drawOrigins, drawTalents, openingConfig } from './setup'
import { randomEntry } from './eventRoutes'
import { duel } from './battle'
import { settleEncounter } from './activeBattle'
import { meetCharacter, knownCharacters } from './characters'

export interface LifeOptions {
  /** 每年抽几个随机事件（默认 1–2，按年龄浮动） */
  drawsPerYear?: number
  /** 每年最多结算几个事件，防止链式爆炸 */
  maxEventsPerYear?: number
  /** 仅供作者定点试演：直接使用指定状态，不执行开局效果 */
  skipOpening?: boolean
}

/** 开局选择（背景 + 天赋）；不传则由引擎按权重自动抽（headless / 旧内容包） */
export interface LifeSetup {
  originId?: string
  talentIds?: string[]
}

export type EngineStep =
  | { type: 'year'; age: number }
  | { type: 'event'; event: EventDef; choices: ChoiceDef[] }
  | { type: 'end'; result: LifeResult }

/** 一个「人生」的运行时。纯数据 + 纯逻辑，不依赖 DOM，可在 Node 里跑 */
export class LifeEngine {
  readonly pack: ContentPack
  readonly state: GameState
  private rng: Rng
  private queue: string[] = []
  private current: EventDef | null = null
  private currentChoices: ChoiceDef[] = []
  private initialized = false
  private ended = false
  private yearEventCount = 0
  private readonly draws: number
  private readonly maxEventsPerYear: number

  constructor(pack: ContentPack, seed: number, opts: LifeOptions = {}, setup?: LifeSetup) {
    this.pack = pack
    this.rng = createRng(seed)
    this.draws = opts.drawsPerYear ?? 2
    this.maxEventsPerYear = opts.maxEventsPerYear ?? 6
    this.state = {
      seed,
      rngState: seed,
      age: pack.startAge,
      attrs: {},
      flags: {},
      tags: [],
      martialArts: [],
      items: {},
      relations: {},
      eventCounts: {},
      lastFiredAge: {},
      log: [],
      choiceCounts: {},
      achievements: [],
    }
    for (const a of pack.attrs) this.state.attrs[a.id] = a.init
    if (!opts.skipOpening) {
      this.applySetup(setup)
      this.checkAchievements()
    }
  }

  /** 隔离的试演副本：不会修改作品或玩家存档。 */
  static forTrial(pack: ContentPack, seed: number, snapshot: GameState): LifeEngine {
    const engine = new LifeEngine(pack, seed, { skipOpening: true })
    Object.assign(engine.state, JSON.parse(JSON.stringify(snapshot)), { seed, rngState: seed, log: [], endingId: undefined, dead: undefined })
    engine.state.metCharacters = knownCharacters(pack, engine.state).map(c => c.id)
    engine.initialized = true
    return engine
  }

  /** 只跳过抽签，按正式规则检查入场与选项条件。 */
  openTrialEvent(eventId: string): EngineStep | null {
    const ev = this.pack.events.find((e) => e.id === eventId)
    if (!ev || !this.canEnterQueued(ev)) return null
    this.current = ev
    this.currentChoices = withEventBattle(ev, (ev.choices ?? []).filter((c) => evalCondition(c.requires, this.state, this.rng)))
    return { type: 'event', event: ev, choices: this.currentChoices }
  }

  /** 检查成就：满足条件即解锁（每次事件结算、每年推进后调用） */
  private checkAchievements(): void {
    const defs = this.pack.achievements ?? []
    if (defs.length === 0) return
    for (const a of defs) {
      if (this.state.achievements.includes(a.id)) continue
      if (evalCondition(a.requires, this.state, this.rng)) this.state.achievements.push(a.id)
    }
  }

  /** 应用开局背景与天赋：效果作用到初始属性/标签/flag 上，触发的链式事件进入队列 */
  private applySetup(setup?: LifeSetup): void {
    const cfg = openingConfig(this.pack)
    const origins = this.pack.origins ?? []
    if (origins.length > 0 && cfg.originChoices > 0) {
      const origin = setup?.originId
        ? origins.find((o) => o.id === setup.originId)
        : drawOrigins(this.pack, this.rng, 1)[0]
      if (origin) {
        this.state.originId = origin.id
        const res = applyEffects(origin.effects, this.state, this.pack, this.rng)
        if (res.trigger.length > 0) this.queue.unshift(...res.trigger)
      }
    }
    const talents = this.pack.talents ?? []
    if (talents.length > 0 && cfg.talentCount > 0) {
      const ids = setup?.talentIds
        ? setup.talentIds.filter((id) => talents.some((t) => t.id === id))
        : drawTalents(this.pack, this.rng, cfg.talentCount).map((t) => t.id)
      this.state.talentIds = ids
      for (const id of ids) {
        const talent = talents.find((t) => t.id === id)
        if (!talent) continue
        const res = applyEffects(talent.effects, this.state, this.pack, this.rng)
        if (res.trigger.length > 0) this.queue.unshift(...res.trigger)
      }
    }
  }

  get finished(): boolean {
    return this.ended
  }

  get age(): number {
    return this.state.age
  }

  get currentEvent(): EventDef | null {
    return this.current
  }

  private finish(endingId: string): void {
    if (this.ended) return
    this.ended = true
    this.current = null
    this.currentChoices = []
    this.state.endingId = endingId
    this.state.rngState = this.rng.state()
  }

  /** 按优先级检查结局，第一个满足即结束 */
  private checkEnding(): void {
    if (this.ended) return
    const list = [...this.pack.endings].sort((a, b) => b.priority - a.priority)
    for (const e of list) {
      if (evalCondition(e.requires, this.state, this.rng)) {
        this.finish(e.id)
        return
      }
    }
  }

  private canFire(e: EventDef): boolean {
    if (e.enabled === false) return false
    if (e.once && (this.state.eventCounts[e.id] ?? 0) > 0) return false
    if (e.minAge !== undefined && this.state.age < e.minAge) return false
    if (e.maxAge !== undefined && this.state.age > e.maxAge) return false
    const cd = e.cooldownYears ?? 0
    const last = this.state.lastFiredAge[e.id]
    if (cd > 0 && last !== undefined && this.state.age - last < cd) return false
    if (e.excludeTags && e.excludeTags.some((t) => this.state.tags.includes(t))) return false
    if (!evalCondition(e.requires, this.state, this.rng)) return false
    return true
  }

  private canEnterQueued(e: EventDef): boolean {
    if (e.kind !== 'chain') return this.canFire(e)
    return e.enabled !== false && !(e.once && this.state.eventCounts[e.id]) && (!e.checkChainRequires || evalCondition(e.requires, this.state, this.rng))
  }

  private fillQueue(): void {
    const candidates = this.pack.events.filter((e) => e.kind !== 'chain' && this.canFire(e))
    const forced = candidates
      .filter((e) => (e.priority ?? 0) >= 100)
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    // 随机池只收「随机事件 / 氛围事件」；章节（强制）与链式（被引出）不进随机池。
    // 之前只按 weight/priority 过滤，导致 weight>0 的链式事件也会被随机抽到。
    const randomPool = candidates.filter(randomEntry)
    const picked = weightedSample(this.rng, randomPool, this.draws, (e) => e.weight)
    for (const e of [...forced, ...picked]) this.queue.push(e.id)
  }

  private advanceYear(): void {
    this.state.age += 1
    this.yearEventCount = 0
    const key = decayKey(this.pack)
    if (key && this.state.attrs[key] !== undefined) {
      const min = this.pack.attrs.find(a => a.id === key)?.min ?? 0
      this.state.attrs[key] = Math.max(min, this.state.attrs[key] - 1)
    }
    this.checkAchievements()
    this.checkEnding()
    if (this.ended) return
    if (this.state.age > this.pack.maxAge) {
      // 兜底：走 content 里定义的最终结局；没有则记寿终
      this.checkEnding()
      if (!this.ended) this.finish('end_default')
      return
    }
    this.fillQueue()
  }

  private resolve(ev: EventDef, choice: ChoiceDef | undefined, active?: ReturnType<typeof settleEncounter>): LogEntry {
    const previousCount = this.state.metCharacters?.length ?? 0
    for (const id of ev.characters ?? []) meetCharacter(this.state, id)
    const battle = choice?.battle
    const result = active ?? (battle && duel(this.pack, this.state, battle))
    const common = choice ? choice.effects : ev.effects
    const effects = battle && result
      ? [...(common ?? []), ...(result.won ? battle.win : battle.lose)]
      : common
    const res = applyEffects(effects, this.state, this.pack, this.rng)
    const changes: AttrChange[] = res.changes
    this.state.eventCounts[ev.id] = (this.state.eventCounts[ev.id] ?? 0) + 1
    this.state.lastFiredAge[ev.id] = this.state.age
    const authoredChoice = choice && ev.choices?.find(c => c.id === choice.id)
    if (authoredChoice) {
      // 记录「选过哪个选项」，供结局/成就条件用（choiceDone）
      const key = `${ev.id}:${authoredChoice.id}`
      this.state.choiceCounts[key] = (this.state.choiceCounts[key] ?? 0) + 1
    }
    this.yearEventCount += 1
    const entry: LogEntry = {
      age: this.state.age,
      eventId: ev.id,
      eventTitle: ev.title,
      choiceId: authoredChoice?.id,
      choiceText: authoredChoice?.text,
      text: renderText(ev.text, this.state, this.pack),
      changes,
    }
    // 出场、关系和记忆都经由 meetCharacter 去重，按实际结识顺序记录。
    const firstMet = this.state.metCharacters?.slice(previousCount)
    if (firstMet?.length) entry.firstMet = firstMet
    // 作者用 log 效果写的句子合并进同一条编年史，避免出现同名空行
    if (result) res.logs.unshift(result.summary)
    if (res.logs.length > 0) entry.logs = res.logs
    // 标签 / 物品 / 关系的变化：只在有变化时写入字段（旧存档/旧测试不受影响）
    if (res.tagGained.length > 0) entry.tagGained = res.tagGained
    if (res.tagLost.length > 0) entry.tagLost = res.tagLost
    if (res.itemChanges.length > 0) entry.itemChanges = res.itemChanges
    if (res.relationChanges.length > 0) entry.relationChanges = res.relationChanges
    if (res.memoriesGained.length > 0) entry.memoriesGained = res.memoriesGained
    if (res.memoriesLost.length > 0) entry.memoriesLost = res.memoriesLost
    if (res.martialArtsLearned.length > 0) entry.martialArtsLearned = res.martialArtsLearned
    if (res.martialArtsForgotten.length > 0) entry.martialArtsForgotten = res.martialArtsForgotten
    // 结算后检查成就，记录本次新解锁的
    const before = this.state.achievements.length
    this.checkAchievements()
    if (this.state.achievements.length > before) {
      entry.unlocked = this.state.achievements.slice(before)
    }
    this.state.log.push(entry)
    // 链式/触发事件进队列（插到队首，优先结算）
    // 同次结算中选项、战斗和共同后续指向同一事件时，只排一次。
    const queued = [...new Set([...res.trigger, ...(ev.children ?? [])])]
    if (queued.length > 0) this.queue.unshift(...queued)
    if (res.endingId) {
      this.finish(res.endingId)
      return entry
    }
    if (ev.ending) {
      const when = ev.ending.when
      if (!when || evalCondition(when, this.state, this.rng)) {
        this.finish(ev.ending.endingId)
        return entry
      }
    }
    this.checkEnding()
    return entry
  }

  /** 玩家为当前事件做选择 */
  choose(choiceId: string, battleActions?: readonly string[]): LogEntry | null {
    if (!this.current) return null
    const choice = this.currentChoices.find((c) => c.id === choiceId)
    if (!choice) return null
    const ev = this.current
    if (battleActions && !choice.battle?.interactive) return null
    const result = choice.battle?.interactive ? settleEncounter(this.pack, this.state, choice.battle, battleActions) : undefined
    this.current = null
    this.currentChoices = []
    return this.resolve(ev, choice, result)
  }

  /** 无选项事件（或选项条件都不满足）结算当前事件，由「继续」按钮调用 */
  advanceCurrent(): LogEntry | null {
    if (!this.current || this.current.battle && this.currentChoices.length) return null
    const ev = this.current
    this.current = null
    this.currentChoices = []
    return this.resolve(ev, undefined)
  }

  /** 推进一步：遇到需要选择的事件就返回；年份推进返回 year；结束返回 end */
  nextStep(): EngineStep {
    if (!this.initialized) {
      this.initialized = true
      this.fillQueue()
      return { type: 'year', age: this.state.age }
    }
    if (this.ended) return { type: 'end', result: this.result() }
    if (this.current) {
      return { type: 'event', event: this.current, choices: this.currentChoices }
    }

    let guard = 0
    while (guard++ < 500) {
      if (this.ended) return { type: 'end', result: this.result() }
      if (this.queue.length === 0) {
        this.advanceYear()
        return this.ended ? { type: 'end', result: this.result() } : { type: 'year', age: this.state.age }
      }
      const id = this.queue.shift()!
      const ev = this.pack.events.find((e) => e.id === id)
      // 再次校验（前一个事件可能改了状态）
      if (!ev || !this.canEnterQueued(ev)) continue
      if (this.yearEventCount >= this.maxEventsPerYear) {
        this.queue = []
        return { type: 'year', age: this.state.age }
      }
      const available = withEventBattle(ev, (ev.choices ?? []).filter((c) =>
        evalCondition(c.requires, this.state, this.rng),
      ))
      // 所有事件都先交给界面展示；无选项（或选项都不可用）时由 UI 调 advanceCurrent 结算。
      // 之前这里会静默 resolve，导致无选项事件的正文永远看不到。
      this.current = ev
      this.currentChoices = available
      return { type: 'event', event: ev, choices: available }
    }
    return { type: 'year', age: this.state.age }
  }

  result(): LifeResult {
    // 只有真正触发的结局才显示；不能把列表首项当作保底，提前泄露隐藏情节。
    const ending = this.pack.endings.find((e) => e.id === this.state.endingId)
    return {
      state: this.state,
      endingTitle: ending ? renderText(ending.title, this.state, this.pack) : '一生结束',
      endingText: ending ? renderText(ending.text, this.state, this.pack) : '',
      firedEvents: Object.keys(this.state.eventCounts),
      age: this.state.age,
    }
  }
}

export interface SimulateOptions {
  drawsPerYear?: number
  /** 自动选择策略：random=按随机选项；first=总选第一个 */
  policy?: 'random' | 'first'
}

/** headless 跑完一整段人生（用于批量统计 / 平衡性测试） */
export function simulateLife(pack: ContentPack, seed: number, opts: SimulateOptions = {}): LifeResult {
  const eng = new LifeEngine(pack, seed, { drawsPerYear: opts.drawsPerYear })
  const rng = createRng(seed ^ 0x9e3779b9)
  let guard = 0
  while (!eng.finished && guard++ < 10000) {
    const step = eng.nextStep()
    if (step.type === 'event') {
      if (step.choices.length === 0) {
        eng.advanceCurrent()
        continue
      }
      const policy = opts.policy ?? 'random'
      const pick =
        policy === 'first' || step.choices.length === 1
          ? step.choices[0]
          : step.choices[Math.floor(rng.next() * step.choices.length)]
      eng.choose(pick.id)
    } else if (step.type === 'end') {
      break
    }
  }
  return eng.result()
}
