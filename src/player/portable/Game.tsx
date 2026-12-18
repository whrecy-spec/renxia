import { useEncounters } from './Encounter'
import { BattleChoices } from '../BattleChoices'
import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ContentPack,
  Effect,
  EngineStep,
  GameState,
  LogEntry,
  OriginDef,
  TalentDef,
} from '../../core'
import { LifeEngine, createRng, drawOrigins, drawTalents, hasOpening, openingConfig, renderText, characterName, martialArtName, memoryDefinition } from '../../core'
import { CharacterJournal } from '../CharacterJournal'
import { MartialArtsStatus } from '../MartialArtsStatus'
import { BgmControl } from './BgmControl'
import coverArt from '../../assets/mountains.svg'
import { decayKey } from '../../core'
import { brand } from '../../instance/settings'
import type { ReactNode } from 'react'
import { progressKey, contentHash, contentKey, readProgress, replayProgress, nextInteractive, type Op, type Progress } from './progress'
import '../../style.css'
import '../player-extra.css'
import './reading.css'
import '../characters.css'

export interface ReaderHost {
  title?: string
  brand?: string
  seal?: string
  cover?: string
  coverActions?: ReactNode
  coverFooter?: ReactNode
  intro?: ReactNode
  error?: string
  hosted?: boolean
  music?: ReactNode
  portrait?: (person: import('../../core').CharacterDef) => string | undefined
  storage?: { progress: string; reading: string; endings: string; previousEndings?: string }
}

function describeEffects(effects: Effect[], pack: ContentPack): string {
  return effects
    .map((e) => {
      if (e.op === 'addAttr') {
        const name = pack.attrs.find((a) => a.id === e.attr)?.name ?? e.attr
        return `${name}${e.value >= 0 ? '+' : ''}${e.value}`
      }
      if (e.op === 'setAttr') {
        const name = pack.attrs.find((a) => a.id === e.attr)?.name ?? e.attr
        return `${name}=${e.value}`
      }
      if (e.op === 'addTag') return `获得「${pack.tags?.find((t) => t.id === e.tag)?.name ?? e.tag}」`
      if (e.op === 'removeTag') return `失去「${pack.tags?.find((t) => t.id === e.tag)?.name ?? e.tag}」`
      if (e.op === 'learnMartialArt') return `学会「${martialArtName(pack, e.martialArtId)}」`
      if (e.op === 'forgetMartialArt') return `失去「${martialArtName(pack, e.martialArtId)}」`
      if (e.op === 'setFlag') return `开启「${e.flag}」`
      if (e.op === 'addItem') return `获得「${e.item}」`
      if (e.op === 'addRelation') return `与「${characterName(pack, e.npc)}」关系 ${e.value >= 0 ? '+' : ''}${e.value}`
      if (e.op === 'remember') return `记得「${memoryDefinition(pack, e.memoryId)?.memory.title ?? e.memoryId}」`
      return ''
    })
    .filter(Boolean)
    .join(' · ')
}

/** 状态标签的显示名（作者删了标签定义时退回编号原文） */
function tagName(pack: ContentPack, id: string): string {
  return pack.tags?.find((t) => t.id === id)?.name ?? id
}

/**
 * 物品 / 关系小栏：身上有东西、心里有牵挂时才出现。
 * 人生途中放在状态栏下面（wrap），结局页塞进「身后之名」里。
 */
function ItemRelationHud({ state, pack, wrap = false }: { state: GameState; pack: ContentPack; wrap?: boolean }) {
  const items = Object.entries(state.items).filter(([, n]) => n > 0)
  const relations = Object.entries(state.relations).filter(([, v]) => v !== 0)
  if (items.length === 0 && relations.length === 0) return null
  const lines = (
    <>
      {items.length > 0 && (
        <span className="hud-line hud-items" title="你身上带着的物品">
          <span className="hud-label">物品</span>
          <span className="hud-value">{items.map(([name, n]) => `${name} ×${n}`).join(' · ')}</span>
        </span>
      )}
      {relations.length > 0 && (
        <span
          className="hud-line hud-relations"
          title="与他人的情分：正数越大越亲近，负数表示疏远或嫌隙"
        >
          <span className="hud-label">关系</span>
          <span className="hud-value">
            {relations.map(([npc, v]) => `${characterName(pack, npc)} ${v > 0 ? '+' : ''}${v}`).join(' · ')}
          </span>
          <span className="hud-hint">越高越亲近</span>
        </span>
      )}
    </>
  )
  return wrap ? <div className="hud-extra">{lines}</div> : lines
}

