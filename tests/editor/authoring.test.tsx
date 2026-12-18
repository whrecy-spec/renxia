// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { authoringFixture } from '../fixtures/characters'
import type { ContentPack } from '../../src/core'
import { LegacyEditor as App } from '../../src/editor/App'
import { DirectedPlaytest } from '../../src/editor/components/DirectedPlaytest'

const KEY = 'shanhai-editor-project-v1'
beforeEach(() => { localStorage.clear(); localStorage.setItem(KEY, JSON.stringify(authoringFixture)); vi.spyOn(window, 'confirm').mockReturnValue(true) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })
const saved = (): ContentPack => { fireEvent(window, new Event('pagehide')); return JSON.parse(localStorage.getItem(KEY)!) }

it('剧情线编入、重排、右侧编辑和删除章节可撤销且保存', () => {
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '剧情线' }))
  fireEvent.click(screen.getByRole('button', { name: /故人重逢\s*2/ }))
  fireEvent.click(screen.getByRole('button', { name: '＋ 添加事件' }))
  fireEvent.click(screen.getByRole('button', { name: '编入已有事件' }))
  fireEvent.change(screen.getByRole('combobox', { name: '编入已有事件' }), { target: { value: 'gated' } })
  fireEvent.change(screen.getByRole('combobox', { name: '编入章节' }), { target: { value: 'first' } })
  fireEvent.click(screen.getByRole('button', { name: '放到画布' }))
  expect(saved().events[2].story).toMatchObject({ lineId: 'old_friend', chapterId: 'first' })
  fireEvent.click(screen.getByRole('button', { name: '章节管理' }))
  fireEvent.click(screen.getByRole('button', { name: '上移 山门来信' }))
  const data = saved()
  expect(data.events[2].story!.order!).toBeLessThan(data.events[0].story!.order!)
  fireEvent.click(screen.getByRole('button', { name: '山门来信 ↗' }))
  expect(container.querySelector('.detail')).toBeTruthy()
  expect(screen.getByRole('button', { name: '收起管理' })).toBeTruthy()
  fireEvent.click(within(container.querySelector('.detail') as HTMLElement).getByRole('button', { name: '关闭' }))
  fireEvent.click(screen.getByRole('button', { name: '移除章节 初逢' }))
  expect(saved().events[2].story!.chapterId).toBeUndefined()
  fireEvent.click(screen.getByRole('button', { name: /^撤销/ }))
  expect(saved().events[2].story!.chapterId).toBe('first')
})

it('移除整条剧情线只移除编排信息，内容和触发效果原样保留', () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '剧情线' }))
  fireEvent.click(screen.getByRole('button', { name: /故人重逢\s*2/ }))
  fireEvent.click(screen.getByRole('button', { name: '章节管理' }))
  fireEvent.click(screen.getByRole('button', { name: '移除剧情线' }))
  const data = saved()
  expect(data.storylines).toHaveLength(0)
  expect(data.events).toHaveLength(3)
  expect(data.events[0].story).toBeUndefined()
  expect(data.events[0].choices).toEqual(authoringFixture.events[0].choices)
})

it('旧人物建档沿用编号，改名不破坏引用，使用中的记忆不能误删', () => {
  const legacy = structuredClone(authoringFixture)
  legacy.events[2].effects = [{ op: 'addRelation', npc: '师父', value: 5 }]
  localStorage.setItem(KEY, JSON.stringify(legacy))
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '人物档案' }))
  fireEvent.click(screen.getByRole('button', { name: '为「师父」建档 ＋' }))
  fireEvent.change(screen.getByRole('textbox', { name: '人物姓名' }), { target: { value: '沈先生' } })
  expect(saved().characters?.find((c) => c.id === '师父')?.name).toBe('沈先生')
  expect(saved().events[2].effects).toEqual(legacy.events[2].effects)
  expect((screen.getByRole('button', { name: '删除人物档案' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /林照.*青云门弟子/ }))
  const memory = screen.getByDisplayValue('雨夜援手').closest('.memory-editor') as HTMLElement
  expect((within(memory).getByRole('button', { name: '删除记忆' }) as HTMLButtonElement).disabled).toBe(true)
})

it('人物记忆的新定义随自动保存和刷新完整恢复', () => {
  const view = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '人物档案' }))
  fireEvent.click(screen.getByRole('button', { name: '+ 添加记忆' }))
  fireEvent.change(screen.getByDisplayValue('新的共同经历'), { target: { value: '山盟未改' } })
  const draft = screen.getByDisplayValue('山盟未改').closest('.memory-editor') as HTMLElement
  fireEvent.change(within(draft).getByRole('textbox', { name: '记忆叙述' }), { target: { value: '一次约定，被彼此记住。' } })
  expect(saved().characters![0].memories.at(-1)?.text).toBe('一次约定，被彼此记住。')
  view.unmount(); render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '人物档案' }))
  expect(screen.getByDisplayValue('山盟未改')).toBeTruthy()
  expect(screen.getByDisplayValue('一次约定，被彼此记住。')).toBeTruthy()
})

