import { describe, expect, it } from 'vitest'
import { authoringFixture as base } from '../fixtures/characters'
import { LifeEngine, applyEffects, characterName, createRng, evalCondition, knownCharacters, lint, renderText } from '../../src/core/index'
import { inspectCondition, inspectEvent } from '../../src/core/inspect'
import { contentHash, contentKey, nextInteractive, replayProgress } from '../../src/player/portable/progress'
import { characterUses, storyLinks } from '../../src/editor/authoring'
import { validatePackShape } from '../../src/editor/store'

describe('人物记忆与定点人生', () => {
  it('结算记忆可打开后续选项，保存重放恢复年龄、人物、记忆与结局', () => {
    const eng = new LifeEngine(base, 42)
    expect(knownCharacters(base, eng.state)).toEqual([])
    expect(nextInteractive(eng).type).toBe('event')
    const entry = eng.choose('help')!
    expect(entry.memoriesGained).toEqual(['rescue'])
    expect(eng.state.memories).toEqual({ rescue: { age: 16 } })
    expect(knownCharacters(base, eng.state).map((c) => c.id)).toEqual(['lin'])
    const reunion = nextInteractive(eng)
    expect(reunion.type === 'event' && reunion.choices.map((c) => c.id)).toEqual(['recall', 'forget'])
    const replay = replayProgress(base, { seed: 42, contentKey: contentKey(base), contentHash: contentHash(base), ops: [{ t: 'choose', id: 'help' }] })
    expect(replay.engine.state).toEqual(eng.state)
    expect(replay.lastEntry).toEqual(entry)
    expect(replay.step).toEqual(reunion)
    eng.choose('recall')
    expect(eng.result().endingTitle).toBe('故人如故')
  })
  it('记忆首次年龄不被重复覆盖；放下后条件反转，再记住使用新的年龄', () => {
    const eng = new LifeEngine(base, 2)
    const rng = createRng(2)
    const remember = [{ op: 'remember' as const, memoryId: 'rescue' }]
    applyEffects(remember, eng.state, base, rng)
    eng.state.age = 25
    expect(applyEffects(remember, eng.state, base, rng).memoriesGained).toEqual([])
    expect(eng.state.memories!.rescue.age).toBe(16)
    const result = applyEffects([{ op: 'branch', when: { memory: 'rescue' }, then: [{ op: 'forgetMemory', memoryId: 'rescue' }] }], eng.state, base, rng)
    expect(result.memoriesLost).toEqual(['rescue'])
    expect(evalCondition({ noMemory: 'rescue' }, eng.state, rng)).toBe(true)
    expect(knownCharacters(base, eng.state).map((c) => c.id)).toEqual(['lin'])
    applyEffects(remember, eng.state, base, rng)
    expect(eng.state.memories!.rescue.age).toBe(25)
  })
  it('出身记忆、分支记忆与旧关系名称均兼容', () => {
    const pack = structuredClone(base)
    pack.origins = [{ id: 'origin', name: '故交', desc: '', weight: 1, effects: [{ op: 'remember', memoryId: 'rescue' }, { op: 'addRelation', npc: '师父', value: 0 }] }]
    pack.startConfig = { originChoices: 1, talentCount: 0, rerolls: 0, showTalentEffects: true }
    const eng = new LifeEngine(pack, 1)
    expect(eng.state.memories!.rescue.age).toBe(16)
    expect(characterName(pack, '师父')).toBe('师父')
    expect(knownCharacters(pack, eng.state).map((c) => c.id)).toContain('师父')
    expect(renderText('故人{npc:lin}', eng.state, pack)).toBe('故人林照')
  })
  it('三值诊断尊重且、或、非，不把概率当成必然失败或成功', () => {
    const state = new LifeEngine(base, 1).state
    expect(inspectCondition({ any: [{ chance: .2 }, { age: '>=', value: 16 }] }, state, base).status).toBe('pass')
    expect(inspectCondition({ all: [{ chance: .2 }, { age: '>=', value: 18 }] }, state, base).status).toBe('fail')
    expect(inspectCondition({ not: { chance: .2 } }, state, base).status).toBe('random')
    expect(inspectCondition({ any: [] }, state, base).status).toBe('fail')
    expect(inspectCondition({ all: [] }, state, base).status).toBe('pass')
    expect(inspectCondition({ chance: 1 }, state, base).status).toBe('pass')
    expect(inspectCondition({ chance: 0 }, state, base).status).toBe('fail')
  })
  it('试演检查年龄、互斥、冷却、嵌套条件；临时选择不污染原状态和内容', () => {
    const original = JSON.stringify(base)
    const snapshot = new LifeEngine(base, 1, { skipOpening: true }).state
    const event = base.events[2]
    expect(inspectEvent(event, snapshot, base).some((c) => c.status === 'fail')).toBe(true)
    expect(LifeEngine.forTrial(base, 1, snapshot).openTrialEvent(event.id)).toBeNull()
    snapshot.age = 25; snapshot.attrs.wugong = 40; snapshot.items['青云令'] = 1; snapshot.memories = { rescue: { age: 16 } }
    expect(inspectEvent(event, snapshot, base).every((c) => c.status === 'pass')).toBe(true)
    snapshot.lastFiredAge.gated = 24
    expect(inspectEvent(event, snapshot, base).some((c) => c.status === 'fail')).toBe(true)
    snapshot.lastFiredAge.gated = 22; snapshot.tags = ['injured']
    expect(LifeEngine.forTrial(base, 1, snapshot).openTrialEvent(event.id)).toBeNull()
    snapshot.tags = []
    const copy = JSON.stringify(snapshot)
    const trial = LifeEngine.forTrial(base, 1, snapshot)
    expect(trial.openTrialEvent('meet')?.type).toBe('event')
    trial.choose('help')
    expect(trial.nextStep().type).toBe('event')
    expect(JSON.stringify(snapshot)).toBe(copy)
    expect(JSON.stringify(base)).toBe(original)
  })
  it('链式试演与正式引出规则相同，停用链式仍不能进入', () => {
    const pack = structuredClone(base)
    pack.events[1] = { ...pack.events[1], minAge: 50, requires: { chance: 0 } }
    const eng = new LifeEngine(pack, 1)
    nextInteractive(eng); eng.choose('help')
    expect(nextInteractive(eng).type).toBe('event')
    const trial = LifeEngine.forTrial(pack, 1, eng.state)
    expect(trial.openTrialEvent('reunion')?.type).toBe('event')
    pack.events[1].enabled = false
    expect(LifeEngine.forTrial(pack, 1, eng.state).openTrialEvent('reunion')).toBeNull()
  })
  it('重复读取诊断不改变指定种子的试演结果', () => {
    const pack = structuredClone(base)
    pack.events[0].requires = { chance: .5 }
    pack.events[0].choices![0].requires = { chance: .5 }
    const state = new LifeEngine(base, 1).state
    const before = JSON.stringify(state)
    const first = LifeEngine.forTrial(pack, 18, state).openTrialEvent('meet')
    for (let i = 0; i < 10; i++) inspectEvent(pack.events[0], state, pack)
    expect(LifeEngine.forTrial(pack, 18, state).openTrialEvent('meet')).toEqual(first)
    expect(JSON.stringify(state)).toBe(before)
  })
})

