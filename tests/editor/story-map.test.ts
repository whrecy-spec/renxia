import { expect, it } from 'vitest'
import { authoringFixture } from '../fixtures/characters'
import { eventRoutes } from '../../src/core/eventRoutes'
import { buildStoryMap, connectBranch, layoutStoryMap } from '../../src/editor/canvas/layout'

it('无起点的环、汇合、结局、线外和缺失引用只展示一次，不修改原树', () => {
  const pack = structuredClone(authoringFixture)
  pack.events[0].children = ['reunion', 'gated', 'unknown']
  pack.events[1].children = ['meet']
  const { root } = buildStoryMap(pack, 'old_friend')
  const layout = layoutStoryMap(root, new Set())
  expect(layout.nodes.map(n => n.kind)).toEqual([
    'line', 'event', 'event', 'ending', 'empty', 'return', 'empty', 'join', 'external', 'missing',
  ])
  const y = layout.positions.get('meet')!.y
  expect(layoutStoryMap(root, new Set(['meet'])).nodes).toHaveLength(2)
  expect(layout.positions.get('meet')!.y).toBe(y)
  expect(root.y).toBe(0)
})

it('战败后续保留原奖励、胜利去向和其他选项', () => {
  const source = structuredClone(authoringFixture.events[0])
  source.choices![1].battle = { name: '山贼', attrs: {}, martialArts: [],
    win: [{ op: 'triggerEvent', eventId: 'reunion' }], lose: [{ op: 'remember', memoryId: 'rescue' }] }
  const slot = eventRoutes(source, true).find(r => r.slot)?.slot
  expect(slot).toEqual({ choiceId: 'leave', result: 'lose' })
  const next = connectBranch(source, 'gated', slot)
  expect(eventRoutes(next).map(r => r.target)).toEqual(['reunion', 'reunion', 'gated'])
  expect(next.choices![1].battle!.lose[0]).toEqual({ op: 'remember', memoryId: 'rescue' })
  expect(source.choices![1].battle!.lose).toHaveLength(1)
})

it('跨线继续展开线外节点及其后续，保留归属并能折叠和自由移动', () => {
  const pack = structuredClone(authoringFixture)
  const event = pack.events[2]
  event.title = '线外节点'
  event.children = ['after']
  pack.events.push({ ...event, title: '下游节点', id: 'after', children: ['meet'] })
  pack.events[0].children = ['gated']
  const { root, members } = buildStoryMap(pack,'old_friend')
  expect(members).toHaveLength(2)
  const map = layoutStoryMap(root,new Set(), {'event:gated': {x:-630,y:-150}})
  expect(map.positions.get('gated')).toMatchObject({kind:'external',x:-630,y:-150})
  expect(map.positions.get('after')!.parent).toBe(map.positions.get('gated'))
  expect(map.positions.get('after')!.children[0].kind).toBe('return')
  expect(layoutStoryMap(root,new Set(['gated'])).positions.has('after')).toBe(false)
  expect(event.story).toBeUndefined()
})
