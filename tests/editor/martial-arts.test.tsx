// @vitest-environment jsdom
import expectedBattleWoman from '../../src/player/combatArt/female.webp'
import expectedBattleArena from '../../src/player/combatArt/arena.webp'
import * as media from '../../src/editor/media'
import { useState } from 'react'
import { MartialArtsEditor } from '../../src/editor/components/MartialArtsEditor'
import { BattleEditor } from '../../src/editor/components/BattleEditor'
import type { BattleDef } from '../../src/core'
import { validatePackShape } from '../../src/content/validation'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { LifeEngine, lint, type ContentPack } from '../../src/core'
import { inspectEvent } from '../../src/core/inspect'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'
import { nextInteractive } from '../../src/player/portable/progress'
import { LegacyEditor as App } from '../../src/editor/App'
import { DirectedPlaytest } from '../../src/editor/components/DirectedPlaytest'
import { loadProject, saveProject } from '../../src/editor/store'

const art = { id: 'pine_sword', name: '松风剑法', desc: '一套从松涛悟出的剑法。' }
const pack: ContentPack = {
  schemaVersion: 1, packId: 'martial_test', title: '松间学剑', startAge: 18, maxAge: 23,
  attrs: [{ id: 'wugong', name: '武功', min: 0, max: 100, init: 30 }],
  martialArts: [art],
  events: [
    {
      id: 'learn', kind: 'chapter', title: '松下传艺', text: '松下有位故人肯授剑。',
      tags: [], weight: 0, priority: 100, minAge: 18, maxAge: 18, once: true,
      children: ['invitation'],
      choices: [
        { id: 'study', text: '认真学剑', effects: [{ op: 'learnMartialArt', martialArtId: art.id }, { op: 'learnMartialArt', martialArtId: art.id }] },
        { id: 'decline', text: '谢过故人', effects: [] },
      ],
    },
    {
      id: 'invitation', kind: 'chain', title: '松间问剑', text: '一封试剑帖送到你的手上。',
      tags: [], weight: 0, requires: { martialArt: art.id }, checkChainRequires: true,
      choices: [{ id: 'retire', text: '封存所学', requires: { martialArt: art.id }, effects: [{
        op: 'branch', when: { martialArt: art.id }, then: [{ op: 'forgetMartialArt', martialArtId: art.id }],
      }] }],
    },
    {
      id: 'walk', kind: 'chapter', title: '山路归人', text: '你沿山路回家。', tags: [],
      weight: 0, priority: 100, minAge: 19, maxAge: 19, requires: { noMartialArt: art.id },
    },
  ],
  endings: [{ id: 'end_default', title: '山路尽处', text: '多年以后，你回到松林。', requires: { age: '>=', value: 23 }, priority: 0 }],
  achievements: [{ id: 'first_art', name: '初通一门', desc: '掌握一门武学。', requires: { martialArt: art.id } }],
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('武学影响后续与年度剧情，重复学习不叠加，旧链式保持原有入场规则', () => {
  const life = new LifeEngine(pack, 1)
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'learn' } })
  expect(life.choose('study')?.martialArtsLearned).toEqual([art.id])
  expect(life.state.achievements).toContain('first_art')
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'invitation' }, choices: [{ id: 'retire' }] })
  expect(life.choose('retire')?.martialArtsForgotten).toEqual([art.id])
  expect(life.state.martialArts).toEqual([])
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'walk' } })

  const untrained = new LifeEngine(pack, 1)
  expect(inspectEvent(pack.events[1], untrained.state, pack).some((check) => check.status === 'fail')).toBe(true)
  nextInteractive(untrained)
  untrained.choose('decline')
  expect(nextInteractive(untrained)).toMatchObject({ event: { id: 'walk' } })

  const legacy = structuredClone(pack)
  delete legacy.events[1].checkChainRequires
  const legacyLife = new LifeEngine(legacy, 1)
  nextInteractive(legacyLife)
  legacyLife.choose('decline')
  expect(nextInteractive(legacyLife)).toMatchObject({ event: { id: 'invitation' }, choices: [] })
  expect(lint(pack).filter((issue) => issue.code === 'martial_art_ref')).toEqual([])
  expect(lint({ ...pack, martialArts: [] }).filter((issue) => issue.code === 'martial_art_ref')).toHaveLength(4)
})

