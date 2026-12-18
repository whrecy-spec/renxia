// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { authoringFixture } from '../fixtures/characters'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'

beforeEach(() => { localStorage.clear(); localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(authoringFixture)); vi.spyOn(window, 'scrollTo').mockImplementation(() => {}) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('人物相识、共同记忆和读档出现在玩家页面，未识人物、秘密及作者备注不泄露', () => {
  const view = render(<PlayerApp />)
  fireEvent.click(screen.getByRole('button', { name: '开始新生' }))
  expect(screen.queryByText('江湖故人')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '出手相助' }))
  expect(screen.getByText('记住「雨夜援手」')).toBeTruthy()
  fireEvent.click(screen.getByText('江湖故人'))
  expect(screen.getByText('救命之恩')).toBeTruthy()
  expect(screen.getByText('那年雨夜，你曾为他解围。')).toBeTruthy()
  expect(screen.queryByText('未说出的秘密')).toBeNull()
  expect(screen.queryByText('未识之人')).toBeNull()
  expect(screen.queryByText('作者私记，不向玩家展示。')).toBeNull()
  view.unmount(); render(<PlayerApp />)
  fireEvent.click(screen.getByRole('button', { name: '继续前缘' }))
  fireEvent.click(screen.getByText('江湖故人'))
  expect(screen.getByText('救命之恩')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '共叙旧事' }))
  expect(screen.getByText('故人如故', { selector: '.end-title' })).toBeTruthy()
  expect(screen.getByText('江湖故人')).toBeTruthy()
})

it('放下记忆后关系称谓不再展示，但人物与曾相逢记录保留', () => {
  render(<PlayerApp />)
  fireEvent.click(screen.getByRole('button', { name: '开始新生' }))
  fireEvent.click(screen.getByRole('button', { name: '出手相助' }))
  fireEvent.click(screen.getByRole('button', { name: '旧事不必再提' }))
  fireEvent.click(screen.getByText('江湖故人'))
  expect(screen.queryByText('救命之恩')).toBeNull()
  expect(screen.queryByText('那年雨夜，你曾为他解围。')).toBeNull()
  expect(screen.getByRole('heading', { name: '林照' })).toBeTruthy()
  expect(screen.getByText('与你相逢的 2 件往事')).toBeTruthy()
})

