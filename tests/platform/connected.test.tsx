// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import { cleanup, screen, render, fireEvent, waitFor } from '@testing-library/react'
import { provider } from '../../src/instance/service'
import { LegacyEditor as Editor } from '../../src/editor/App'
import { loadCheckpoint, SYNC_KEY } from '../../src/editor/sync/client'
import { mechanicsPack } from '../fixtures/mechanics'
import { workshop } from '../../src/instance/settings'
const fake = vi.hoisted(() => {
  let connected = false
  const rpc = vi.fn(async () => ({ data: { revision: 2, packText: JSON.stringify(mechanicsPack) } }))
  const signInWithPassword = vi.fn(async () => { connected = true; return {} })
  const auth = () => ({
    getSession: async () => ({ data: { user: connected ? { id: 'reader' } : null } }),
    signInWithPassword,
    signOut: async () => { connected = false; return {} },
  })
  const load = vi.fn(async () => ({ default: { init: () => ({ auth, rdb: () => ({ rpc }) }) } }))
  return { rpc, signInWithPassword, load }
})
vi.mock('virtual:configured-sync', () => ({ target: { envId: 'example-qa0001', region: 'ap-shanghai' }, load: fake.load, reason: '' }))
afterEach(() => { cleanup(); localStorage.clear() })

it('部署者自建环境：只在主动打开时登录；不保存密码，不复用另一个环境的检查点', async () => {
  localStorage.setItem(workshop.project, JSON.stringify(mechanicsPack))
  localStorage.setItem(SYNC_KEY, JSON.stringify({ session: { mode: 'cloud', token: '', serviceId: 'other', deviceId: 'qa', ownerUid: 'reader' }, base: null }))
  expect(loadCheckpoint()).toBeNull()
  render(<Editor />)
  expect(fake.load).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '云端同步' }))
  fireEvent.change(await screen.findByLabelText('创作账号'), { target: { value: ' reader ' } })
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'sample-input' } })
  fireEvent.click(screen.getByRole('button', { name: '登录并核对稿件' }))
  await waitFor(() => expect(loadCheckpoint()?.base?.revision).toBe(2))
  expect(loadCheckpoint()?.session.serviceId).toBe(provider?.serviceId('reader'))
  expect(fake.rpc).toHaveBeenCalledTimes(2)
  expect(fake.signInWithPassword).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(SYNC_KEY)).not.toContain('sample-input')
  fireEvent.click(await screen.findByRole('button', { name: '退出创作账号' }))
  await waitFor(() => expect(loadCheckpoint()).toBeNull())
})
