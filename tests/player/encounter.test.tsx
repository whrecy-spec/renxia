// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { authoringFixture } from '../fixtures/characters'
import { LifeEngine } from '../../src/core'
import { saveProject, validatePackShape } from '../../src/editor/store'
import { PortraitEditor } from '../../src/editor/components/PortraitEditor'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'

const createStory = () => {
  const p = structuredClone(authoringFixture)
  const lin = p.characters![0]
  lin.name = '苏槐'
  lin.portrait = 'data:image/png;base64,AAAA'
  lin.subtitle = '测试旅人'
  return p
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })
function click(name: string) { fireEvent.click(screen.getByRole('button', { name })) }

it('同一事件内多次相识只播放一次，续玩及重逢不重播，档案能回看', () => {
  saveProject(createStory())
  const first = render(<PlayerApp />)
  click('开始新生')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('出手相助')
  const stage = within(screen.getByRole('dialog', { name: '初识 · 苏槐' }))
  expect(stage.getByText('测试旅人')).toBeTruthy()
  expect(stage.getByAltText('苏槐立绘').getAttribute('src')).toContain('data:image/png')
  expect(stage.queryByText('未说出的秘密')).toBeNull()
  click('跳过出场，继续剧情')
  expect(screen.queryByRole('dialog')).toBeNull()
  first.unmount()
  render(<PlayerApp />)
  click('继续前缘')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('共叙旧事')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByText('江湖故人'))
  click('回看初识')
  click('关闭出场预览')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('只增加情分也能触发，相识多人按顺序展示，立绘加载后自动收起', () => {
  vi.useFakeTimers()
  const pack = createStory()
  pack.events[0].characters = ['stranger']
  pack.events[0].choices![0].effects = [{ op: 'addRelation', npc: 'lin', value: 50 }]
  saveProject(pack)
  render(<PlayerApp />)
  click('开始新生')
  click('出手相助')
  expect(screen.getByRole('dialog', { name: '初识 · 未识之人' })).toBeTruthy()
  click('下一位故人')
  const scene = within(screen.getByRole('dialog', { name: '初识 · 苏槐' }))
  fireEvent.load(scene.getByAltText('苏槐立绘'))
  act(() => vi.advanceTimersByTime(4200))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('试演识别既有关系，关闭动效仍保留人物和记忆', () => {
  const pack = createStory()
  const base = new LifeEngine(pack, 1).state
  base.relations.lin = 5
  const trial = LifeEngine.forTrial(pack, 1, base)
  trial.openTrialEvent('meet')
  expect(trial.choose('help')?.firstMet).toBeUndefined()
  pack.characters![0].entrance = false
  saveProject(pack)
  render(<PlayerApp />)
  click('开始新生')
  click('出手相助')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('江湖故人')).toBeTruthy()
})

it('编辑器可预览与切换，禁止外链立绘', () => {
  const p = createStory()
  const person = p.characters![0]
  const patch = vi.fn()
  render(<PortraitEditor person={person} patch={patch} />)
  click('预览出场')
  expect(screen.getByRole('dialog', { name: '初识 · 苏槐' })).toBeTruthy()
  click('关闭出场预览')
  fireEvent.click(screen.getByRole('checkbox', { name: '首次结识时播放动效' }))
  expect(patch).toHaveBeenCalledWith({ entrance: false })
  person.portrait = 'https://example.com/portrait.png'
  expect(validatePackShape(p)).toBe(false)
  person.portrait = 'data:image/webp;base64,AAAA'
  expect(validatePackShape(p)).toBe(true)
})
