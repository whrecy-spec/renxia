import type { ContentPack, OriginDef, TalentDef } from './types'
import { weightedPick, type Rng } from './rng'

/** 从背景池按权重抽 count 个不同的背景（给玩家选） */
export function drawOrigins(pack: ContentPack, rng: Rng, count: number): OriginDef[] {
  const pool = [...(pack.origins ?? [])]
  const out: OriginDef[] = []
  while (out.length < count && pool.length > 0) {
    const picked = weightedPick(rng, pool, (o) => Math.max(0, o.weight))
    if (!picked) break
    out.push(picked)
    pool.splice(pool.indexOf(picked), 1)
  }
  return out
}

/** 从天赋池按权重抽 count 个（自动排除互斥天赋） */
export function drawTalents(pack: ContentPack, rng: Rng, count: number): TalentDef[] {
  const pool = [...(pack.talents ?? [])]
  const out: TalentDef[] = []
  while (out.length < count && pool.length > 0) {
    const picked = weightedPick(rng, pool, (t) => Math.max(0, t.weight))
    if (!picked) break
    out.push(picked)
    const excluded = new Set([picked.id, ...(picked.exclude ?? [])])
    // 互斥要双向：别的天赋若声明排除 picked，也不能再抽到
    for (const t of pool) {
      if (t.exclude?.includes(picked.id)) excluded.add(t.id)
    }
    for (let i = pool.length - 1; i >= 0; i--) {
      if (excluded.has(pool[i].id)) pool.splice(i, 1)
    }
  }
  return out
}

/** 这个内容包是否配置了开局（背景 / 天赋 / 开局参数） */
export function hasOpening(pack: ContentPack): boolean {
  return (pack.origins?.length ?? 0) > 0 || (pack.talents?.length ?? 0) > 0
}

/** 开局默认参数（内容包没写 startConfig 时用） */
export function openingConfig(pack: ContentPack) {
  return {
    originChoices: pack.startConfig?.originChoices ?? 3,
    talentCount: pack.startConfig?.talentCount ?? 3,
    rerolls: pack.startConfig?.rerolls ?? 1,
    showTalentEffects: pack.startConfig?.showTalentEffects ?? true,
  }
}
