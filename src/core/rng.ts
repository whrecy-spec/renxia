/**
 * 可复现随机数：mulberry32。
 * 所有随机（加权抽取、chance、随机属性）都只走这里，保证同 seed 同人生。
 */

export interface Rng {
  /** [0, 1) */
  next(): number
  /** [0, n) 整数 */
  int(n: number): number
  /** 返回当前内部状态（存档用） */
  state(): number
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    int(n: number) {
      return Math.floor(this.next() * n)
    },
    state() {
      return s
    },
  }
}

/** 从已有状态恢复 RNG（读档续玩） */
export function restoreRng(state: number): Rng {
  return createRng(state)
}

/** 加权随机：items 非空，weight >= 0 */
export function weightedPick<T>(rng: Rng, items: T[], weightOf: (item: T) => number): T | null {
  const weights = items.map((i) => Math.max(0, weightOf(i)))
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0 || items.length === 0) return null
  let r = rng.next() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r < 0) return items[i]
  }
  return items[items.length - 1]
}

/** 无放回抽 n 个 */
export function weightedSample<T>(rng: Rng, items: T[], n: number, weightOf: (item: T) => number): T[] {
  const pool = [...items]
  const out: T[] = []
  while (out.length < n && pool.length > 0) {
    const picked = weightedPick(rng, pool, weightOf)
    if (!picked) break
    out.push(picked)
    pool.splice(pool.indexOf(picked), 1)
  }
  return out
}