it('从武学列表添加招式后可选为效果和条件，改名后保留引用', () => {
  const draft = structuredClone(pack)
  delete draft.martialArts
  draft.events[0].choices = [{ id: 'study', text: '认真学剑', effects: [] }]
  draft.events[1].requires = undefined
  draft.events[1].choices = []
  draft.events = draft.events.slice(0, 2)
  draft.achievements = []
  expect(saveProject(draft)).toBe(true)
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '世界设定' }))
  fireEvent.click(screen.getByRole('button', { name: '武学' }))
  fireEvent.click(screen.getByRole('button', { name: '+ 添加武学' }))
  fireEvent.change(screen.getByRole('textbox', { name: '武学名称' }), { target: { value: art.name } })
  fireEvent(window, new Event('pagehide'))
  const id = loadProject().pack.martialArts![0].id

  fireEvent.click(screen.getByRole('button', { name: '事件库' }))
  fireEvent.click(screen.getByRole('row', { name: '编辑事件「松下传艺」' }))
  fireEvent.change(screen.getAllByRole('combobox', { name: '添加效果' })[0], { target: { value: 'learnMartialArt' } })
  expect((screen.getByRole('combobox', { name: '选择武学' }) as HTMLSelectElement).value).toBe(id)
  fireEvent.click(screen.getByRole('button', { name: '关闭' }))
  fireEvent.click(screen.getByRole('row', { name: '编辑事件「松间问剑」' }))
  fireEvent.click(screen.getAllByRole('button', { name: '+ 添加条件' })[0])
  fireEvent.change(screen.getAllByRole('combobox', { name: '条件类型' })[0], { target: { value: 'martialArt' } })
  fireEvent.click(screen.getByRole('button', { name: '关闭' }))
  fireEvent.click(screen.getByRole('button', { name: '世界设定' }))
  fireEvent.change(screen.getByRole('textbox', { name: '武学名称' }), { target: { value: '听松剑谱' } })
  expect((screen.getByRole('button', { name: '删除武学' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('2 处引用')).toBeTruthy()
  fireEvent(window, new Event('pagehide'))
  const saved = loadProject().pack
  expect(saved.martialArts).toEqual([{ id, name: '听松剑谱' }])
  expect(saved.events[0].choices![0].effects).toEqual([{ op: 'learnMartialArt', martialArtId: id }])
  expect(saved.events[1].requires).toMatchObject({ all: [{ martialArt: id }] })
})

it('定点试演可勾选武学并清空，门槛随当前状态重新检查', () => {
  render(<DirectedPlaytest pack={pack} request={{ id: 'invitation', serial: 1 }} onOpenEvent={() => {}} />)
  const start = screen.getByRole('button', { name: '从这里开始试演' }) as HTMLButtonElement
  expect(start.disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: art.name }))
  expect(start.disabled).toBe(false)
  fireEvent.click(start)
  expect(screen.getByRole('heading', { name: '松间问剑' })).toBeTruthy()
  expect(within(screen.getByRole('region', { name: '临时人生试演' })).getByText(art.name)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '清空临时状态' }))
  expect(start.disabled).toBe(true)
})

it('播放器显示已学武学和结算反馈，读档能恢复，失去后随之移除', () => {
  expect(saveProject(pack)).toBe(true)
  const view = render(<PlayerApp />)
  const status = () => within(screen.getByRole('region', { name: '已掌握的武学' }))
  fireEvent.click(screen.getByRole('button', { name: '开始新生' }))
  expect(status().getByText('尚未掌握')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /认真学剑/ }))
  expect(status().getByText(art.name)).toBeTruthy()
  expect(screen.getByText(`学会武学「${art.name}」`)).toBeTruthy()
  view.unmount()
  render(<PlayerApp />)
  fireEvent.click(screen.getByRole('button', { name: '继续前缘' }))
  expect(status().getByText(art.name)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /封存所学/ }))
  expect(status().getByText('尚未掌握')).toBeTruthy()
  expect(screen.getByText(`失去武学「${art.name}」`)).toBeTruthy()
})

