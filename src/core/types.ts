/**
 * 内容包数据模型（作者写的内容 = 这些类型的 JSON）
 * 设计原则：条件用结构化 AST（不 eval），效果是指令数组，事件 ID 永久稳定。
 */

export type CmpOp = '>' | '>=' | '<' | '<=' | '==' | '!='

/** 条件：可嵌套 all/any/not，叶子是属性/年龄/flag/标签/事件/选项/成就/概率 */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { attr: string; op: CmpOp; value: number }
  | { age: CmpOp; value: number }
  | { flag: string; value?: boolean }
  | { tag: string }
  | { noTag: string }
  | { martialArt: string }
  | { noMartialArt: string }
  | { eventDone: string }
  | { eventNotDone: string }
  /** 经历过某个事件的某个选项，格式 "eventId:choiceId" */
  | { choiceDone: string }
  | { choiceNotDone: string }
  /** 已获得某个成就 */
  | { achievement: string }
  /** 出身是某个背景（开局选择的 originId） */
  | { origin: string }
  /** 拥有某个天赋 */
  | { talent: string }
  /** 拥有某个物品（数量 ≥ 1） */
  | { item: string }
  /** 与某人的关系值比较（npc 为关系名/ID） */
  | { relation: string; op: CmpOp; value: number }
  /** 人物共同经历（编号来自人物档案） */
  | { memory: string }
  | { noMemory: string }
  | { chance: number }

/** 效果：顺序执行 */
export type Effect =
  | { op: 'addAttr'; attr: string; value: number }
  | { op: 'setAttr'; attr: string; value: number }
  | { op: 'clampAttr'; attr: string; min?: number; max?: number }
  | { op: 'setFlag'; flag: string; value?: boolean }
  | { op: 'addTag'; tag: string }
  | { op: 'removeTag'; tag: string }
  | { op: 'learnMartialArt'; martialArtId: string }
  | { op: 'forgetMartialArt'; martialArtId: string }
  | { op: 'addItem'; item: string; count?: number }
  | { op: 'addRelation'; npc: string; value: number }
  | { op: 'remember'; memoryId: string }
  | { op: 'forgetMemory'; memoryId: string }
  | { op: 'triggerEvent'; eventId: string }
  | { op: 'log'; text: string }
  | { op: 'endGame'; endingId: string }
  | { op: 'branch'; when: Condition; then: Effect[]; else?: Effect[] }

/** 属性定义（作者可改） */
export interface AttrDef {
  id: string
  name: string
  min: number
  max: number
  init: number
  /** 不在 HUD 中常驻显示 */
  hidden?: boolean
  desc?: string
}

/** 标签定义（用于互斥/条件/显示名） */
export interface TagDef {
  id: string
  name: string
  desc?: string
}

export interface MartialMove {
  id: string
  name: string
  base: number
  attr: string
  scale: number
  cd: number
  vfx: 'slash' | 'impact' | 'palm' | 'ward' | 'step'
  status?: {kind: 'evade' | 'guard' | 'weaken'; value: number; duration: number; trigger: 'cast' | 'hit'}
}

export interface MartialArtDef {
  kind?: 'external' | 'internal' | 'movement'
  moves?: MartialMove[]
  id: string
  name: string
  desc?: string
}

export interface BattleDef {
  interactive?: boolean
  background?: string
  portrait?: string
  characterId?: string
  gender?: 'male' | 'female'
  name: string
  attrs: Record<string, number>
  martialArts: string[]
  win: Effect[]
  lose: Effect[]
}

/** 一个选项 */
export interface ChoiceDef {
  id: string
  text: string
  /** 不满足时隐藏（默认 true）；false 时置灰显示 */
  hiddenWhenUnmet?: boolean
  battle?: BattleDef
  requires?: Condition
  effects: Effect[]
}

