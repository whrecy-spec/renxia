// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { mechanicsPack } from '../fixtures/mechanics'
import { LegacyPlayer as PlayerApp } from '../../src/app/Player'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(mechanicsPack))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  delete window.__WUXIA_SHARE_CONTENT__
})

describe('播放器冒烟测试', () => {
  it('配置了开局时，点「开始新生」先进入选出身 / 抽天赋', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<PlayerApp />)
    fireEvent.click(screen.getByText('开始新生'))
    expect(screen.getByText('选择出身')).toBeTruthy()
    expect(screen.getByText(/抽取天赋/)).toBeTruthy()
    const card = container.querySelector('.origin-card') as HTMLElement | null
    expect(card).toBeTruthy()
    fireEvent.click(card!)
    fireEvent.click(screen.getByText('入江湖 →'))
    // 进入人生后应该出现可交互内容
    const hasContinue = screen.queryByText('继续 →')
    const hasChoice = container.querySelector('button.choice')
    expect(hasContinue || hasChoice).toBeTruthy()
  })

  it('无选项事件会显示「继续」按钮，不会卡住', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<PlayerApp />)
    fireEvent.click(screen.getByText('开始新生'))
    // 有开局配置：选第一个出身再入江湖
    const enterBtn = screen.queryByText('入江湖 →')
    if (enterBtn) {
      const card = container.querySelector('.origin-card') as HTMLElement | null
      if (card) fireEvent.click(card)
      fireEvent.click(enterBtn)
    }

    let sawContinue = false
    for (let i = 0; i < 240; i++) {
      if (screen.queryByText('再来一生')) break
      const continueBtn = screen.queryByText('继续 →')
      if (continueBtn) {
        sawContinue = true
        fireEvent.click(continueBtn)
        continue
      }
      const choice = document.querySelector('button.choice, .duel-actions .primary') as HTMLElement | null
      if (choice) {
        fireEvent.click(choice)
        continue
      }
      break
    }
    expect(sawContinue).toBe(true)
  })

  it('结算后能看到物品与关系（HUD / 上一念 / 结局身后之名）', () => {
    // 用一份临时内容包（不改测试包）：一次选择同时获得物品、关系、状态与属性
    const pack = {
      schemaVersion: 1,
      packId: 'test_item_relation_hud',
      title: '测试·物品与关系',
      startAge: 10,
      maxAge: 30,
      attrs: [{ id: 'wugong', name: '武功', min: 0, max: 100, init: 10 }],
      tags: [{ id: 'injured', name: '受伤' }],
      events: [
        {
          id: 'evt_gift',
          kind: 'chapter',
          title: '赠剑',
          text: '师姐把一柄木剑放进你手里。',
          tags: [],
          weight: 0,
          priority: 100,
          once: true,
          minAge: 10,
          maxAge: 10,
          choices: [
            {
              id: 'take',
              text: '收下木剑',
              effects: [
                { op: 'addItem', item: '木剑', count: 2 },
                { op: 'addRelation', npc: '师妹', value: 5 },
                { op: 'addTag', tag: 'injured' },
                { op: 'addAttr', attr: 'wugong', value: 3 },
              ],
            },
          ],
        },
        {
          id: 'evt_after',
          kind: 'chapter',
          title: '雪夜',
          text: '雪落无声，你摩挲着剑身上的纹路。',
          tags: [],
          weight: 0,
          priority: 100,
          once: true,
          minAge: 11,
          maxAge: 11,
          effects: [],
        },
      ],
      endings: [
        { id: 'end_test', title: '终老', text: '一生如是。', priority: 1, requires: { age: '>=', value: 12 } },
      ],
    }
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(pack))
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<PlayerApp />)
    fireEvent.click(screen.getByText('开始新生'))

    // 还没获得物品/关系时，HUD 不显示（为空不占位）
    expect(container.querySelector('.hud-extra')).toBeNull()

    fireEvent.click(screen.getByText('收下木剑'))

    // 下一屏顶部的「上一念」：属性之外还看得到物品、关系、状态
    const resolve = container.querySelector('.last-resolve') as HTMLElement | null
    expect(resolve).toBeTruthy()
    expect(resolve!.textContent).toContain('武功+3')
    expect(resolve!.textContent).toContain('获得物品「木剑」×2')
    expect(resolve!.textContent).toContain('与「师妹」的关系 +5')
    expect(resolve!.textContent).toContain('获得状态「受伤」')

    // 常驻 HUD：物品与关系能一直看见
    const hud = container.querySelector('.hud-extra') as HTMLElement | null
    expect(hud).toBeTruthy()
    expect(hud!.textContent).toContain('木剑 ×2')
    expect(hud!.textContent).toContain('师妹 +5')

    // 走到结局：身后之名也有最终物品与关系
    fireEvent.click(screen.getByText('继续 →'))
    const endStats = container.querySelector('.end-stats') as HTMLElement | null
    expect(endStats).toBeTruthy()
    expect(endStats!.textContent).toContain('木剑 ×2')
    expect(endStats!.textContent).toContain('师妹 +5')
  })

  it('分享版注入的内容包优先于 localStorage，且不显示编辑器入口', () => {
    // 作者本机 localStorage 里的项目（干扰项）
    localStorage.setItem(
      'shanhai-editor-project-v1',
      JSON.stringify({
        schemaVersion: 1,
        packId: 'local_project',
        title: '本地项目',
        startAge: 10,
        maxAge: 20,
        attrs: [{ id: 'a', name: '武力', min: 0, max: 100, init: 0 }],
        events: [
          {
            id: 'evt_local',
            kind: 'chapter',
            title: '本地项目事件',
            text: '来自 localStorage 的旧内容。',
            tags: [],
            weight: 0,
            priority: 100,
            once: true,
            minAge: 10,
            maxAge: 10,
            effects: [],
          },
        ],
        endings: [{ id: 'end_local', title: '本地结局', text: 'x', priority: 1, requires: { age: '>=', value: 19 } }],
      }),
    )
    // 分享版注入的内容（应该赢）
    window.__WUXIA_SHARE_CONTENT__ = {
      schemaVersion: 1,
      packId: 'shared_project',
      title: '分享·测试作品',
      startAge: 10,
      maxAge: 20,
      attrs: [{ id: 'a', name: '武力', min: 0, max: 100, init: 0 }],
      events: [
        {
          id: 'evt_share',
          kind: 'chapter',
          title: '分享专属事件',
          text: '这段文字只存在于分享版内容包里。',
          tags: [],
          weight: 0,
          priority: 100,
          once: true,
          minAge: 10,
          maxAge: 10,
          effects: [],
        },
      ],
      endings: [{ id: 'end_share', title: '分享结局', text: 'x', priority: 1, requires: { age: '>=', value: 19 } }],
    }
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<PlayerApp />)

    // 分享版说明可见；编辑器入口不出现（即使是 ?dev=1 的调试链接也不该有）
    expect(screen.getByText(/这是作者分享给你的单文件玩家版/)).toBeTruthy()
    expect(container.querySelector('a[href="/editor.html"]')).toBeNull()

    fireEvent.click(screen.getByText('开始新生'))
    // 用的是注入的内容，而不是 localStorage 里的旧内容
    expect(screen.getByText(/分享专属事件/)).toBeTruthy()
    expect(screen.getByText(/这段文字只存在于分享版内容包里/)).toBeTruthy()
    expect(screen.queryByText(/本地项目事件/)).toBeNull()
  })

  it('损坏的分享版不回退到本地私稿', () => {
    // 本机 localStorage 里有一份可用项目，坏注入应回退到它
    localStorage.setItem(
      'shanhai-editor-project-v1',
      JSON.stringify({
        schemaVersion: 1,
        packId: 'local_fallback',
        title: '本地兜底',
        startAge: 10,
        maxAge: 20,
        attrs: [{ id: 'a', name: '武力', min: 0, max: 100, init: 0 }],
        events: [
          {
            id: 'evt_fallback',
            kind: 'chapter',
            title: '本地兜底事件',
            text: '坏注入时仍然能玩。',
            tags: [],
            weight: 0,
            priority: 100,
            once: true,
            minAge: 10,
            maxAge: 10,
            effects: [],
          },
        ],
        endings: [{ id: 'end_fallback', title: '兜底结局', text: 'x', priority: 1, requires: { age: '>=', value: 19 } }],
      }),
    )
    // 例：构建脚本出错，注入了一个缺事件的坏对象
    window.__WUXIA_SHARE_CONTENT__ = { title: '坏掉的内容包' }
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { container } = render(<PlayerApp />)

    expect(screen.getByText(/分享版内容包读取失败/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: '打开作品' })).toBeTruthy()
    expect(screen.queryByText('开始新生')).toBeNull()
    expect(screen.queryByText(/本地兜底事件/)).toBeNull()
  })
})
