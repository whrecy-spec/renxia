// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Home } from '../../src/app/Home'
import { LegacyPlayer as Player } from '../../src/app/Player'
import { projectKey } from '../../src/content/preview'
import { mechanicsPack } from '../fixtures/mechanics'

const slot = vi.hoisted(() => ({ featured: null as unknown }))
vi.mock('../../src/app/featured', () => ({ get featured() { return slot.featured } }))
afterEach(() => { cleanup(); localStorage.clear(); slot.featured = null })

describe('首页与游玩入口', () => {
  it('默认只有可用的编辑和导入选项，主打作品仅显示暂未上线', () => {
    localStorage.setItem(projectKey, JSON.stringify({ ...mechanicsPack, title: 'PRIVATE_MARK' }))
    render(<Home />)
    expect(screen.getByText('暂未上线')).toBeTruthy()
    expect(screen.queryByText('PRIVATE_MARK')).toBeNull()
    expect(screen.getByRole('link', { name: /自己创作/ }).getAttribute('href')).toContain('editor')
    expect(screen.getByRole('link', { name: /导入游玩/ }).getAttribute('href')).toContain('player')
    expect(screen.queryByRole('link', { name: '开始游玩' })).toBeNull()
  })
  it('预留入口只使用显式提供的作品，可以直接播放，不读取本地草稿', () => {
    localStorage.setItem(projectKey, 'bad-draft')
    slot.featured = { title: '试阅', description: '主打作品', pack: mechanicsPack }
    const home = render(<Home />)
    expect(screen.getByRole('link', { name: '开始游玩' }).getAttribute('href')).toContain('#featured')
    home.unmount()
    render(<Player mode="featured" />)
    expect(screen.getByText('开始新生')).toBeTruthy()
    expect(localStorage.getItem(projectKey)).toBe('bad-draft')
    expect(localStorage.getItem('shanhai-editor-recovery-v1')).toBeNull()
  })
  it('缺少主打包时，直接进入主打链接也不会暴露本机作品', () => {
    localStorage.setItem(projectKey, JSON.stringify(mechanicsPack))
    render(<Player mode="featured" />)
    expect(screen.getByRole('alert').textContent).toContain('暂未上线')
    expect(screen.queryByText('开始新生')).toBeNull()
  })
  it('导入游玩与预览分离，损坏的预览不会自动修改恢复区', () => {
    localStorage.setItem(projectKey, 'bad-draft')
    const gate = render(<Player mode="player" />)
    expect(screen.getByLabelText('选择作品文件')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    gate.unmount()
    render(<Player mode="preview" />)
    expect(screen.getByRole('alert').textContent).toContain('恢复')
    expect(localStorage.getItem('shanhai-editor-recovery-v1')).toBeNull()
  })
})
