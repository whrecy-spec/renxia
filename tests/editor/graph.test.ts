import { describe, expect, it } from 'vitest'
import type { Effect, EventDef } from '../../src/core'
import { eventRoutes } from '../../src/core/eventRoutes'
import { emptyPack } from '../../src/content/empty'
import { editRoute, inspectGraph } from '../../src/editor/canvas/graph'
import { finishScene } from '../../src/editor/canvas/FinaleDialog'

const scene = (id: string, children: string[] = []): EventDef => ({
  id, kind: 'chain', text: id, title: id, weight: 0, tags: [], children,
})
const go = (eventId: string): Effect => ({ op: 'triggerEvent', eventId })
const end = { id: 'fin', title: '归航', text: '终于到岸。', requires: { any: [] }, priority: 0 }

describe('画布结构化跳转', () => {
  it('仅改指定胜负分支的嵌套路径，保留同目标奖励、其他分支及原对象', () => {
    const source: EventDef = {
      ...scene('a'), choices: [{
        id: 'choose', text: '应战', effects: [{ op: 'addItem', item: '纸船' }],
        battle: { name: '风浪', attrs: {}, martialArts: [], win: [{
          op: 'branch', when: { flag: 'night' },
          then: [{ op: 'log', text: '继续' }, go('b')], else: [go('b')],
        }], lose: [go('b')] },
      }],
    }
    const [first] = eventRoutes(source)
    expect(first.path).toEqual(['choices', 0, 'battle', 'win', 0, 'then', 1])
    const changed = editRoute(source, first, 'c')
    expect(eventRoutes(changed).map(r => r.target)).toEqual(['c', 'b', 'b'])
    expect(eventRoutes(source).map(r => r.target)).toEqual(['b', 'b', 'b'])
    expect(editRoute(changed, first, 'd')).toBe(changed)
    const cleared = editRoute(changed, eventRoutes(changed)[0], null)
    expect(cleared.choices?.[0].battle?.win[0]).toMatchObject({
      then: [{ op: 'log', text: '继续' }], else: [go('b')], when: { flag: 'night' },
    })
    expect(cleared.choices?.[0].effects).toEqual(source.choices?.[0].effects)
  })

  it('共同后续和有条件结局写回正确字段，不向重复目标或自身加线', () => {
    const source = { ...scene('a', ['b', 'c']), ending: { endingId: 'old', when: { flag: 'ready' } } }
    const [first, , finale] = eventRoutes(source)
    expect(editRoute(source, first, 'c')).toBe(source)
    expect(editRoute(source, first, 'a')).toBe(source)
    expect(editRoute(source, first, null).children).toEqual(['c'])
    expect(editRoute(source, finale, 'fin').ending).toEqual({ endingId: 'fin', when: { flag: 'ready' } })
    expect(editRoute(source, finale, null).ending).toBeUndefined()
  })

  it('仅给无分支叶子收尾，不能覆盖已有跳转，也不能把失效快照写回', () => {
    const leaf = scene('b'), start = scene('a', ['b'])
    const pack = { ...emptyPack('test'), events: [start, leaf] }
    expect(finishScene(pack, start, end)).toBeNull()
    expect(finishScene(pack, { ...leaf }, end)).toBeNull()
    const patch = finishScene(pack, leaf, end)!
    expect(patch.endings).toEqual([end])
    expect(patch.events?.[1].ending).toEqual({ endingId: 'fin' })
    expect(leaf.ending).toBeUndefined()
  })
})

describe('跨剧情线结构巡检', () => {
  it('仅把强连通分量标成回环，区分缺失、停用和无入口', () => {
    const events: EventDef[] = [
      { ...scene('start', ['b', 'missing', 'off']), kind: 'chapter', priority: 100 },
      scene('b', ['c']), scene('c', ['b', 'tail']), scene('tail'), scene('orphan'),
      { ...scene('off'), enabled: false },
    ]
    const g = inspectGraph({ ...emptyPack('test'), events })
    expect(g.findings.get('start')).toEqual(new Set(['去向缺失', '目标停用']))
    expect(g.findings.get('b')).toEqual(new Set(['回环']))
    expect(g.findings.get('c')).toEqual(new Set(['回环']))
    expect(g.findings.get('tail')).toBeUndefined()
    expect(g.findings.get('orphan')).toEqual(new Set(['无入口']))
    expect(g.findings.get('off')).toBeUndefined()
    expect(g.trace('b').after).toEqual(new Set(['c', 'tail']))
    expect(g.trace('b').before).toEqual(new Set(['c', 'start']))
  })

  it('开局条件分支可以作为入口，长链不会递归溢出', () => {
    const events = Array.from({ length: 2600 }, (_, i) => scene(String(i), i < 2599 ? [String(i + 1)] : []))
    const g = inspectGraph({ ...emptyPack('test'), events, origins: [{
      id: 'o', name: '开端', desc: '', weight: 1,
      effects: [{ op: 'branch', when: { flag: 'go' }, then: [go('0')] }],
    }] })
    expect(g.findings.size).toBe(0)
    expect(g.trace('2599').before.size).toBe(2599)
  })
})
