// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LegacyEditor as App } from '../../src/editor/App'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.removeItem('shanhai-editor-project-v1')
})

describe('开局页交互', () => {
  it('点击「开局」后显示开局参数内容（不是空白）', () => {
    render(<App />)
    fireEvent.click(screen.getByText('开局'))
    expect(screen.getByRole('button', { name: '开局参数' })).toBeTruthy()
    const label = screen.getByText('展示几个出身供玩家选择（0 = 不选出身）')
    const block = label.closest('.section') as HTMLElement
    expect(block).toBeTruthy()
    expect(block.style.display).not.toBe('none')
  })

  it('点击子标签「出身库 / 天赋库」能切换内容', () => {
    render(<App />)
    fireEvent.click(screen.getByText('开局'))

    fireEvent.click(screen.getByRole('button', { name: '出身库' }))
    const originTitle = screen.getByText(/出身库（\d+）/)
    expect((originTitle.closest('.section') as HTMLElement).style.display).not.toBe('none')

    fireEvent.click(screen.getByRole('button', { name: '天赋库' }))
    const talentTitle = screen.getByText(/天赋库（\d+）/)
    expect((talentTitle.closest('.section') as HTMLElement).style.display).not.toBe('none')
  })

})
