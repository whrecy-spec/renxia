import { describe, expect, it } from 'vitest'
import { mechanicsPack } from '../fixtures/mechanics'
import { LifeEngine, simulateLife, lint, evalCondition, createRng, applyEffects } from '../../src/core'
import type { ContentPack } from '../../src/core'

describe('engine', () => {
  it('同 seed 两次人生完全一致', () => {
    const a = simulateLife(mechanicsPack, 12345)
    const b = simulateLife(mechanicsPack, 12345)
    expect(a.firedEvents).toEqual(b.firedEvents)
    expect(a.age).toBe(b.age)
    expect(a.endingTitle).toBe(b.endingTitle)
  })

  it('不同 seed 至少有一个不同', () => {
    const a = simulateLife(mechanicsPack, 1)
    const b = simulateLife(mechanicsPack, 2)
    expect(JSON.stringify(a.firedEvents) + a.age).not.toBe(JSON.stringify(b.firedEvents) + b.age)
  })

  it('每局都会结束，且结局存在', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = simulateLife(mechanicsPack, seed)
      expect(r.age).toBeGreaterThan(mechanicsPack.startAge)
      expect(r.endingTitle.length).toBeGreaterThan(0)
    }
  })

  it('事件不会越过年龄范围（random 事件）', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const eng = new LifeEngine(mechanicsPack, seed)
      while (!eng.finished) {
        const step = eng.nextStep()
        if (step.type === 'event') {
          const ev = step.event
          if (ev.minAge !== undefined) expect(eng.age).toBeGreaterThanOrEqual(ev.minAge)
          if (ev.maxAge !== undefined) expect(eng.age).toBeLessThanOrEqual(ev.maxAge)
          if (step.choices.length === 0) eng.advanceCurrent()
          else eng.choose(step.choices[0].id)
        }
      }
    }
  })

  it('引擎不会卡死（每局事件数有上限）', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = simulateLife(mechanicsPack, seed)
      expect(r.state.log.length).toBeLessThan(2000)
    }
  })

  it('测试包包含「根骨」属性且被内容使用', () => {
    expect(mechanicsPack.attrs.some((a) => a.id === 'genggu')).toBe(true)
    const issues = lint(mechanicsPack)
    expect(issues.some((i) => i.code === 'attr_unused' && i.message.includes('根骨'))).toBe(false)
  })

  it('开局背景与天赋效果会作用到初始属性，并记录在本局状态里', () => {
    const eng = new LifeEngine(mechanicsPack, 7, {}, { originId: 'origin_aristocrat', talentIds: ['tal_strong'] })
    expect(eng.state.originId).toBe('origin_aristocrat')
    expect(eng.state.talentIds).toEqual(['tal_strong'])
    expect(eng.state.attrs.shengwang).toBe(10) // init 0 + 10
    expect(eng.state.attrs.wugong).toBe(15) // init 5 + 10
    expect(eng.state.attrs.yinyuan).toBe(90) // init 10 + 80
  })

  it('不传开局时按权重自动抽取，且同 seed 可复现', () => {
    const a = new LifeEngine(mechanicsPack, 42)
    const b = new LifeEngine(mechanicsPack, 42)
    expect(a.state.originId).toBe(b.state.originId)
    expect(a.state.talentIds).toEqual(b.state.talentIds)
    expect(a.state.talentIds?.length).toBe(3)
  })

  it('开局选中的天赋不会违反互斥配置', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const eng = new LifeEngine(mechanicsPack, seed)
      const ids = eng.state.talentIds ?? []
      const hasLone = ids.includes('tal_lone')
      const hasLucky = ids.includes('tal_lucky')
      expect(hasLone && hasLucky).toBe(false)
    }
  })

  it('选择会被记录（choiceCounts），成就会自动解锁', () => {
    let sawChoice = false
    let sawAch = false
    for (let seed = 1; seed <= 30; seed++) {
      const r = simulateLife(mechanicsPack, seed)
      if (Object.keys(r.state.choiceCounts).length > 0) sawChoice = true
      if (r.state.achievements.includes('ach_first_blood') && (r.state.eventCounts['evt_road_bandit'] ?? 0) > 0) sawAch = true
    }
    expect(sawChoice).toBe(true)
    expect(sawAch).toBe(true)
  })

  it('结局可以要求「获得成就 / 经历过某选项」', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_ach',
      title: 'mini',
      startAge: 6,
      maxAge: 20,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 10, init: 0 }],
      events: [
        {
          id: 'evt_e',
          kind: 'random',
          title: '事件',
          text: '测试事件',
          tags: [],
          weight: 10,
          once: true,
          minAge: 6,
          maxAge: 19,
          choices: [
            {
              id: 'c1',
              text: '选一',
              effects: [{ op: 'addAttr', attr: 'a', value: 10 }],
            },
          ],
        },
      ],
      achievements: [{ id: 'ach_a', name: '成就A', desc: '', requires: { choiceDone: 'evt_e:c1' } }],
      endings: [
        {
          id: 'end_ach',
          title: '成就结局',
          text: 'x',
          priority: 100,
          requires: { all: [{ achievement: 'ach_a' }, { attr: 'a', op: '>=', value: 10 }] },
        },
      ],
    }
    const eng = new LifeEngine(mini, 1)
    let guard = 0
    while (!eng.finished && guard++ < 200) {
      const s = eng.nextStep()
      if (s.type === 'event') {
        if (s.choices.length > 0) eng.choose(s.choices[0].id)
        else eng.advanceCurrent()
      }
    }
    expect(eng.state.achievements).toContain('ach_a')
    expect(eng.state.choiceCounts['evt_e:c1']).toBe(1)
    expect(eng.state.endingId).toBe('end_ach')
  })

  it('链式事件不会被随机抽到（即使误配了权重）', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_chain',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 10, init: 0 }],
      events: [
        {
          id: 'evt_chain',
          kind: 'chain',
          title: '链式',
          text: '只应该被引出',
          tags: [],
          weight: 100,
          minAge: 6,
          maxAge: 29,
          effects: [{ op: 'addAttr', attr: 'a', value: 1 }],
        },
      ],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const r = simulateLife(mini, 3)
    expect(r.state.eventCounts['evt_chain']).toBeUndefined()
  })

  it('事件可以要求「出身」，只有该出身才会触发', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_origin',
      title: 'mini',
      startAge: 6,
      maxAge: 40,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 10, init: 0 }],
      origins: [
        { id: 'origin_orphan', name: '孤儿', desc: '', weight: 1, effects: [] },
        { id: 'origin_rich', name: '世家', desc: '', weight: 1, effects: [] },
      ],
      startConfig: { originChoices: 2, talentCount: 0, rerolls: 0, showTalentEffects: true },
      events: [
        {
          id: 'evt_orphan_only',
          kind: 'random',
          title: '孤儿事件',
          text: 'x',
          tags: [],
          weight: 10,
          minAge: 6,
          maxAge: 39,
          once: true,
          requires: { origin: 'origin_orphan' },
          effects: [{ op: 'addAttr', attr: 'a', value: 1 }],
        },
      ],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 39 }, priority: 1 }],
    }
    const runWith = (originId: string) => {
      const eng = new LifeEngine(mini, 5, {}, { originId })
      let guard = 0
      while (!eng.finished && guard++ < 300) {
        const s = eng.nextStep()
        if (s.type === 'event') {
          if (s.choices.length > 0) eng.choose(s.choices[0].id)
          else eng.advanceCurrent()
        }
      }
      return eng
    }
    expect(runWith('origin_rich').state.eventCounts['evt_orphan_only']).toBeUndefined()
    expect(runWith('origin_orphan').state.eventCounts['evt_orphan_only']).toBe(1)
  })

  it('条件支持天赋 / 物品 / 关系', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_cond',
      title: 'mini',
      startAge: 6,
      maxAge: 10,
      attrs: [],
      talents: [{ id: 'tal_x', name: '天赋X', desc: '', rarity: 1, weight: 1, effects: [] }],
      startConfig: { originChoices: 0, talentCount: 1, rerolls: 0, showTalentEffects: true },
      events: [],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 10 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 1, {}, { talentIds: ['tal_x'] })
    eng.state.items.herb = 1
    eng.state.relations.master = 60
    const rng = createRng(1)
    expect(evalCondition({ talent: 'tal_x' }, eng.state, rng)).toBe(true)
    expect(evalCondition({ item: 'herb' }, eng.state, rng)).toBe(true)
    expect(evalCondition({ relation: 'master', op: '>=', value: 50 }, eng.state, rng)).toBe(true)
    expect(evalCondition({ relation: 'master', op: '>=', value: 70 }, eng.state, rng)).toBe(false)
    expect(evalCondition({ item: 'not_exist' }, eng.state, rng)).toBe(false)
  })

  it('结算会记录属性 / 标签 / 物品 / 关系的同时变化（含分支合并）', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_changes',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 100, init: 0 }],
      tags: [{ id: 'injured', name: '受伤' }],
      events: [
        {
          id: 'evt_changes',
          kind: 'chapter',
          title: '变化',
          text: '一次结算里发生好几种变化。',
          tags: [],
          weight: 0,
          priority: 100,
          once: true,
          minAge: 6,
          maxAge: 6,
          effects: [
            { op: 'addAttr', attr: 'a', value: 3 },
            { op: 'addTag', tag: 'injured' },
            { op: 'addItem', item: '木剑', count: 2 },
            { op: 'addItem', item: '金疮药' },
            { op: 'addRelation', npc: '师妹', value: 5 },
            {
              op: 'branch',
              when: { age: '>=', value: 6 },
              then: [
                { op: 'addItem', item: '地图' },
                { op: 'addRelation', npc: '师父', value: -3 },
                // 已经有的标签，不应重复记一笔「获得」
                { op: 'addTag', tag: 'injured' },
              ],
            },
          ],
        },
      ],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 1)
    expect(eng.nextStep().type).toBe('year')
    const step = eng.nextStep()
    expect(step.type).toBe('event')
    const entry = eng.advanceCurrent()
    expect(entry).toBeTruthy()
    expect(entry!.changes).toEqual([{ attr: 'a', name: 'A', delta: 3, after: 3 }])
    expect(entry!.tagGained).toEqual(['injured'])
    expect(entry!.tagLost).toBeUndefined()
    expect(entry!.itemChanges).toEqual([
      { item: '木剑', delta: 2, after: 2 },
      { item: '金疮药', delta: 1, after: 1 },
      { item: '地图', delta: 1, after: 1 },
    ])
    expect(entry!.relationChanges).toEqual([
      { npc: '师妹', delta: 5, after: 5 },
      { npc: '师父', delta: -3, after: -3 },
    ])
    // 状态本身也已生效（记录归记录，行为不变）
    expect(eng.state.items['木剑']).toBe(2)
    expect(eng.state.relations['师父']).toBe(-3)
    expect(eng.state.tags).toEqual(['injured'])
  })

  it('没有标签 / 物品 / 关系变化时不写空字段（向后兼容旧存档）', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_quiet',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 100, init: 0 }],
      events: [
        {
          id: 'evt_quiet',
          kind: 'chapter',
          title: '无声',
          text: '什么也没发生。',
          tags: [],
          weight: 0,
          priority: 100,
          once: true,
          minAge: 6,
          maxAge: 6,
          effects: [{ op: 'log', text: '只有这一句旁白。' }],
        },
      ],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 1)
    eng.nextStep()
    expect(eng.nextStep().type).toBe('event')
    const entry = eng.advanceCurrent()
    expect(entry).toBeTruthy()
    expect(entry!.changes).toEqual([])
    expect(entry!.logs).toEqual(['只有这一句旁白。'])
    expect('tagGained' in entry!).toBe(false)
    expect('tagLost' in entry!).toBe(false)
    expect('itemChanges' in entry!).toBe(false)
    expect('relationChanges' in entry!).toBe(false)
  })

  it('重复添加已有标签、移除没有的标签都不算变化', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_tag_delta',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 100, init: 0 }],
      tags: [{ id: 'injured', name: '受伤' }],
      events: [],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 1)
    eng.state.tags.push('injured')
    eng.state.items['木剑'] = 1
    const res = applyEffects(
      [
        { op: 'addTag', tag: 'injured' },
        { op: 'removeTag', tag: 'not_there' },
        { op: 'removeTag', tag: 'injured' },
        { op: 'addItem', item: '木剑', count: 0 },
        { op: 'addRelation', npc: '师妹', value: 0 },
      ],
      eng.state,
      mini,
      createRng(1),
    )
    expect(res.tagGained).toEqual([])
    expect(res.tagLost).toEqual(['injured'])
    expect(res.itemChanges).toEqual([])
    expect(res.relationChanges).toEqual([])
  })

  it('addItem 用负数消耗物品时，数量最多扣到 0，不会变成负数', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_items',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 100, init: 0 }],
      tags: [],
      events: [],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 1)
    eng.state.items['木剑'] = 1
    const res = applyEffects([{ op: 'addItem', item: '木剑', count: -5 }], eng.state, mini, createRng(1))
    expect(eng.state.items['木剑']).toBe(0)
    // 只记录实际扣掉的数量（-1），不是填写的 -5
    expect(res.itemChanges).toEqual([{ item: '木剑', delta: -1, after: 0 }])

    const res2 = applyEffects([{ op: 'addItem', item: '本来就没有', count: -3 }], eng.state, mini, createRng(2))
    expect(eng.state.items['本来就没有']).toBe(0)
    expect(res2.itemChanges).toEqual([])
  })

  it('停用的事件不会触发（enabled: false）', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini_disabled',
      title: 'mini',
      startAge: 6,
      maxAge: 30,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 10, init: 0 }],
      events: [
        {
          id: 'evt_on',
          kind: 'random',
          title: '启用的事件',
          text: 'on',
          tags: [],
          weight: 5,
          minAge: 6,
          maxAge: 29,
          once: true,
          effects: [{ op: 'addAttr', attr: 'a', value: 1 }],
        },
        {
          id: 'evt_off',
          kind: 'random',
          title: '停用的事件',
          text: 'off',
          tags: [],
          weight: 100,
          minAge: 6,
          maxAge: 29,
          once: true,
          enabled: false,
          effects: [{ op: 'addAttr', attr: 'a', value: 1 }],
        },
      ],
      endings: [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 29 }, priority: 1 }],
    }
    const r = simulateLife(mini, 1)
    expect(r.state.eventCounts['evt_off']).toBeUndefined()
    expect(r.state.eventCounts['evt_on']).toBe(1)
  })

  it('无选项事件也会先交给界面展示，而不是被静默跳过', () => {
    const mini: ContentPack = {
      schemaVersion: 1,
      packId: 'mini',
      title: 'mini',
      startAge: 6,
      maxAge: 100,
      attrs: [{ id: 'a', name: 'A', min: 0, max: 100, init: 0 }],
      events: [
        {
          id: 'evt_no_choice',
          kind: 'random',
          title: '无选项事件',
          text: '这是一段描述，玩家应该看得到。',
          tags: [],
          weight: 10,
          once: true,
          minAge: 6,
          maxAge: 99,
          effects: [{ op: 'addAttr', attr: 'a', value: 1 }],
        },
      ],
      endings: [{ id: 'end', title: '终', text: '结束', requires: { age: '>=', value: 99 }, priority: 1 }],
    }
    const eng = new LifeEngine(mini, 7)
    let saw = false
    let guard = 0
    while (!eng.finished && guard++ < 400) {
      const step = eng.nextStep()
      if (step.type === 'event') {
        saw = true
        expect(step.event.id).toBe('evt_no_choice')
        expect(step.event.text).toContain('描述')
        expect(step.choices.length).toBe(0)
        expect(eng.state.attrs.a).toBe(0) // 展示时还没结算
        eng.advanceCurrent()
        expect(eng.state.attrs.a).toBe(1) // 「继续」之后才结算
      }
    }
    expect(saw).toBe(true)
  })
})