/** 事件（storylet）：内容 + 前置条件 + 效果 */
export interface EventDef {
  /** Default battle after resolving a choice; a choice-specific encounter takes precedence. */
  battle?: BattleDef
  id: string
  /** random=随机池；chapter=强制章节/主线；chain=链式；flavor=纯文本小事件 */
  kind: 'random' | 'chapter' | 'chain' | 'flavor'
  title: string
  /** 正文，支持 {age} {attr:wugong} {name} 等模板 */
  text: string
  /** 分类/互斥标签，如 ["江湖","战斗"] */
  tags: string[]
  requires?: Condition
  /** 链式事件被引出时是否也检查 requires */
  checkChainRequires?: boolean
  /** 与这些标签冲突时不会被抽到（如「闭关」时不出门） */
  excludeTags?: string[]
  /** 基础权重，0 = 只能被 triggerEvent/children 拉出 */
  weight: number
  /** 越大越优先，>=100 视为强制事件 */
  priority?: number
  /** 冷却：同一事件 N 年内不再出现 */
  cooldownYears?: number
  /** 只发生一次 */
  once?: boolean
  minAge?: number
  maxAge?: number
  choices?: ChoiceDef[]
  /** 无 choices 时的直接效果 */
  effects?: Effect[]
  /** 链式后续（按序触发） */
  children?: string[]
  /** 该事件直接触发结局 */
  ending?: { endingId: string; when?: Condition }
  /** 作者备注，不展示给玩家 */
  note?: string
  /** 是否启用（默认启用）。停用后不会触发，但内容保留 */
  enabled?: boolean
  /** 作者编排信息，不改变事件触发顺序 */
  story?: { lineId: string; chapterId?: string; order?: number }
  /** 结算这件事后，玩家认识这些人物 */
  characters?: string[]
}

export interface StorylineDef {
  id: string
  title: string
  summary: string
  chapters: { id: string; title: string }[]
}

export interface CharacterMemoryDef {
  id: string
  title: string
  /** 玩家获得这段记忆后才能看到的叙述 */
  text: string
  /** 如「救命之恩」「同门之谊」，只在记忆生效时展示 */
  bond?: string
}

export interface CharacterDef {
  /** 自定义立绘随内容包保存。留空时由播放器决定默认外观。 */
  portrait?: string
  /** 本地有默认立绘时，仍可指定使用姓名印。 */
  preferMonogram?: boolean
  entrance?: boolean
  /** 旧包无此项时沿用落花出场；entrance=false 时只记录相识。 */
  entranceStyle?: 'petals' | 'fade' | 'still'
  entranceMs?: number
  id: string
  name: string
  subtitle: string
  /** 相识后展示的简介；秘密应写在记忆或作者备注 */
  bio: string
  note?: string
  memories: CharacterMemoryDef[]
}

/** 成就（满足条件时自动解锁；结局可以要求「获得某成就」） */
export interface AchievementDef {
  id: string
  name: string
  desc: string
  /** 未解锁时是否隐藏（播放器成就展示用） */
  hidden?: boolean
  requires: Condition
}

/** 结局 */
export interface EndingDef {
  id: string
  title: string
  text: string
  requires: Condition
  /** 越大越优先，第一个满足的生效 */
  priority: number
}

/** 开局背景（玩家从若干随机背景中选一个） */
export interface OriginDef {
  id: string
  name: string
  desc: string
  /** 出现权重 */
  weight: number
  effects: Effect[]
}

/** 天赋（开局随机抽取，可重抽） */
export interface TalentDef {
  id: string
  name: string
  desc: string
  /** 稀有度：0 普通 / 1 优秀 / 2 稀有 / 3 传说（决定展示颜色） */
  rarity: 0 | 1 | 2 | 3
  weight: number
  effects: Effect[]
  /** 互斥天赋 id（不会与这些天赋同时抽到） */
  exclude?: string[]
}

/** 开局设置 */
export interface StartConfig {
  /** 展示几个背景供玩家选择（0 = 不选背景） */
  originChoices: number
  /** 抽几个天赋 */
  talentCount: number
  /** 允许重抽次数 */
  rerolls: number
  /** 是否展示天赋的具体效果（关闭则只展示描述） */
  showTalentEffects: boolean
}

export interface AudioTrack {
  name: string
  data: string
  credit?: string
  group?: string
}

