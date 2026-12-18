// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { mechanicsPack } from '../fixtures/mechanics'
import { loadProject, projectWriter, saveProject } from '../../src/editor/store'
import { findEventReferences } from '../../src/editor/references'
import { LegacyEditor as App } from '../../src/editor/App'

const KEY = 'shanhai-editor-project-v1'
beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('稿件与引用安全', () => {
  it('读取存储被禁止时也返回可用界面', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    expect(loadProject().loadError).toContain('禁止读取')
    expect(loadProject().pack.events).toEqual([])
  })
  it('损坏原稿且恢复空间已满，仍保留原文供下载', () => {
    localStorage.setItem(KEY, '{bad')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    expect(loadProject().recoveryRaw).toBe('{bad')
  })
  it('读权限暂时丢失时，不把空白稿自动覆盖到已有主稿', () => {
    const raw = JSON.stringify(mechanicsPack)
    localStorage.setItem(KEY, raw)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => { throw new Error('denied') })
    const initial = loadProject()
    expect(projectWriter(initial)(initial.pack).ok).toBe(false)
    expect(localStorage.getItem(KEY)).toBe(raw)
  })
  it('配额不足导致主稿写入失败，主稿和原先的上一版都要保留；重试后能继续写', () => {
    const prev = JSON.stringify({ ...mechanicsPack, title: '上一版' })
    const current = JSON.stringify(mechanicsPack)
    const key = KEY + ':prev'
    localStorage.setItem(key, prev)
    localStorage.setItem(KEY, current)
    const write = projectWriter(loadProject())
    const original = Storage.prototype.setItem
    const stub = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, value) {
      if (k === KEY) throw new DOMException('full', 'QuotaExceededError')
      original.call(this, k, value)
    })
    const next = { ...mechanicsPack, title: '最后一笔' }
    expect(write(next)).toMatchObject({ ok: false, message: expect.stringContaining('空间不足') })
    expect(localStorage.getItem(KEY)).toBe(current)
    expect(localStorage.getItem(key)).toBe(prev)
    stub.mockRestore()
    expect(write(next).ok).toBe(true)
    expect(localStorage.getItem(KEY)).toBe(JSON.stringify(next))
    expect(localStorage.getItem(key)).toBe(current)
  })
  it('旧标签页退出时不得覆盖另一页已保存的版本', () => {
    saveProject(mechanicsPack)
    const fresh = projectWriter(loadProject())
    const stale = projectWriter(loadProject())
    const next = { ...mechanicsPack, title: '新的版本' }
    expect(fresh(next).ok).toBe(true)
    expect(stale(mechanicsPack)).toMatchObject({ ok: false, message: expect.stringContaining('别处更改') })
    expect(loadProject().pack.title).toBe(next.title)
    expect(fresh(mechanicsPack).ok).toBe(true)
  })
  it('保存时遇到浏览器配额不足，仍显示导出按钮且不误报已保存', () => {
    vi.useFakeTimers()
    saveProject(mechanicsPack)
    render(<App />)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    const row = screen.getByRole('row', { name: '编辑事件「测骨」' })
    fireEvent.click(row)
    const input = [...document.querySelectorAll<HTMLInputElement>('.detail input')].find(el => el.value === '测骨')!
    fireEvent.change(input, { target: { value: '新标题' } })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(screen.getByRole('alert').textContent).toContain('空间不足')
    expect(screen.getByRole('button', { name: '另存当前备份' })).toBeTruthy()
    expect(screen.getByText('保存失败！请立即导出备份')).toBeTruthy()
    expect(loadProject().pack.events[0].title).toBe('测骨')
  })
  it('大项目备份不截断 JSON', () => {
    const raw = JSON.stringify({ ...mechanicsPack, title: 'x'.repeat(5_000_100) })
    const writes = new Map<string, string>()
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(raw)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => { writes.set(key, value) })
    expect(saveProject(mechanicsPack)).toBe(true)
    expect(writes.get(`${KEY}:prev`)).toBe(raw)
    expect(() => JSON.parse(writes.get(`${KEY}:prev`)!)).not.toThrow()
  })
  it('写完标题立刻关页，保存最后一次输入而不等 500ms', () => {
    vi.useFakeTimers()
    saveProject(mechanicsPack)
    const { container } = render(<App />)
    fireEvent.click(screen.getByRole('row', { name: '编辑事件「测骨」' }))
    const title = [...container.querySelectorAll<HTMLInputElement>('.detail input')].find((input) => input.value === '测骨')!
    fireEvent.change(title, { target: { value: '最后一笔' } })
    fireEvent(window, new Event('pagehide'))
    expect(JSON.parse(localStorage.getItem(KEY)!).events[0].title).toBe('最后一笔')
  })
  it('空字符串损坏稿也暂停自动保存', () => {
    vi.useFakeTimers()
    localStorage.setItem(KEY, '')
    render(<App />)
    fireEvent(window, new Event('pagehide'))
    expect(localStorage.getItem(KEY)).toBe('')
    expect(screen.getByText('下载原始数据')).toBeTruthy()
  })
  it('引用分析识别选项条件和开局效果，不把正文当引用', () => {
    const pack = structuredClone(mechanicsPack)
    const target = pack.events[0].id
    pack.events[1].text = target
    pack.events[1].effects = [{ op: 'log', text: target }]
    pack.events[2].requires = { choiceDone: `${target}:c1` }
    pack.origins![0].effects = [{ op: 'triggerEvent', eventId: target }]
    const refs = findEventReferences(pack, [target])
    expect(refs.some((r) => r.id === pack.events[1].id)).toBe(false)
    expect(refs.some((r) => r.id === pack.events[2].id)).toBe(true)
    expect(refs.some((r) => r.kind === '出身')).toBe(true)
  })
})