describe('linter', () => {
  it('测试包没有 error 级问题', () => {
    const issues = lint(mechanicsPack)
    const errors = issues.filter((i) => i.level === 'error')
    expect(errors).toEqual([])
  })

  it('章节事件（weight 0 + priority）不会被误报「不可达」', () => {
    const issues = lint(mechanicsPack)
    expect(issues.some((i) => i.code === 'unreachable')).toBe(false)
  })

  it('新加一个「永不满足」的结局不会劫持试跑', () => {
    const pack = {
      ...mechanicsPack,
      endings: [
        ...mechanicsPack.endings,
        { id: 'end_new', title: '新结局', text: '测试', priority: 999, requires: { age: '>=' as const, value: 9999 } },
      ],
    }
    const r = simulateLife(pack, 1)
    expect(r.endingTitle).not.toBe('新结局')
  })

  it('能发现重复事件 id', () => {
    const bad = {
      ...mechanicsPack,
      events: [...mechanicsPack.events, { ...mechanicsPack.events[0] }],
    }
    const issues = lint(bad)
    expect(issues.some((i) => i.code === 'event_dup')).toBe(true)
  })

  it('能发现不存在的属性引用', () => {
    const bad = {
      ...mechanicsPack,
      events: [
        ...mechanicsPack.events,
        {
          id: 'evt_bad',
          kind: 'random' as const,
          title: '坏事件',
          text: '测试',
          tags: [],
          weight: 1,
          effects: [{ op: 'addAttr' as const, attr: 'not_exist', value: 1 }],
        },
      ],
    }
    const issues = lint(bad)
    expect(issues.some((i) => i.code === 'event_attr')).toBe(true)
  })

  it('能发现事件链成环', () => {
    const bad = {
      ...mechanicsPack,
      events: [
        {
          id: 'a',
          kind: 'chain' as const,
          title: 'A',
          text: 'a',
          tags: [],
          weight: 0,
          children: ['b'],
        },
        {
          id: 'b',
          kind: 'chain' as const,
          title: 'B',
          text: 'b',
          tags: [],
          weight: 0,
          children: ['a'],
        },
      ],
    }
    const issues = lint(bad)
    expect(issues.some((i) => i.code === 'cycle')).toBe(true)
  })
})