describe('编排与引用安全', () => {
  it('分支图包含选择、条件依赖和结局，编排元数据不影响游玩', () => {
    const links = storyLinks(base)
    expect(links.some((l) => l.from === 'meet' && l.to === 'reunion' && l.label.includes('出手相助'))).toBe(true)
    expect(links.some((l) => l.from === 'reunion' && l.to === 'friendship' && l.kind === 'ending')).toBe(true)
    const pack = structuredClone(base)
    pack.storylines = []; pack.events.forEach((e) => delete e.story)
    const original = new LifeEngine(base, 7), reordered = new LifeEngine(pack, 7)
    expect(nextInteractive(original)).toMatchObject({ type: 'event', event: { id: 'meet' } })
    expect(nextInteractive(reordered)).toMatchObject({ type: 'event', event: { id: 'meet' } })
    original.choose('help'); reordered.choose('help')
    expect(original.state).toEqual(reordered.state)
  })
  it('人物和记忆反查覆盖分支、开局、成就、结局和人物变量', () => {
    const pack = structuredClone(base)
    pack.origins = [{ id: 'o', name: '旧友', desc: '', weight: 1, effects: [{ op: 'branch', when: { memory: 'rescue' }, then: [] }] }]
    pack.achievements = [{ id: 'a', name: '知交', desc: '', requires: { memory: 'rescue' } }]
    pack.endings[0].requires = { memory: 'rescue' }
    const refs = characterUses(pack, 'lin', 'rescue')
    expect(refs.map((r) => r.label)).toEqual(expect.arrayContaining(['开局 · 旧友', '成就 · 知交', '结局 · 故人如故', '事件 · 雨夜相逢']))
    expect(characterUses(pack, 'lin').some((r) => r.eventId === 'meet')).toBe(true)
  })
  it('质检指出断裂记忆、人物、剧情线和全局重复记忆编号', () => {
    const pack = structuredClone(base)
    pack.events[0].characters = ['missing']; pack.events[0].story!.lineId = 'missing'
    pack.events[0].choices![0].effects.push({ op: 'remember', memoryId: 'missing' })
    pack.characters![1].memories.push({ ...pack.characters![0].memories[0] })
    const codes = lint(pack).map((i) => i.code)
    expect(codes).toEqual(expect.arrayContaining(['character_ref', 'storyline_ref', 'memory_ref', 'memory_dup']))
  })
  it('旧包无需新增字段；导入拒绝破损新字段并保留有效往返', () => {
    const old = structuredClone(base)
    delete old.characters; delete old.storylines
    expect(validatePackShape(old)).toBe(true)
    expect(validatePackShape(JSON.parse(JSON.stringify(base)))).toBe(true)
    expect(validatePackShape({ ...base, characters: [{ id: 'broken', memories: null }] })).toBe(false)
    expect(validatePackShape({ ...base, storylines: [{ id: 'broken', chapters: null }] })).toBe(false)
    expect(validatePackShape({ ...base, events: [{ ...base.events[0], characters: [null] }] })).toBe(false)
  })
})