type ResolveExtra = { key: string; text: string; tone: 'gain' | 'loss' }

/** 把一次结算里的物品 / 关系 / 状态变化翻译成玩家能看懂的中文短句 */
function resolveExtras(pack: ContentPack, info: LogEntry): ResolveExtra[] {
  const out: ResolveExtra[] = []
  info.itemChanges?.forEach((c, i) => {
    if (c.delta === 0) return
    const count = Math.abs(c.delta) > 1 ? `×${Math.abs(c.delta)}` : ''
    out.push(
      c.delta > 0
        ? { key: `item-gain-${i}`, text: `获得物品「${c.item}」${count}`, tone: 'gain' }
        : { key: `item-loss-${i}`, text: `失去物品「${c.item}」${count}`, tone: 'loss' },
    )
  })
  info.relationChanges?.forEach((c, i) => {
    if (c.delta === 0) return
    out.push({
      key: `relation-${i}`,
      text: `与「${characterName(pack, c.npc)}」的关系 ${c.delta > 0 ? '+' : ''}${c.delta}`,
      tone: c.delta > 0 ? 'gain' : 'loss',
    })
  })
  info.tagGained?.forEach((t, i) => {
    out.push({ key: `tag-gain-${i}`, text: `获得状态「${tagName(pack, t)}」`, tone: 'gain' })
  })
  info.tagLost?.forEach((t, i) => {
    out.push({ key: `tag-loss-${i}`, text: `失去状态「${tagName(pack, t)}」`, tone: 'loss' })
  })
  info.memoriesGained?.forEach((id, i) => out.push({ key: `memory-gain-${i}`, text: `记住「${memoryDefinition(pack, id)?.memory.title ?? id}」`, tone: 'gain' }))
  info.memoriesLost?.forEach((id, i) => out.push({ key: `memory-loss-${i}`, text: `放下「${memoryDefinition(pack, id)?.memory.title ?? id}」`, tone: 'loss' }))
  info.martialArtsLearned?.forEach((id, i) => out.push({ key: `art-learned-${i}`, text: `学会武学「${martialArtName(pack, id)}」`, tone: 'gain' }))
  info.martialArtsForgotten?.forEach((id, i) => out.push({ key: `art-forgotten-${i}`, text: `失去武学「${martialArtName(pack, id)}」`, tone: 'loss' }))
  return out
}

/** 编年史单条里追加的物品/关系/状态细目（没有变化就不渲染） */
function LogExtras({ pack, entry }: { pack: ContentPack; entry: LogEntry }) {
  const extras = resolveExtras(pack, entry)
  if (extras.length === 0) return null
  return (
    <span className="log-extras">
      {extras.map((x) => (
        <span key={x.key} className={`log-extra is-${x.tone}`}>
          {x.text}
        </span>
      ))}
    </span>
  )
}

function JourneyLog({ pack, entries }: { pack: ContentPack; entries: LogEntry[] }) {
  return (
    <ol className="log-timeline">
      {entries.map((entry, i) => (
        <li className="logline" key={i}>
          <span className="age">{entry.age} 岁</span>
          <div className="log-entry">
            <strong>{entry.eventTitle}</strong>
            {entry.choiceText && <div className="log-choice">{entry.choiceText}</div>}
            <div className="log-text">{entry.text}</div>
            {entry.changes.length > 0 && (
              <span className="log-changes">
                {entry.changes.map((c) => `${c.name}${c.delta > 0 ? '+' : ''}${c.delta}`).join(' · ')}
              </span>
            )}
            <LogExtras pack={pack} entry={entry} />
            {entry.logs?.map((line, j) => <div key={j} className="log-note">{line}</div>)}
          </div>
        </li>
      ))}
    </ol>
  )
}

