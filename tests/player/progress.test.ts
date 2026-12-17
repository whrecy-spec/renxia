// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { LifeEngine } from '../../src/core'
import type { ContentPack } from '../../src/core'
import { mechanicsPack } from '../fixtures/mechanics'
import { contentHash, contentKey, nextInteractive, progressKey, readProgress, replayProgress, type Progress } from '../../src/player/portable/progress'

beforeEach(() => localStorage.clear())
const save = (p: unknown) => localStorage.setItem(progressKey(mechanicsPack), JSON.stringify(p))
const progress = (pack = mechanicsPack): Progress => ({ seed: 17, ops: [], contentKey: contentKey(pack), contentHash: contentHash(pack), originId: pack.origins?.[1]?.id, talentIds: pack.talents?.slice(0, 2).map((t) => t.id) })

describe('玩家进度恢复', () => {
  it('刚入江湖尚未选择也能读档，保留出身与天赋', () => {
    const p = progress()
    save(p)
    expect(readProgress(mechanicsPack).progress).toEqual(p)
    const restored = replayProgress(mechanicsPack, p)
    expect(restored.engine.state.originId).toBe(p.originId)
    expect(restored.engine.state.talentIds).toEqual(p.talentIds)
    expect(restored.step.type).toBe('event')
  })
  it('相同事件数量但效果已改，拒绝继续旧存档并保留原文', () => {
    const p = progress()
    save(p)
    const changed = structuredClone(mechanicsPack)
    changed.events[0].effects = [{ op: 'addAttr', attr: 'wugong', value: 99 }]
    expect(contentKey(changed)).toBe(p.contentKey)
    expect(readProgress(changed).progress).toBeNull()
    expect(readProgress(changed).notice).toContain('作品内容已更新')
    expect(JSON.parse(localStorage.getItem(progressKey(mechanicsPack))!)).toEqual(p)
  })
  it('重放与原局状态、下一事件、上一念一致', () => {
    const p = progress()
    const engine = new LifeEngine(mechanicsPack, p.seed, {}, { originId: p.originId, talentIds: p.talentIds })
    let step = nextInteractive(engine)
    for (let i = 0; i < 8 && step.type === 'event'; i++) {
      if (step.choices.length) { p.ops.push({ t: 'choose', id: step.choices[0].id }); engine.choose(step.choices[0].id) }
      else { p.ops.push({ t: 'continue' }); engine.advanceCurrent() }
      step = nextInteractive(engine)
    }
    const restored = replayProgress(mechanicsPack, p)
    expect(restored.engine.state).toEqual(engine.state)
    expect(restored.step).toEqual(step)
    expect(restored.lastEntry).toEqual(engine.state.log.at(-1))
  })
  it('旧版存档保留恢复入口，并明确版本无法核对', () => {
    const { contentHash: _, ...legacy } = progress()
    save(legacy)
    expect(readProgress(mechanicsPack).progress).toEqual(legacy)
    expect(readProgress(mechanicsPack).notice).toContain('旧版存档')
  })
  it('坏操作序列不能静默恢复到另一段人生', () => {
    save({ ...progress(), ops: [null] })
    expect(readProgress(mechanicsPack).progress).toBeNull()
    expect(() => replayProgress(mechanicsPack, { ...progress(), ops: [{ t: 'choose', id: '不存在' }] })).toThrow()
  })
  it('400 年以后的事件仍能推进到，不会卡在开局', () => {
    const pack: ContentPack = { schemaVersion: 1, packId: 'long', title: '长生', startAge: 0, maxAge: 600, attrs: [], endings: [], events: [{ id: 'late', kind: 'chapter', title: '五百年后', text: '山河依旧', tags: [], minAge: 500, weight: 0, priority: 100, once: true }] }
    const step = nextInteractive(new LifeEngine(pack, 1))
    expect(step.type).toBe('event')
    if (step.type === 'event') expect(step.event.id).toBe('late')
  })
})