/** 所有媒体均由作者明确选入作品，无外部 URL 或文件系统依赖。 */
export interface Presentation {
  intro?: string
  cover?: string
  theme?: 'jade' | 'dusk' | 'vermilion'
  tracks?: AudioTrack[]
}

export interface SimulationRules {
  /** 缺省沿用旧包的 shouyuan；空字符串明确关闭。 */
  decayAttr?: string
  /** 固定角色依次为体质、内力、攻击；可映射到本作品的任意三个属性。 */
  combat?: [string, string, string]
}

/** 内容包 */
export type EditorCanvasLayout = Record<string, Record<string, { x: number; y: number }>>

export interface ContentPack {
  /** Author backup only; keep out of player exports and sync. */
  editorCanvasV1?: EditorCanvasLayout
  presentation?: Presentation
  rules?: SimulationRules
  schemaVersion: 1
  packId: string
  title: string
  startAge: number
  maxAge: number
  attrs: AttrDef[]
  tags?: TagDef[]
  martialArts?: MartialArtDef[]
  events: EventDef[]
  endings: EndingDef[]
  /** 成就定义（可选） */
  achievements?: AchievementDef[]
  /** 开局背景池（可选） */
  origins?: OriginDef[]
  /** 天赋池（可选） */
  talents?: TalentDef[]
  /** 开局设置（可选） */
  startConfig?: StartConfig
  storylines?: StorylineDef[]
  characters?: CharacterDef[]
}

/** 一条人生编年史 */
export interface LogEntry {
  firstMet?: string[]
  age: number
  eventId: string
  eventTitle: string
  choiceId?: string
  choiceText?: string
  text: string
  changes: AttrChange[]
  /** 作者用 { op: 'log' } 写的补充叙述（同一事件合并，不再单开空行） */
  logs?: string[]
  /** 本次结算解锁的成就 id */
  unlocked?: string[]
  /** 本次获得的状态标签 id（无变化时不写这个字段，兼容旧存档/旧测试） */
  tagGained?: string[]
  /** 本次失去的状态标签 id（无变化时不写这个字段） */
  tagLost?: string[]
  /** 本次物品数量变化（无变化时不写这个字段） */
  itemChanges?: ItemChange[]
  /** 本次与各人的关系变化（无变化时不写这个字段） */
  relationChanges?: RelationChange[]
  memoriesGained?: string[]
  memoriesLost?: string[]
  martialArtsLearned?: string[]
  martialArtsForgotten?: string[]
}

export interface AttrChange {
  attr: string
  name: string
  delta: number
  after: number
}

/** 物品数量变化：item 就是作者在效果里写的物品名，也是玩家看到的名称 */
export interface ItemChange {
  item: string
  delta: number
  after: number
}

/** 关系变化：npc 是作者在效果里写的关系名，delta 为正表示更亲近 */
export interface RelationChange {
  npc: string
  delta: number
  after: number
}

/** 运行时状态（存档只存这些纯数据） */
export interface GameState {
  seed: number
  rngState: number
  age: number
  attrs: Record<string, number>
  flags: Record<string, boolean>
  tags: string[]
  items: Record<string, number>
  relations: Record<string, number>
  /** 事件触发次数（once/统计用） */
  eventCounts: Record<string, number>
  /** 事件上次触发年龄（冷却用） */
  lastFiredAge: Record<string, number>
  log: LogEntry[]
  endingId?: string
  dead?: boolean
  /** 本局选中的背景 */
  originId?: string
  /** 本局抽到的天赋 */
  talentIds?: string[]
  /** 选择记录：key 为 "eventId:choiceId"，值为次数 */
  choiceCounts: Record<string, number>
  /** 已解锁成就 id */
  achievements: string[]
  /** 可选以兼容旧的运行时数据；首次记住的年龄 */
  memories?: Record<string, { age: number }>
  metCharacters?: string[]
  /** 当前掌握的武学编号。旧内容包和试演快照可省略。 */
  martialArts?: string[]
}

/** 跑完一生后的结果 */
export interface LifeResult {
  state: GameState
  endingTitle: string
  endingText: string
  /** 触发的全部事件 id（按顺序） */
  firedEvents: string[]
  /** 死亡年龄 */
  age: number
}
