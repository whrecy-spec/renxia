import type { ContentPack, EngineStep, LogEntry } from '../../core'
import { LifeEngine } from '../../core'

export type Op = { t: 'choose'; id: string; moves?: string[] } | { t: 'continue' }
export interface Progress {
  seed: number
  ops: Op[]
  contentKey: string
  contentHash?: string
  originId?: string
  talentIds?: string[]
}

// 按作品隔离存档；在播放器打开别人的 JSON 不会覆盖自己的游玩进度。
export const progressKey = (pack: ContentPack) => 'shanhai-player-progress-v1:' + pack.packId
export function contentKey(pack: ContentPack): string {
  return `${pack.packId}:${pack.events.length}:${pack.attrs.length}:${pack.endings.length}`
}

/** 剧情变更使旧进度失配，但作者拖动卡片不能改变玩家进度。不是安全签名。 */
export function contentHash(pack: ContentPack): string {
  const { editorCanvasV1: _positions, ...story } = pack
  const text = JSON.stringify(story)
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return `v2:${text.length}:${(hash >>> 0).toString(16)}`
}

export function readProgress(pack: ContentPack, storageKey = progressKey(pack)): { progress: Progress | null; notice?: string } {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return { progress: null }
    const p = JSON.parse(raw) as Progress
    if (!p || !Number.isFinite(p.seed) || !Array.isArray(p.ops) ||
      !p.ops.every((op) => op && (op.t === 'continue' || (op.t === 'choose' && typeof op.id === 'string' && (op.moves === undefined || (Array.isArray(op.moves) && op.moves.length <= 30 && op.moves.every(k => typeof k === 'string')))))) ||
      (p.originId !== undefined && typeof p.originId !== 'string') ||
      (p.talentIds !== undefined && (!Array.isArray(p.talentIds) || !p.talentIds.every((id) => typeof id === 'string')))) {
      return { progress: null, notice: '上次进度无法读取，原存档仍保留；可以开始新的一生。' }
    }
    if (p.contentKey !== contentKey(pack) || (p.contentHash && p.contentHash !== contentHash(pack))) {
      return { progress: null, notice: '作品内容已更新，上次进度暂不能续接。原存档仍保留，开始新生后会替换。' }
    }
    return { progress: p, notice: p.contentHash ? undefined : '这是旧版存档，无法核对剧情版本；继续前缘将尝试恢复。' }
  } catch {
    return { progress: null, notice: '浏览器暂时无法读取进度；仍可开始游玩。' }
  }
}

export function nextInteractive(eng: LifeEngine): EngineStep {
  // 年龄区间由内容包决定，不能用固定 400 次截断长寿角色。
  let step = eng.nextStep()
  let years = 0
  while (step.type === 'year') {
    if (years++ > 100_000) throw new Error('故事的年份范围过大，请检查起始年龄与最大年龄')
    step = eng.nextStep()
  }
  return step
}

export function replayProgress(pack: ContentPack, progress: Progress) {
  const engine = new LifeEngine(pack, progress.seed, {}, { originId: progress.originId, talentIds: progress.talentIds })
  let step = nextInteractive(engine)
  let lastEntry: LogEntry | undefined
  for (const op of progress.ops) {
    if (step.type !== 'event') throw new Error('存档中的事件与当前故事不一致')
    if (op.t === 'continue' && step.choices.length > 0) throw new Error('当前事件需要做出选择')
    const entry = op.t === 'choose' ? engine.choose(op.id, op.moves) : engine.advanceCurrent()
    if (!entry) throw new Error('存档中的选择无法在当前故事执行')
    lastEntry = entry
    step = nextInteractive(engine)
  }
  return { engine, step, lastEntry }
}
