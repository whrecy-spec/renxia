// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import { cleanup, screen, render, fireEvent } from '@testing-library/react'
import { LegacyEditor as Editor } from '../../src/editor/App'
import { cloudIdentity, cloudSignIn, cloudSession } from '../../src/editor/cloud/client'
import { loadCheckpoint, SYNC_KEY } from '../../src/editor/sync/client'

vi.mock('virtual:configured-sync', () => ({ target: null, load: null, reason: '未配置云端' }))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

it('已停用时拒绝残留的云检查点，原样保留，不复用为局域网登录', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const prior = JSON.stringify({ session: { mode: 'cloud', token: '', serviceId: 'old', deviceId: 'qa', ownerUid: 'me' }, base: null })
  localStorage.setItem(SYNC_KEY, prior)
  expect(loadCheckpoint()).toBeNull()
  expect(localStorage.getItem(SYNC_KEY)).toBe(prior)
  await expect(cloudIdentity()).rejects.toMatchObject({ status: 503 })
  await expect(cloudSignIn('a', 'b')).rejects.toMatchObject({ status: 503 })
  expect(() => cloudSession({ uid: 'x', username: 'me' }, 'qa')).toThrow('未配置云端')
  expect(request).not.toHaveBeenCalled()
})
it('无配置仍可创作；帮助区解释状态，不显示云端登录', () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  render(<Editor />)
  expect(screen.getByRole('button', { name: '新建作品' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: '云端同步' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /帮助/ }))
  expect(screen.getByText('未配置云端')).toBeTruthy()
  expect(request).not.toHaveBeenCalled()
})
