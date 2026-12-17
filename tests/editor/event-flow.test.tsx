// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { LifeEngine, lint, type ContentPack, type Effect } from '../../src/core'
import { inspectEvent } from '../../src/core/inspect'
import { nextInteractive } from '../../src/player/portable/progress'
import { EventForm } from '../../src/editor/components/EventForm'

afterEach(cleanup)
const go = (eventId: string): Effect => ({ op: 'triggerEvent', eventId })
function fixture(): ContentPack {
  return {
    schemaVersion: 1, packId: 'flow', title: '夜雨', startAge: 13, maxAge: 14, attrs: [], endings: [],
    events: [
      { id: 'fire', kind: 'chapter', title: '夜火', text: '一人掠过。', tags: [], weight: 0, priority: 100, once: true,
        choices: [{ id: 'stay', text: '留下', effects: [] }, { id: 'go', text: '追上去', effects: [go('rescue')] }],
        children: ['rescue', 'morning'] },
      { id: 'rescue', kind: 'chain', title: '救人', text: '追上了。', tags: [], weight: 0 },
      { id: 'morning', kind: 'chain', title: '次日', text: '天亮了。', tags: [], weight: 0 },
    ],
  }
}
function Draft({ initial, index = 0 }: { initial: ContentPack; index?: number }) {
  const [pack, update] = useState(initial)
  const event = pack.events[index]
  return <EventForm event={event} pack={pack} issues={lint(pack).filter(i => i.eventId === event.id)}
    onChange={patch => update({ ...pack, events: pack.events.map(e => e === event ? { ...e, ...patch } : e) })}
    onDelete={() => {}} onDuplicate={() => {}} onClose={() => {}} />
}

it('同一结算只进入一次，先走选项再接共同后续', () => {
  const life = new LifeEngine(fixture(), 3)
  nextInteractive(life)
  life.choose('go')
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'rescue' } })
  life.advanceCurrent()
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'morning' } })
})

it('高优先级的链式只按引出进入，试演和正式流程都尊重只发生一次', () => {
  const pack = fixture()
  const next = pack.events[1]
  next.priority = 150
  next.once = true
  pack.events[2].children = ['rescue']
  const life = new LifeEngine(pack, 1)
  expect(nextInteractive(life)).toMatchObject({ event: { id: 'fire' } })
  life.choose('go')
  nextInteractive(life)
  life.advanceCurrent()
  nextInteractive(life)
  life.advanceCurrent()
  expect(nextInteractive(life).type).toBe('end')
  expect(inspectEvent(next, life.state, pack).some(row => row.status === 'fail')).toBe(true)
  expect(LifeEngine.forTrial(pack, 1, life.state).openTrialEvent(next.id)).toBeNull()
})

it('只移除重复的共同后续，保留选项连线；其他选项也可独立指向同一事件', () => {
  render(<Draft initial={fixture()} />)
  const map = within(screen.getByRole('region', { name: '剧情去向' }))
  expect(map.getAllByText('救人')).toHaveLength(2)
  fireEvent.click(map.getByText('从共同后续移除'))
  expect(map.getAllByText('救人')).toHaveLength(1)
  expect(screen.queryByText(/同次只触发一次/)).toBeNull()
  fireEvent.click(screen.getAllByText('+ 添加后续')[0])
  const picker = screen.getByLabelText('分支后续')
  expect(within(picker).queryByText('夜火')).toBeNull()
  fireEvent.change(picker, { target: { value: 'rescue' } })
  expect(map.getAllByText('救人')).toHaveLength(2)
  expect(screen.queryByText(/同次只触发一次/)).toBeNull()
})

it('共同后续可排序，列表同步更新', () => {
  render(<Draft initial={fixture()} />)
  fireEvent.click(screen.getByText(/已安排 2 个后续/))
  fireEvent.click(screen.getByLabelText('上移次日'))
  expect((screen.getByLabelText('上移次日') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/1.*次日/)).toBeTruthy()
})

it('识别战败中嵌套条件指向的随机事件，改为链式保留条件和正文', () => {
  const pack = fixture()
  delete pack.events[0].children
  pack.events[0].choices![0].battle = { name: '夜客', attrs: {}, martialArts: [], win: [],
    lose: [{ op: 'branch', when: { chance: 1 }, then: [go('morning')] }] }
  Object.assign(pack.events[2], { kind: 'random', weight: 10, requires: { chance: 1 } })
  render(<Draft initial={pack} index={2} />)
  fireEvent.click(screen.getByText('改为链式事件，仅由上文引出'))
  expect((screen.getByLabelText('触发方式') as HTMLSelectElement).value).toBe('chain')
  expect((screen.getByLabelText('引出时检查触发条件') as HTMLInputElement).checked).toBe(true)
  expect(screen.getByDisplayValue('天亮了。')).toBeTruthy()
  expect(screen.queryByText('权重')).toBeNull()
})