it('创作者为一门武学编入两招，各自保留冷却、属性加成、状态与特效', () => {
  let last: ContentPack = structuredClone(pack)
  function Form() {
    const [draft, setDraft] = useState(last)
    return <MartialArtsEditor pack={draft} onChange={patch=>{last={...draft,...patch};setDraft(last)}} onOpenEvent={()=>{}}/>
  }
  render(<Form />)
  const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
  change('武学类别','internal')
  fireEvent.click(screen.getByText('+ 添加招式'))
  change('招式名称','回照'); change('冷却回合','3'); change('效果幅度（%）','65'); change('持续回合','2')
  fireEvent.click(screen.getByText('+ 添加招式'))
  change('招式名称','破云');change('基础伤害','17');change('属性倍率','0.8');change('冷却回合','1')
  change('招式效果','weaken');change('触发条件','hit');change('演出预设','impact')
  fireEvent.click(screen.getByText('试看演出'))
  expect(document.querySelector('.rx-cfx-impact')).not.toBeNull()
  const [a,b]=last.martialArts![0].moves!
  expect(last.martialArts![0].kind).toBe('internal')
  expect(a).toMatchObject({name:'回照',cd:3,status:{kind:'guard',value:65,duration:2,trigger:'cast'}})
  expect(b).toMatchObject({name:'破云',id:expect.not.stringMatching(a.id),base:17,attr:'wugong',scale:.8,cd:1,vfx:'impact',status:{kind:'weaken',trigger:'hit'}})
  expect(validatePackShape(last)).toBe(true)
})

it('敌人可以直接引用人物图：专属优先，缺图回退，换性别不改引用，旧战斗升级保留分支', async () => {
  const pic='data:image/png;base64,AAAA', unique='data:image/webp;base64,BBBB', scene='data:image/png;base64,CCCC'
  const npc={id:'npc',name:'试剑人',bio:'',subtitle:'',memories:[],portrait:pic}
  const sample:ContentPack={...structuredClone(pack),characters:[npc]}
  let last:BattleDef={name:'对手',attrs:{},martialArts:[],win:[{op:'triggerEvent',eventId:'walk'}],lose:[],characterId:'npc',portrait:unique,background:scene}
  function Form(){
    const [b,set]=useState(last)
    return <BattleEditor pack={sample} battle={b} onChange={next=>{if(next){last=next;set(next)}}}/>
  }
  render(<Form/>)
  fireEvent.click(screen.getByText('升级为招式战斗'))
  const img=(cl:string)=>document.querySelector(cl)?.getAttribute('src')
  expect(img('.battle-stage-back')).toBe(scene)
  expect(img('.battle-stage-actor')).toBe(unique)
  fireEvent.click(screen.getByText('移除专属立绘'));expect(img('.battle-stage-actor')).toBe(pic)
  fireEvent.change(screen.getByLabelText('默认敌人形象'),{target:{value:'female'}})
  expect(last.portrait).toBeUndefined();expect(last.characterId).toBe('npc');expect(img('.battle-stage-actor')).toBe(pic)
  fireEvent.change(screen.getByLabelText('引用已导入的人物立绘'),{target:{value:''}})
  expect(img('.battle-stage-actor')).toBe(expectedBattleWoman);expect(last.characterId).toBeUndefined()
  fireEvent.click(screen.getByText('还原通用场景'));expect(img('.battle-stage-back')).toBe(expectedBattleArena)
  fireEvent.change(screen.getByLabelText('导入战斗场景'),{target:{files:[new File(['not an image'],'fail.txt',{type:'text/plain'})]}})
  expect(await screen.findByRole('alert')).toHaveProperty('textContent',expect.stringContaining('请选择'))
  expect(last).toMatchObject({interactive:true,gender:'female',win:[{op:'triggerEvent',eventId:'walk'}]})
})

it('读取图片期间改名不会回滚编辑；转到别的事件后不再写入旧图', async () => {
  const scene='data:image/png;base64,CCCC'
  let base:BattleDef={interactive:true,name:'原名',attrs:{},martialArts:[],win:[],lose:[]}
  let finish!:(value:string)=>void
  const load=vi.spyOn(media,'readImage').mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
  function Form({id}:{id:string}) {
    const [b,set]=useState(base)
    return <BattleEditor key={id} pack={pack} battle={b} onChange={next=>{if(next){base=next;set(next)}}}/>
  }
  const view=render(<Form id="a"/>)
  const upload=(label:string)=>fireEvent.change(screen.getByLabelText(label),{target:{files:[new File(['fixture'],'fixture.png',{type:'image/png'})]}})
  upload('导入战斗场景')
  fireEvent.change(screen.getByLabelText('对手姓名'),{target:{value:'新名'}})
  await act(async()=>finish(scene))
  expect(base).toMatchObject({name:'新名',background:scene})
  upload('导入本场专属立绘')
  view.rerender(<Form id="b"/>)
  await act(async()=>finish(scene))
  expect(base.portrait).toBeUndefined()
  expect(load).toHaveBeenCalledTimes(2)
})
