// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { authoringFixture } from '../../fixtures/characters'
import type { ContentPack } from '../../../src/core/types'
import type { SyncDocument } from '../../../src/sync/protocol'
import App from '../../../src/editor/App'
import { SYNC_KEY } from '../../../src/editor/sync/client'
import { StrictMode } from 'react'

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/') })

it('已有本机稿首次连接遇到远端差异，比较并选择前不替换；选择时先保留本机备份', async () => {
  const local = structuredClone(authoringFixture)
  local.events[0].text = '电脑上正在写的正文'
  const remote = structuredClone(authoringFixture)
  remote.events[0].text = '手机上已保存的正文'
  localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(local))
  const calls: string[] = []
  const doc: SyncDocument = { pack: remote, revision: 4, deviceName: '手机', updatedAt: null }
  vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit = {}) => {
    const route = url.replace('/api/sync/', ''); calls.push(`${opts.method ?? 'GET'} ${route}`)
    let value: unknown
    if (route === 'info') value = { serviceId: 'test', computer: '电脑', localAdmin: true, urls: [] }
    else if (route === 'local-session') value = { token: 'token', serviceId: 'test', deviceId: 'desktop', name: '创作电脑' }
    else if (route === 'document') value = doc
    else if (route === 'backups') value = { id: 'backup' }
    return { ok: true, json: async () => value }
  }))
  const { container } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '手机同步' }))
  fireEvent.click(await screen.findByRole('button', { name: '以当前作品开启同步' }))
  await screen.findByRole('heading', { name: '两份都保留，再决定用哪一份' })
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('电脑上正在写的正文')).toBeTruthy()
  expect(within(dialog).getByText('手机上已保存的正文')).toBeTruthy()
  expect(JSON.parse(localStorage.getItem('shanhai-editor-project-v1')!).events[0].text).toBe(local.events[0].text)
  fireEvent.click(within(dialog).getByRole('button', { name: '备份两份，改用同步稿' }))
  await waitFor(() => expect(JSON.parse(localStorage.getItem('shanhai-editor-project-v1')!).events[0].text).toBe(remote.events[0].text))
  expect(calls).toContain('POST backups')
  expect(calls).not.toContain('PUT document')
  expect(container.querySelector('.sync-conflict-banner')).toBeNull()
})

it('扫码连接去掉地址中的密钥，连接成功不把干净的示例覆盖到同步稿', async () => {
  const timers = vi.spyOn(globalThis, 'setTimeout')
  window.history.replaceState(null, '', '/editor.html#pair=test-pair-secret')
  let document: SyncDocument = { pack: authoringFixture, revision: 3, deviceName: '创作电脑', updatedAt: null }
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit = {}) => {
    const route = url.replace('/api/sync/', ''); calls.push(`${opts.method ?? 'GET'} ${route}`)
    const value = route === 'info' ? { serviceId: 'test', computer: '电脑', localAdmin: false, urls: [] }
      : route === 'connect' ? { token: 'phone-token', deviceId: 'phone', serviceId: 'test', name: '手机' } : document
    return { ok: true, json: async () => value }
  }))
  render(<StrictMode><App /></StrictMode>)
  const oldSave = timers.mock.calls.find((call) => call[1] === 500)?.[0]
  expect(typeof oldSave).toBe('function')
  expect(window.location.hash).toBe('')
  expect(await screen.findByText('已读取扫码连接，可直接连接创作电脑。')).toBeTruthy()
  fireEvent.click(await screen.findByRole('button', { name: '连接创作电脑' }))
  await waitFor(() => expect(screen.getByText('稿件已同步')).toBeTruthy())
  // 模拟已经排队的旧保存任务晚于远端接收执行，不能把默认示例再写回。
  act(() => { if (typeof oldSave === 'function') oldSave() })
  expect(JSON.parse(localStorage.getItem('shanhai-editor-project-v1')!).packId).toBe(authoringFixture.packId)
  expect(JSON.parse(localStorage.getItem(SYNC_KEY)!).base.revision).toBe(3)
  expect(calls).not.toContain('PUT document')
})