it('从事件详情打开定点试演，选项记忆真实生效且不会写入项目或玩家进度', () => {
  localStorage.setItem('shanhai-player-progress-v1', '保留原进度')
  render(<App />)
  fireEvent.click(screen.getByRole('row', { name: '编辑事件「雨夜相逢」' }))
  fireEvent.click(screen.getByRole('button', { name: '定点试演' }))
  const baseline = JSON.stringify(saved())
  fireEvent.click(screen.getByRole('button', { name: '从这里开始试演' }))
  fireEvent.click(screen.getByRole('button', { name: '出手相助' }))
  expect(screen.getByText('记住：雨夜援手')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '沿着后续继续试演 →' }))
  fireEvent.click(screen.getByRole('button', { name: '共叙旧事' }))
  expect(screen.getByRole('heading', { name: '结局 · 故人如故' })).toBeTruthy()
  expect(JSON.stringify(saved())).toBe(baseline)
  expect(localStorage.getItem('shanhai-player-progress-v1')).toBe('保留原进度')
})

it('指定属性、物品与记忆后可进入原本受阻的事件；更改输入清除旧试演', () => {
  render(<DirectedPlaytest pack={authoringFixture} request={{ id: 'gated', serial: 1 }} onOpenEvent={() => {}} />)
  const start = () => screen.getByRole('button', { name: '从这里开始试演' }) as HTMLButtonElement
  expect(start().disabled).toBe(true)
  fireEvent.change(screen.getByRole('spinbutton', { name: '试演武功' }), { target: { value: '40' } })
  fireEvent.click(screen.getByText('物品与人物关系', { exact: true }))
  fireEvent.change(screen.getByRole('spinbutton', { name: '试演物品 青云令' }), { target: { value: '1' } })
  fireEvent.click(screen.getByText('共同记忆与成就', { exact: true }))
  fireEvent.click(screen.getByRole('checkbox', { name: '林照 · 雨夜援手' }))
  expect(start().disabled).toBe(false)
  fireEvent.click(start())
  expect(screen.getByRole('region', { name: '临时人生试演' })).toBeTruthy()
  fireEvent.change(screen.getByRole('spinbutton', { name: '试演年龄' }), { target: { value: '20' } })
  expect(start().disabled).toBe(true)
  expect(screen.queryByRole('region', { name: '临时人生试演' })).toBeNull()
})




it('导图中折叠、查找不改稿件，续写选项和连线可一起撤销', () => {
  render(<App />)
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  click('剧情线')
  const canvas = within(screen.getByLabelText('可拖动的剧情画布'))
  click('收起 雨夜相逢')
  expect(canvas.queryByText('故人回望')).toBeNull()
  const search = screen.getByLabelText('查找导图节点')
  fireEvent.change(search, { target: { value: '故人回望' } })
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(canvas.getByText('故人回望')).toBeTruthy()
  const before = saved().events
  click(/就此别过.*续写此选项/)
  fireEvent.change(screen.getByLabelText('后续标题'), { target: { value: '山中夜雨' } })
  click('创建并编辑')
  const events = saved().events
  expect(events[3]).toMatchObject({ title: '山中夜雨', kind: 'chain', story: { lineId: 'old_friend', chapterId: 'first' } })
  expect(events[0].choices![1].effects).toEqual([{ op: 'triggerEvent', eventId: events[3].id }])
  expect(events[0].choices![0]).toEqual(before[0].choices![0])
  click(/^撤销/)
  expect(saved().events).toEqual(before)
})

it('双击空白处新建事件并在重新打开后恢复位置，自动排列不改变稿件', () => {
  const app = render(<App />)
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('剧情线')
  fireEvent.doubleClick(screen.getByLabelText('可拖动的剧情画布'), { clientX: 1350, clientY: 675 })
  fireEvent.change(screen.getByLabelText('事件类型'), {target:{value:'chain'}})
  fireEvent.change(screen.getByLabelText('编入章节'), {target:{value:'return'}})
  click('创建并编辑')
  const data = saved()
  expect(data.events[3]).toMatchObject({kind:'chain',story:{lineId:'old_friend',chapterId:'return'}})
  const card = () => screen.getByRole('button', {name:'编辑事件「新后续事件」'}).closest<HTMLElement>('[data-map-key]')!
  expect(card().style.left).toBe('1402px')
  app.unmount()
  render(<App />)
  click('剧情线')
  expect(card().style.left).toBe('1402px')
  click('自动排列')
  expect(card().style.left).not.toBe('1402px')
  expect(saved().events).toEqual(data.events)
})