type ReaderStorage = NonNullable<ReaderHost['storage']>

function saveProgress(key: string, p: Progress): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}

function clearProgress(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

function loadEndingsSeen(pack: ContentPack, keys: ReaderStorage): string[] {
  try {
    const raw = localStorage.getItem(keys.endings) ?? (keys.previousEndings ? localStorage.getItem(keys.previousEndings) : null)
    const list = raw ? (JSON.parse(raw) as string[]) : []
    return Array.isArray(list) ? [...new Set(list.filter((id) => pack.endings.some((e) => e.id === id)))] : []
  } catch {
    return []
  }
}

function markEnding(id: string, pack: ContentPack, keys: ReaderStorage): string[] {
  const seen = loadEndingsSeen(pack, keys)
  if (!pack.endings.some((ending) => ending.id === id)) return seen
  if (seen.includes(id)) return seen
  const next = [...seen, id]
  try {
    localStorage.setItem(keys.endings, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000)
}

export function Game({ pack, fromShare = false, navigation, host = {} }: {
  pack: ContentPack; fromShare?: boolean; navigation?: ReactNode; host?: ReaderHost
}) {
  const keys: ReaderStorage = host.storage ?? {
    progress: progressKey(pack), reading: 'shanhai-player-reading-size', endings: 'shanhai-endings-seen-v1:' + pack.packId,
  }
  const appearance = pack.presentation
  const [badCover, setBadCover] = useState(false)
  const decay = decayKey(pack)
  const decayLabel = pack.attrs.find(a => a.id === decay)?.name
  const { introduce, stage } = useEncounters(pack, host.portrait)
  const engineRef = useRef<LifeEngine | null>(null)
  const [seed, setSeed] = useState(1)
  const [step, setStep] = useState<EngineStep | null>(null)
  const [lastResolve, setLastResolve] = useState<LogEntry | null>(null)
  const [ops, setOps] = useState<Op[]>([])
  const [showLog, setShowLog] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const fingerprint = useMemo(() => contentHash(pack), [pack])
  const [saved] = useState(() => readProgress(pack, keys.progress))
  const [endingsSeen, setEndingsSeen] = useState<string[]>(() => loadEndingsSeen(pack, keys))
  const [savedGame, setSavedGame] = useState<Progress | null>(saved.progress)
  const [progressNotice, setProgressNotice] = useState(saved.notice ?? '')
  const [progressSaved, setProgressSaved] = useState(true)
  const [largeText, setLargeText] = useState(() => {
    try { return localStorage.getItem(keys.reading) === 'large' }
    catch { return false }
  })
  const [copyFailed, setCopyFailed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [, force] = useState(0)
  const pageHeading = useRef<HTMLHeadingElement>(null)
  const historyRef = useRef<HTMLElement>(null)

  // 开局：选出身 + 抽天赋
  const [phase, setPhase] = useState<'start' | 'setup'>('start')
  const [originOptions, setOriginOptions] = useState<OriginDef[]>([])
  const [talentOptions, setTalentOptions] = useState<TalentDef[]>([])
  const [setupOrigin, setSetupOrigin] = useState<string | undefined>(undefined)
  const [rerollsLeft, setRerollsLeft] = useState(0)
  const setupRngRef = useRef<ReturnType<typeof createRng> | null>(null)
  const cfg = openingConfig(pack)

  // 切换场景时把阅读位置与键盘焦点带到新一页。
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    if (step || phase === 'setup') pageHeading.current?.focus({ preventScroll: true })
  }, [step, phase])

  useEffect(() => {
    if (showLog) historyRef.current?.focus()
  }, [showLog])

  const toggleReadingSize = () => {
    const next = !largeText
    setLargeText(next)
    try { localStorage.setItem(keys.reading, next ? 'large' : 'standard') }
    catch { /* 当前页面仍可使用所选字号。 */ }
  }

  // 自动存档（seed + 操作序列，可确定性重放）
  useEffect(() => {
    const eng = engineRef.current
    if (!eng) return
    const p: Progress = {
      seed,
      ops,
      contentKey: contentKey(pack),
      contentHash: fingerprint,
      originId: eng.state.originId,
      talentIds: eng.state.talentIds,
    }
    setProgressSaved(saveProgress(keys.progress, p))
    setSavedGame(p)
  }, [ops, seed, pack, fingerprint])

  const advance = () => {
    const eng = engineRef.current
    if (!eng) return
    setStep(nextInteractive(eng))
  }

  /** 清空状态并直接推进到第一件需要玩家处理的事 */
  const moveToInteractive = () => {
    const eng = engineRef.current
    if (!eng) return
    setStep(nextInteractive(eng))
  }

  const start = (s: number) => {
    setProgressNotice('')
    clearProgress(keys.progress)
    engineRef.current = new LifeEngine(pack, s)
    setSeed(s)
    setOps([])
    setLastResolve(null)
    setShowLog(false)
    setCopied(false)
    setPhase('start')
    setSavedGame({ seed: s, ops: [], contentKey: contentKey(pack) })
    setStep(null)
    force((v) => v + 1)
    introduce(engineRef.current.state.metCharacters)
    moveToInteractive()
  }

  /** 进入开局界面：按权重抽出可选的出身与天赋 */
  const beginSetup = (s: number) => {
    setProgressNotice('')
    // 在确认新开局前保留旧存档；不能用新 seed 把上一局的操作写回去。
    engineRef.current = null
    setStep(null)
    setOps([])
    setLastResolve(null)
    setShowLog(false)
    setSeed(s)
    const rng = createRng(s ^ 0x51ed)
    setupRngRef.current = rng
    setOriginOptions(drawOrigins(pack, rng, cfg.originChoices))
    setTalentOptions(drawTalents(pack, rng, cfg.talentCount))
    setSetupOrigin(undefined)
    setRerollsLeft(cfg.rerolls)
    setPhase('setup')
  }

  const reroll = () => {
    if (rerollsLeft <= 0 || !setupRngRef.current) return
    setTalentOptions(drawTalents(pack, setupRngRef.current, cfg.talentCount))
    setRerollsLeft((n) => n - 1)
  }

  const confirmSetup = () => {
    if ((pack.origins?.length ?? 0) > 0 && cfg.originChoices > 0 && !setupOrigin) return
    startWithSetup(seed, {
      originId: setupOrigin,
      talentIds: talentOptions.map((t) => t.id),
    })
  }

  const startWithSetup = (s: number, setup: { originId?: string; talentIds?: string[] }) => {
    setProgressNotice('')
    clearProgress(keys.progress)
    engineRef.current = new LifeEngine(pack, s, {}, setup)
    setSeed(s)
    setOps([])
    setLastResolve(null)
    setShowLog(false)
    setCopied(false)
    setPhase('start')
    setSavedGame({ seed: s, ops: [], contentKey: contentKey(pack), originId: setup.originId, talentIds: setup.talentIds })
    setStep(null)
    force((v) => v + 1)
    introduce(engineRef.current.state.metCharacters)
    moveToInteractive()
  }

  /** 开始按钮：有开局配置先进开局，否则直接开始 */
  const startNewLife = () => {
    const s = randomSeed()
    if (hasOpening(pack)) beginSetup(s)
    else start(s)
  }

  const handleChoose = (id: string, moves?: string[]) => {
    const eng = engineRef.current
    if (!eng) return
    const entry = eng.choose(id, moves)
    if (!entry) return
    setOps((prev) => [...prev, { t: 'choose', id, ...(moves ? { moves } : {}) }])
    introduce(entry.firstMet)
    setLastResolve(entry)
    // 结算结果并入下一屏顶部（不再单独停一屏），每件事只点 1 次
    advance()
  }

  const handleContinueEvent = () => {
    const eng = engineRef.current
    if (!eng) return
    const entry = eng.advanceCurrent()
    if (!entry) return
    setOps((prev) => [...prev, { t: 'continue' }])
    introduce(entry.firstMet)
    setLastResolve(entry)
    advance()
  }

  const resume = () => {
    const data = savedGame
    if (!data) return
    try {
    const restored = replayProgress(pack, data)
    engineRef.current = restored.engine
    setSeed(data.seed)
    setOps(data.ops)
    setLastResolve(restored.lastEntry ?? null)
    setShowLog(false)
    setPhase('start')
    setProgressNotice('')
    setStep(restored.step)
    force((v) => v + 1)
    } catch {
      setProgressNotice('这份进度与当前故事不一致，无法续接。原存档仍保留，请开始新的一生。')
    }
  }

  const eng = engineRef.current
  const state = eng?.state
  const isEnd = step?.type === 'end'
  useEffect(() => {
    if (step?.type === 'end') {
      const id = step.result.state.endingId ?? 'unknown'
      setEndingsSeen(markEnding(id, pack, keys))
    }
  }, [step, pack])

  const changedAttrs = new Set((lastResolve?.changes ?? []).map((c) => c.attr))
  const resolveNotes = lastResolve ? resolveExtras(pack, lastResolve) : []
  const screen = phase === 'setup' ? 'setup' : !step ? 'start' : isEnd ? 'end' : 'play'
  const workTitle = host.title || pack.title || '未命名作品'
  const visibleAttrs = pack.attrs.filter((a) => !a.hidden)
  const hasProfile = state && (
    visibleAttrs.length > 0 || state.tags.length > 0 || state.originId || !!state.talentIds?.length ||
    Object.values(state.items).some((count) => count > 0) ||
    Object.values(state.relations).some((value) => value !== 0)
  )

  // 真正的「无事之年」：上一件事之后、当前事件之前的空档（不含当前年）
  const lastEventAge = state && state.log.length > 0 ? state.log[state.log.length - 1].age : pack.startAge - 1
  const quietFrom = lastEventAge + 1
  const quietTo = state ? state.age - 1 : 0
  const showQuiet = state !== undefined && step?.type === 'event' && quietTo >= quietFrom

  const copySeed = async () => {
    try {
      await navigator.clipboard.writeText(String(seed))
      setCopied(true)
      setCopyFailed(false)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  return (
    <div data-theme={appearance?.theme ?? 'jade'} className={`player-stage screen-${screen}${largeText ? ' large-text' : ''}${host.hosted ? ' cloud-player' : ''}`}>
      {stage}
      <header className="player-header">
        <div className="player-brand">
          <span className="player-seal" aria-hidden="true">{host.seal || '卷'}</span>
          <span>{screen === 'start' ? host.brand || brand.title : workTitle}</span>
        </div>
        {navigation && <nav className="player-nav" aria-label="播放器导航">{navigation}</nav>}
      </header>
      {appearance?.tracks?.length ? <BgmControl packId={pack.packId} tracks={appearance.tracks} /> : host.music}
      <main className="player-content">
        {host.error && <p className="share-error" role="status">{host.error}</p>}

        {screen === 'setup' && (
          <section className="setup-page player-paper" aria-labelledby="setup-heading">
            <header className="setup-heading">
              <h1 id="setup-heading" ref={pageHeading} tabIndex={-1}>初入江湖</h1>
              <button className="player-link-button" onClick={() => setPhase('start')}>返回封面</button>
            </header>

            {(pack.origins?.length ?? 0) > 0 && cfg.originChoices > 0 && (
              <>
                <h2 className="setup-title">选择出身</h2>
                <div className="setup-grid">
                  {originOptions.map((o) => (
                    <button
                      key={o.id}
                      className={`origin-card${setupOrigin === o.id ? ' active' : ''}`}
                      aria-pressed={setupOrigin === o.id}
                      onClick={() => setSetupOrigin(o.id)}
                    >
                      <div className="origin-name">{o.name}</div>
                      <div className="origin-desc">{o.desc}</div>
                      {cfg.showTalentEffects && o.effects.length > 0 && (
                        <div className="origin-effects">{describeEffects(o.effects, pack)}</div>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}

            {(pack.talents?.length ?? 0) > 0 && cfg.talentCount > 0 && (
              <>
                <div className="setup-section-head">
                  <h2 className="setup-title">抽取天赋</h2>
                  {cfg.rerolls > 0 && (
                    <button onClick={reroll} disabled={rerollsLeft <= 0}>
                      重抽（剩 {rerollsLeft} 次）
                    </button>
                  )}
                </div>
                <p className="talent-hint">星数表示天赋的稀有度。</p>
                <div className="setup-grid">
                  {talentOptions.map((t) => (
                    <div key={t.id} className={`talent-card rarity-${t.rarity}`}>
                      <div className="talent-name">
                        {t.name}
                        <span className="rarity-stars">{'★'.repeat(t.rarity + 1)}</span>
                      </div>
                      <div className="talent-desc">{t.desc}</div>
                      {cfg.showTalentEffects && t.effects.length > 0 && (
                        <div className="talent-effects">{describeEffects(t.effects, pack)}</div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {(!hasOpening(pack) || ((pack.origins?.length ?? 0) === 0 || cfg.originChoices === 0) && (pack.talents?.length ?? 0) === 0) && (
              <div className="start-hint">这个内容包还没有配置出身或天赋，直接开始即可。</div>
            )}

            <div className="setup-actions">
              <button
                className="primary"
                onClick={confirmSetup}
                disabled={(pack.origins?.length ?? 0) > 0 && cfg.originChoices > 0 && !setupOrigin}
              >
                入江湖 →
              </button>
            </div>
          </section>
        )}

        {screen === 'start' && (
          <section className="start-page" aria-labelledby="cover-heading">
            <img className="cover-art" src={!badCover && appearance?.cover || host.cover || coverArt} width={1536} height={1024} alt="" fetchPriority="high" onError={() => setBadCover(true)} />
            <div className="cover-copy">
              <h1 className="work-name" id="cover-heading">{workTitle}</h1>
              {host.coverActions}
              {appearance?.intro?.trim() ? <p className="start-poem">{appearance.intro}</p> : host.intro}
              {progressNotice && <p className="progress-notice" role="status">{progressNotice}</p>}
              <div className="start-foot">
                {savedGame && (
                  <button className="primary" onClick={resume} title="接着上次的游历">
                    继续前缘 <span className="arrow-icon" aria-hidden="true" />
                  </button>
                )}
                <button className={savedGame ? 'cover-secondary' : 'primary'} onClick={startNewLife}>
                  开始新生 {!savedGame && <span className="arrow-icon" aria-hidden="true" />}
                </button>
              </div>
              {host.coverFooter}
              {fromShare && <p className="player-source-note">这是作者分享给你的单文件玩家版。进度保存在本浏览器。</p>}
            </div>
          </section>
        )}

        {screen === 'play' && state && step && (
          <>
            <div className="reading-toolbar">
              <div className="reading-age">
                <span className="age-number">{state.age}<small>岁</small></span>
                <div>
                  <span className="journey-count">已历 {state.log.length} 件往事</span>
                  <div className={`progress-status${progressSaved ? '' : ' save-failed'}`} role="status">
                    {progressSaved ? '进度已记下' : '进度未能保存，请保持页面打开。'}
                  </div>
                </div>
              </div>
              <div className="reading-tools">
                <button aria-pressed={largeText} onClick={toggleReadingSize}>{largeText ? '标准字号' : '大字阅读'}</button>
                <button aria-expanded={showLog} aria-controls="journey-history" onClick={() => setShowLog((v) => !v)}>{showLog ? '收起往事' : '回看往事'}</button>
              </div>
            </div>

            <MartialArtsStatus pack={pack} state={state} />
            <section className="journey-history player-paper" id="journey-history" hidden={!showLog} ref={historyRef} tabIndex={-1} aria-label="往事">
              {showLog && (state.log.length > 0
                ? <div className="log-mini"><JourneyLog pack={pack} entries={state.log.slice().reverse()} /></div>
                : <p className="empty-history">这一卷，方才起笔。</p>)}
            </section>

            <div className="reading-layout">
              {hasProfile && (
                <aside className={`profile-card player-paper${profileOpen ? ' profile-open' : ''}`} aria-label="人物状态">
                  <h2>人物状态</h2>
                  <button className="profile-toggle" aria-expanded={profileOpen} aria-controls="profile-details" onClick={() => setProfileOpen((v) => !v)}>人物状态</button>
                  <div className="profile-details" id="profile-details">
                    <dl className="attrs attribute-grid">
                      {visibleAttrs.map((a) => (
                        <div key={a.id} title={`${a.desc ?? a.name} · 范围 ${a.min}–${a.max}`} className={changedAttrs.has(a.id) ? 'attr-changed' : ''}>
                          <dt>{a.name}</dt><dd><b>{state.attrs[a.id]}</b></dd>
                        </div>
                      ))}
                    </dl>
                    {state.tags.length > 0 && <p className="profile-tags">{state.tags.map((t) => tagName(pack, t)).join(' · ')}</p>}
                    <ItemRelationHud state={state} pack={pack} wrap />
                    {(state.originId || (state.talentIds?.length ?? 0) > 0) && (
                      <div className="opening-line">
                        {state.originId && <span>出身 · {pack.origins?.find((o) => o.id === state.originId)?.name ?? state.originId}</span>}
                        {(state.talentIds?.length ?? 0) > 0 && (
                          <span>天赋 · {(state.talentIds ?? []).map((id) => pack.talents?.find((t) => t.id === id)?.name ?? id).join('、')}</span>
                        )}
                      </div>
                    )}
                  </div>
                </aside>
              )}

              <article className="reading-sheet player-paper">
              {decayLabel && state.attrs[decay] <= 10 && (
                <p className="vitality-note" role="status">{decayLabel}只剩 {state.attrs[decay]}，请留意变化。</p>
                )}

                {lastResolve && (
                  <div className="last-resolve" aria-live="polite">
                    <span className="last-resolve-label" title="你上一步选择的结果">
                      上一念
                    </span>
                    <span>
                      {lastResolve.choiceText ? `你选择了「${lastResolve.choiceText}」` : `「${lastResolve.eventTitle}」此事已了`}
                      {lastResolve.changes.length > 0 && (
                        <span className="last-resolve-changes">
                          {' '}
                          {lastResolve.changes.map((c) => `${c.name}${c.delta > 0 ? '+' : ''}${c.delta}`).join(' · ')}
                        </span>
                      )}
                    </span>
                    {resolveNotes.length > 0 && (
                      <div className="last-resolve-extras">
                        {resolveNotes.map((n) => (
                          <span key={n.key} className={`last-resolve-extra is-${n.tone}`}>
                            {n.text}
                          </span>
                        ))}
                      </div>
                    )}
                    {lastResolve.logs?.map((t, i) => (
                      <div key={i} className="last-resolve-log">
                        {t}
                      </div>
                    ))}
                    {lastResolve.unlocked?.map((id) => {
                      const a = pack.achievements?.find((x) => x.id === id)
                      return (
                        <div key={id} className="last-resolve-ach">
                          解锁成就「{a?.name ?? id}」
                        </div>
                      )
                    })}
                  </div>
                )}

                {showQuiet && (
                  <p className="skip-line">
                    {quietFrom === quietTo ? `${quietTo} 岁` : `${quietFrom}–${quietTo} 岁`}，江湖无事。
                  </p>
                )}

                {step.type === 'event' && (
                  <div className={`story-entry event-${step.event.kind}`} key={`${step.event.id}-${state.age}-${state.log.length}`}>
                    <div className="event-context">
                      <span>{step.event.kind === 'chapter' ? '主线' : step.event.kind === 'chain' ? '后续' : '江湖事'}</span>
                      {(state.eventCounts[step.event.id] ?? 0) > 0 && <span className="old-story">旧事再逢</span>}
                    </div>
                    <h1 className="event-tag" ref={pageHeading} tabIndex={-1}>{step.event.title}</h1>
                    <div className="story">
                      {renderText(step.event.text, state, pack).split(/\r?\n[\t ]*\r?\n+/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}
                    </div>
                    <div className="story-actions">
                      {step.choices.length > 0 ? (
                        <BattleChoices key={step.event.id + '-' + state.log.length} pack={pack} state={state} onChoose={handleChoose}>{pick => step.choices.map((c) => (
                          <button key={c.id} className="choice" onClick={() => pick(c)}>{c.text}{c.battle && ' · 交手'}</button>
                        ))}</BattleChoices>
                      ) : (
                        <button className="primary" onClick={handleContinueEvent}>继续 →</button>
                      )}
                    </div>
                  </div>
                )}
                {step.type === 'year' && (
                  <div className="story-entry">
                    <h1 className="event-tag" ref={pageHeading} tabIndex={-1}>风平浪静</h1>
                    <p className="story">第 {step.age} 岁，江湖无事。</p>
                    <div className="story-actions"><button className="primary" onClick={advance}>继续 →</button></div>
                  </div>
                )}
              </article>
            </div>

            <CharacterJournal pack={pack} state={state} resolvePortrait={host.portrait} />
          </>
        )}

        {screen === 'end' && step?.type === 'end' && state && (
          <section className="end player-paper" aria-labelledby="ending-heading">
            <header className="epilogue">
              <span className="epilogue-mark" aria-hidden="true">终</span>
              <h1 className="end-title" id="ending-heading" ref={pageHeading} tabIndex={-1}>{step.result.endingTitle}</h1>
              <p className="end-sub">享年 {step.result.age} 岁 · {state.log.length} 件往事</p>
              <p className="end-text">{renderText(step.result.endingText, state, pack)}</p>
            </header>

            <div className="end-actions">
              <button className="primary" onClick={startNewLife} title="换一个全新的随机开局">再来一生</button>
              <button aria-expanded={showLog} aria-controls="life-history" onClick={() => setShowLog((v) => !v)} title="展开这一生的完整编年史">
                {showLog ? '收起编年史' : '观其一生'}
              </button>
            </div>
            <section className="journey-history" id="life-history" hidden={!showLog} aria-label="编年史" ref={historyRef} tabIndex={-1}>
              {showLog && <div className="log-mini"><JourneyLog pack={pack} entries={state.log} /></div>}
            </section>

            {hasProfile && (
              <section className="end-stats">
                <h2 className="end-stats-title">身后之名</h2>
                {visibleAttrs.map((a) => <span key={a.id}>{a.name} <b>{state.attrs[a.id]}</b></span>)}
                {state.tags.length > 0 && (
                  <span className="tag-line">状态 {state.tags.map((t) => tagName(pack, t)).join(' · ')}</span>
                )}
                <ItemRelationHud state={state} pack={pack} />
              </section>
            )}

            <MartialArtsStatus pack={pack} state={state} />
            <CharacterJournal pack={pack} state={state} resolvePortrait={host.portrait} />
            {state.log.filter((l) => l.choiceText).length > 0 && (
              <section className="end-choices">
                <h2 className="end-stats-title">关键抉择</h2>
                {state.log
                  .filter((l) => l.choiceText)
                  .slice(0, 6)
                  .map((l, i) => (
                    <div key={i} className="end-choice-line">
                      <span className="age">{l.age} 岁</span>
                      {l.eventTitle}：{l.choiceText}
                    </div>
                  ))}
              </section>
            )}

            {(state.achievements?.length ?? 0) > 0 && (
              <section className="end-achievements">
                <h2 className="end-stats-title">生平成就</h2>
                {state.achievements.map((id) => {
                  const a = pack.achievements?.find((x) => x.id === id)
                  return (
                    <div key={id} className="end-ach-line">
                      「{a?.name ?? id}」{a?.desc}
                    </div>
                  )
                })}
              </section>
            )}

            <section className="end-collection">
              <h2 className="end-stats-title">结局图鉴 <small>{endingsSeen.length} / {pack.endings.length}</small></h2>
              <ul>
                {pack.endings.map((e) => (
                  <li key={e.id} className={endingsSeen.includes(e.id) ? 'seen' : 'unseen'}>
                    {endingsSeen.includes(e.id) ? e.title : '未见结局'}
                  </li>
                ))}
              </ul>
            </section>

            <div className="end-seed">
              本局编号 {seed}
              <button onClick={copySeed} title="凭编号可以重看这一生">
                {copied ? '已复制' : '复制编号'}
              </button>
              <button onClick={() => startWithSetup(seed, { originId: state.originId, talentIds: state.talentIds })} title="同样的出身与天赋，再走一遍">
                同一条命重来
              </button>
            </div>
            {copyFailed && <p className="small muted" role="status">未能自动复制，请手动选中上方本局编号复制。</p>}

          </section>
        )}
      </main>
    </div>
  )
}
