// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'
import { mechanicsPack } from '../fixtures/mechanics'
import { contentHash, contentKey, progressKey, type Progress } from '../../src/player/portable/progress'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(mechanicsPack))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.spyOn(Math, 'random').mockReturnValue(.321)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
const saved = () => JSON.parse(localStorage.getItem(progressKey(mechanicsPack))!) as Progress

it('同一条命重来保留玩家选择与重抽结果，新生选出身期间不覆盖旧进度', () => {
  const { container } = render(<PlayerApp />)
  fireEvent.click(screen.getByText('开始新生'))
  fireEvent.click(container.querySelectorAll<HTMLButtonElement>('.origin-card')[1])
  fireEvent.click(screen.getByText('重抽（剩 1 次）'))
  fireEvent.click(screen.getByText('入江湖 →'))
  const original = saved()
  for (let i = 0; i < 160 && !screen.queryByText('同一条命重来'); i++) {
    const action = container.querySelector<HTMLButtonElement>('.choice, .duel-actions .primary') ?? screen.queryByText('继续 →')
    expect(action).toBeTruthy()
    fireEvent.click(action!)
  }
  fireEvent.click(screen.getByText('同一条命重来'))
  expect(saved().originId).toBe(original.originId)
  expect(saved().talentIds).toEqual(original.talentIds)
  expect(saved().seed).toBe(original.seed)
  for (let i = 0; i < 160 && !screen.queryByText('再来一生'); i++) {
    fireEvent.click((container.querySelector<HTMLButtonElement>('.choice, .duel-actions .primary') ?? screen.getByText('继续 →'))!)
  }
  const before = localStorage.getItem(progressKey(mechanicsPack))
  fireEvent.click(screen.getByText('再来一生'))
  expect(screen.getByText('选择出身')).toBeTruthy()
  expect(localStorage.getItem(progressKey(mechanicsPack))).toBe(before)
})

it('首个事件尚未选择也可以续接；读档后仍能回看上一念', () => {
  localStorage.setItem(progressKey(mechanicsPack), JSON.stringify({ seed: 17, ops: [], contentKey: contentKey(mechanicsPack), contentHash: contentHash(mechanicsPack), originId: mechanicsPack.origins![0].id, talentIds: [] }))
  const first = render(<PlayerApp />)
  fireEvent.click(screen.getByText('继续前缘'))
  const action = first.container.querySelector<HTMLButtonElement>('.choice, .duel-actions .primary') ?? screen.getByText('继续 →')
  fireEvent.click(action)
  const lastResolve = first.container.querySelector('.last-resolve')!.textContent
  first.unmount()
  const second = render(<PlayerApp />)
  fireEvent.click(screen.getByText('继续前缘'))
  expect(second.container.querySelector('.last-resolve')!.textContent).toBe(lastResolve)
  fireEvent.click(screen.getByText('回看往事'))
  expect(second.container.querySelector('.log-mini .log-text')?.textContent).toBeTruthy()
})
