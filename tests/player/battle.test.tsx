// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { duel, LifeEngine, lint, type BattleDef, type ContentPack } from '../../src/core'
import { mechanicsPack } from '../fixtures/mechanics'
import { BattleEditor } from '../../src/editor/components/BattleEditor'
import { loadProject, saveProject, validatePackShape } from '../../src/editor/store'
import { findEventReferences } from '../../src/editor/references'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'

const battle: BattleDef = {
  name: '云客', attrs: { wugong: 25, genggu: 36 }, martialArts: ['yun'],
  win: [{ op: 'triggerEvent', eventId: 'tea' }],
  lose: [{ op: 'addAttr', attr: 'wugong', value: 2 }, { op: 'triggerEvent', eventId: 'train' }],
}
const pack: ContentPack = {
  schemaVersion: 1, packId: 'duel', title: '山中', startAge: 18, maxAge: 50,
  attrs: mechanicsPack.attrs, martialArts: mechanicsPack.martialArts, endings: [],
  events: [
    { id: 'meet', kind: 'chapter', title: '山门', text: '请赐教。', priority: 100, once: true, tags: [], weight: 0,
      choices: [{ id: 'fight', text: '切磋', effects: [], battle }] },
    { id: 'tea', kind: 'chain', title: '论茶', text: '山泉入盏。', tags: [], weight: 0 },
    { id: 'train', kind: 'chain', title: '再练三年', text: '重整旗鼓。', tags: [], weight: 0 },
  ],
}
beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('成长改变胜负，最后一击不会遭反击，胜负只结算一次', () => {
  const life = new LifeEngine(pack, 1)
  life.nextStep()
  life.nextStep()
  expect(duel(pack, life.state, battle).won).toBe(false)
  life.state.attrs.wugong = 100
  life.state.martialArts = ['song', 'song']
  const result = duel(pack, life.state, battle)
  expect(result.hero.bonus).toBe(3)
  expect(result.rounds[0].heroMove).toBe('松风剑法')
  expect(result.rounds.at(-1)).toMatchObject({ right: 0, taken: 0 })
  expect(life.choose('fight')?.logs).toContain(result.summary)
  expect(life.choose('fight')).toBeNull()
  expect(life.nextStep()).toMatchObject({ event: { id: 'tea' } })
})

it('六回合平局玩家胜', () => {
  const state = new LifeEngine(pack, 1).state
  state.attrs = { genggu: 100 }
  const result = duel(pack, state, { ...battle, attrs: state.attrs, martialArts: [] })
  expect(result.rounds).toHaveLength(6)
  expect(result.won).toBe(true)
})

it.each([true, false])('战败继续，读档恢复相同结果，快速结算 %s', fast => {
  saveProject(pack)
  const view = render(<PlayerApp />)
  const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  click(/开始新生/)
  click(/切磋/)
  if (fast) click(/快速结算/)
  else {
    click(/出招/)
    expect(screen.getByText(/以「流云掌」还招/)).toBeTruthy()
    while (screen.queryByRole('button', { name: '下一回合' })) click(/下一回合/)
  }
  expect(screen.getByText(/惜败/)).toBeTruthy()
  click(/收招/)
  expect(screen.getByRole('heading', { name: '再练三年' })).toBeTruthy()
  view.unmount()
  render(<PlayerApp />)
  click(/继续前缘/)
  expect(screen.getByRole('heading', { name: '再练三年' })).toBeTruthy()
  expect(screen.getAllByText(/武功\+2/).length).toBeGreaterThan(0)
})

it('对手与两条分支可保存，校验缺失引用', () => {
  function Form() {
    const [value, update] = useState<BattleDef>()
    return <><BattleEditor pack={pack} battle={value} onChange={update} />
      <button onClick={() => {
        const draft = structuredClone(pack)
        draft.events[0].choices![0].battle = value
        saveProject(draft)
      }}>保存</button></>
  }
  render(<Form />)
  fireEvent.click(screen.getByText('+ 添加战斗'))
  fireEvent.change(screen.getByLabelText('对手姓名'), { target: { value: '青衣客' } })
  fireEvent.click(screen.getByLabelText('流云掌'))
  for (const select of screen.getAllByLabelText('添加效果')) fireEvent.change(select, { target: { value: 'triggerEvent' } })
  fireEvent.click(screen.getByText('保存'))
  const saved = loadProject().pack
  expect(validatePackShape(saved)).toBe(true)
  expect(saved.events[0].choices![0].battle).toMatchObject({ name: '青衣客', martialArts: ['yun'], win: [{ op: 'triggerEvent' }], lose: [{ op: 'triggerEvent' }] })
  expect(findEventReferences(pack, ['train'])).toHaveLength(1)
  expect(lint({ ...pack, martialArts: [] }).some(i => i.code === 'martial_art_ref')).toBe(true)
})
