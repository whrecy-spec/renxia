// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { LegacyEditor as App } from '../../src/editor/App'
import { mechanicsPack } from '../fixtures/mechanics'
import { EVENT_OPTION_LIMIT } from '../../src/editor/components/EventSelect'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(mechanicsPack))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** 「选择」列的勾选框（批量操作用，与启用开关无关） */
function selectBox(title: string): HTMLInputElement {
  return screen.getByLabelText(`选择事件「${title}」`) as HTMLInputElement
}
/** 行内的启用开关 */
function enableBox(title: string): HTMLInputElement {
  return screen.getByLabelText(`启用开关「${title}」`) as HTMLInputElement
}
/** 批量工具栏的可见文字（「已选 N 项」里的 N 是加粗的，直接按文字查不到） */
function batchBarText(): string {
  return screen.getByRole('region', { name: '批量操作' }).textContent ?? ''
}
/** 造一个「很多事件」的内容包（分页测试用；事件内容干净，不制造质检噪音） */
function makeManyEventsPack(count: number) {
  const base = JSON.parse(JSON.stringify(mechanicsPack)) as typeof mechanicsPack
  base.events = Array.from({ length: count }, (_, i) => ({
    id: `evt_page_${i}`,
    kind: 'random' as const,
    title: `分页事件 ${i}`,
    text: `这是第 ${i} 个用于测试分页的事件。`,
    tags: [],
    weight: 10,
    minAge: 16,
    maxAge: 80,
  }))
  return base
}
/** 表格实际渲染了多少行（分页是否生效的直接证据） */
function tableRowCount(): number {
  return document.querySelectorAll('table.events tbody tr').length
}

describe('编辑器冒烟测试', () => {
  it('打开后能渲染事件库和已有事件', () => {
    render(<App />)
    expect(screen.getByText('事件库')).toBeTruthy()
    expect(screen.getByText('世界设定')).toBeTruthy()
    // 事件名会同时出现在表格和（常驻挂载的）条件下拉里，用 getAllByText
    expect(screen.getAllByText('官道遇匪').length).toBeGreaterThan(0)
    expect(screen.getAllByText('择门而入').length).toBeGreaterThan(0)
  })

  it('点击事件行能打开编辑表单', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    expect(screen.getByText('编辑事件')).toBeTruthy()
    expect(screen.getByText('选项与效果')).toBeTruthy()
  })

  it('世界设定有子标签：基础 / 属性 / 状态标签 / 结局 / 成就，且能切换', () => {
    render(<App />)
    fireEvent.click(screen.getByText('世界设定'))
    // 默认在「基础」
    expect(screen.getByText('作品名')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '属性' }))
    expect(screen.getByText('属性（玩家一生的数值面板）')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '结局' }))
    expect(screen.getByText(/结局（每年检查一次）/)).toBeTruthy()
  })

  it('能切换到试跑 / 质检', () => {
    render(<App />)
    fireEvent.click(screen.getByText('试跑'))
    expect(screen.getByText('跑 1000 局统计')).toBeTruthy()
    fireEvent.click(screen.getByText('质检'))
    const empty = screen.queryByText('没有发现问题。可以导出内容包了（建议先跑 1000 局看覆盖率）。')
    const err = screen.queryAllByText('错误（必须先修）')
    const warn = screen.queryAllByText('警告（建议处理）')
    const info = screen.queryAllByText('提示')
    expect(empty || err.length > 0 || warn.length > 0 || info.length > 0).toBeTruthy()
  })

  it('能新建事件', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('+ 新建随机事件')[0])
    expect(screen.getAllByText('新事件').length).toBeGreaterThan(0)
  })

  it('开局页签有子标签：开局参数 / 出身库 / 天赋库', () => {
    render(<App />)
    fireEvent.click(screen.getByText('开局'))
    expect(screen.getByRole('button', { name: '开局参数' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '出身库' }))
    expect(screen.getAllByText(/出身库/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: '天赋库' }))
    expect(screen.getAllByText(/天赋库/).length).toBeGreaterThan(0)
  })

  it('世界设定能打开成就子标签', () => {
    render(<App />)
    fireEvent.click(screen.getByText('世界设定'))
    fireEvent.click(screen.getByRole('button', { name: '成就' }))
    expect(screen.getByText(/成就（/)).toBeTruthy()
  })

  it('删除事件后可以 Ctrl+Z 撤销（数据安全底线）', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)
    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    fireEvent.click(screen.getByRole('button', { name: '删除事件' }))
    expect(screen.queryAllByText('官道遇匪').length).toBe(0)
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.getAllByText('官道遇匪').length).toBeGreaterThan(0)
  })

  it('工具条显示撤销按钮并在有历史时可点', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)
    const undoBtn = screen.getByRole('button', { name: /撤销/ })
    expect((undoBtn as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getAllByText('+ 新建随机事件')[0])
    expect((screen.getByRole('button', { name: /撤销/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('事件可以停用而不删除（勾选 = 启用，取消 = 停用）', () => {
    render(<App />)
    expect(enableBox('官道遇匪').checked).toBe(true)
    fireEvent.click(enableBox('官道遇匪'))
    expect(screen.getAllByText('已停用').length).toBeGreaterThan(0)
    expect(enableBox('官道遇匪').checked).toBe(false)
    fireEvent.click(enableBox('官道遇匪'))
    expect(screen.queryAllByText('已停用').length).toBe(0)
    expect(enableBox('官道遇匪').checked).toBe(true)
  })

  it('「选择」列只用于批量操作，勾选不会改变启用状态', () => {
    render(<App />)
    expect(enableBox('官道遇匪').checked).toBe(true)

    fireEvent.click(selectBox('官道遇匪'))

    // 出现批量工具栏，但启用开关原样不动
    expect(batchBarText()).toContain('已选 1 项')
    expect(selectBox('官道遇匪').checked).toBe(true)
    expect(enableBox('官道遇匪').checked).toBe(true)
    expect(screen.queryAllByText('已停用').length).toBe(0)
  })

  it('勾选多条后可以批量停用，并且 Ctrl+Z 能撤销', () => {
    render(<App />)
    fireEvent.click(selectBox('官道遇匪'))
    fireEvent.click(selectBox('择门而入'))
    expect(batchBarText()).toContain('已选 2 项')

    fireEvent.click(screen.getByRole('button', { name: '批量停用' }))

    expect(enableBox('官道遇匪').checked).toBe(false)
    expect(enableBox('择门而入').checked).toBe(false)
    expect(screen.getAllByText('已停用').length).toBe(2)
    // 批量操作完成后保留勾选，方便连续操作
    expect(batchBarText()).toContain('已选 2 项')

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(enableBox('官道遇匪').checked).toBe(true)
    expect(enableBox('择门而入').checked).toBe(true)
  })

  it('批量设置权重生效', () => {
    render(<App />)
    fireEvent.click(selectBox('官道遇匪'))
    fireEvent.change(screen.getByLabelText('批量权重'), { target: { value: '42' } })
    fireEvent.click(screen.getByLabelText('应用权重'))

    const row = screen.getAllByText('官道遇匪')[0].closest('tr') as HTMLElement
    // 列顺序：选择、启用、状态、标题、类型、年龄、权重…
    expect(row.querySelectorAll('td')[6].textContent).toBe('42')
  })

  it('表头「选择」列可以全选 / 取消全选当前筛选结果', () => {
    render(<App />)
    // 用搜索缩小「当前筛选结果」，确认全选只作用于筛选结果
    fireEvent.change(screen.getByPlaceholderText('搜索标题 / id / 正文 / 标签 / 备注…'), { target: { value: '官道' } })
    const headerSelect = () => screen.getByLabelText('全选当前筛选结果') as HTMLInputElement
    expect(headerSelect().checked).toBe(false)

    fireEvent.click(headerSelect())
    expect(headerSelect().checked).toBe(true)
    expect(batchBarText()).toContain('已选 1 项')

    fireEvent.click(headerSelect())
    expect(headerSelect().checked).toBe(false)
    expect(screen.queryByRole('region', { name: '批量操作' })).toBeNull()
  })

  it('批量删除需要二次确认（不弹浏览器对话框），删除后 Ctrl+Z 能恢复', () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    render(<App />)
    fireEvent.click(selectBox('官道遇匪'))
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))

    // 第一次点击：只变成「确认删除 N 项？」，什么都没删、也没弹 confirm
    expect(screen.getAllByText('官道遇匪').length).toBeGreaterThan(0)
    expect(screen.getByText(/确认删除 1 项/)).toBeTruthy()
    expect(confirmSpy).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    expect(screen.queryAllByText('官道遇匪').length).toBe(0)
    // 删除后清空选择，工具栏消失
    expect(screen.queryByText(/已选 \d+ 项/)).toBeNull()

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.getAllByText('官道遇匪').length).toBeGreaterThan(0)
  })

  it('旧项目保留自定义属性，不按作品编号擅自补齐', () => {
    const old = JSON.parse(JSON.stringify(mechanicsPack)) as typeof mechanicsPack
    old.attrs = old.attrs.filter((a) => a.id !== 'genggu')
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(old))
    try {
      render(<App />)
      fireEvent.click(screen.getByText('世界设定'))
      fireEvent.click(screen.getByRole('button', { name: '属性' }))
      expect(screen.queryByDisplayValue('根骨')).toBeNull()
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })

  it('事件库在同一页：默认只有表格，点行后右侧出现编辑面板（不换页）', () => {
    render(<App />)
    // 不再有「事件列表 / 事件编辑」二级导航
    expect(screen.queryByRole('button', { name: '事件列表' })).toBeNull()
    expect(screen.queryByRole('button', { name: '事件编辑' })).toBeNull()
    // 未选中事件：表格在、右侧表单不在
    expect(document.querySelector('.detail')).toBeNull()
    expect(screen.getByText('启用')).toBeTruthy()

    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    // 同屏：右侧出现表单，但列表表头仍然在（没有被切走）
    expect(document.querySelector('.detail')).toBeTruthy()
    expect(screen.getByText('编辑事件')).toBeTruthy()
    expect(screen.getByText('选项与效果')).toBeTruthy()
    expect(screen.getByText('启用')).toBeTruthy()
  })

  it('点「关闭」收起右侧编辑面板，列表仍在', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    expect(screen.getByText('编辑事件')).toBeTruthy()

    fireEvent.click(screen.getByText('关闭'))
    expect(document.querySelector('.detail')).toBeNull()
    expect(screen.getByText('启用')).toBeTruthy()
    expect(screen.queryByText('选项与效果')).toBeNull()
  })

  it('新建事件后右侧自动打开它的编辑面板', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('+ 新建随机事件')[0])
    expect(document.querySelector('.detail')).toBeTruthy()
    expect(screen.getByText('编辑事件')).toBeTruthy()
    expect(screen.getAllByDisplayValue('新事件').length).toBeGreaterThan(0)
  })

  it('点另一行会切换右侧编辑面板里的内容', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    const panel = document.querySelector('.detail') as HTMLElement
    expect(panel).toBeTruthy()
    expect(within(panel).getAllByDisplayValue('官道遇匪').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByText('择门而入')[0])
    expect(within(panel).getAllByDisplayValue('择门而入').length).toBeGreaterThan(0)
    expect(within(panel).queryAllByDisplayValue('官道遇匪').length).toBe(0)
  })

  it('切换筛选 / 排序不丢已勾选的事件', () => {
    render(<App />)
    fireEvent.click(selectBox('官道遇匪'))
    expect(batchBarText()).toContain('已选 1 项')

    // 切到「章节 / 主线」：官道遇匪是随机事件，不在筛选结果里，但勾选不能丢
    fireEvent.click(screen.getByRole('button', { name: '章节 / 主线' }))
    expect(batchBarText()).toContain('已选 1 项')

    // 换排序同样不影响勾选
    fireEvent.change(screen.getByDisplayValue('默认'), { target: { value: 'weight' } })
    expect(batchBarText()).toContain('已选 1 项')
  })

  it('大项目分页：每页 100 条，可翻页、可切每页条数', () => {
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(makeManyEventsPack(120)))
    try {
      render(<App />)
      expect(screen.getByText('第 1 / 2 页，共 120 条')).toBeTruthy()
      expect(tableRowCount()).toBe(100)
      expect((document.querySelector('table.events tbody tr') as HTMLElement).textContent).toContain('分页事件 0')

      fireEvent.click(screen.getByRole('button', { name: '下一页' }))
      expect(screen.getByText('第 2 / 2 页，共 120 条')).toBeTruthy()
      expect(tableRowCount()).toBe(20)
      expect((document.querySelector('table.events tbody tr') as HTMLElement).textContent).toContain('分页事件 100')

      fireEvent.change(screen.getByLabelText('每页显示条数'), { target: { value: '50' } })
      expect(screen.getByText('第 1 / 3 页，共 120 条')).toBeTruthy()
      expect(tableRowCount()).toBe(50)
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })

  it('分页时勾选跨页保留，批量操作对跨页的所有勾选生效', () => {
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(makeManyEventsPack(120)))
    try {
      render(<App />)
      fireEvent.click(selectBox('分页事件 0'))
      expect(batchBarText()).toContain('已选 1 项')

      fireEvent.click(screen.getByRole('button', { name: '下一页' }))
      // 翻页后勾选还在（批量选择保存在 App，不随分页丢失）
      expect(batchBarText()).toContain('已选 1 项')
      fireEvent.click(selectBox('分页事件 100'))
      expect(batchBarText()).toContain('已选 2 项')

      fireEvent.click(screen.getByRole('button', { name: '批量停用' }))
      fireEvent.click(screen.getByRole('button', { name: '上一页' }))
      expect(enableBox('分页事件 0').checked).toBe(false)
      fireEvent.click(screen.getByRole('button', { name: '下一页' }))
      expect(enableBox('分页事件 100').checked).toBe(false)
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })

  it('表头「全选当前筛选结果」跨页生效（不只当前页）', () => {
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(makeManyEventsPack(120)))
    try {
      render(<App />)
      fireEvent.click(screen.getByLabelText('全选当前筛选结果'))
      expect(batchBarText()).toContain('已选 120 项')
      // 当前页仍然只渲染 100 行
      expect(tableRowCount()).toBe(100)

      fireEvent.click(screen.getByLabelText('全选当前筛选结果'))
      expect(screen.queryByRole('region', { name: '批量操作' })).toBeNull()
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })

  it('批量删除的引用计数包含成就/结局条件里的引用（QA 5-2）', () => {
    render(<App />)
    // 测试包里「官道遇匪」被成就「初见血」的 eventDone 条件引用
    fireEvent.click(selectBox('官道遇匪'))
    fireEvent.click(screen.getByRole('button', { name: '批量删除' }))
    expect(batchBarText()).toMatch(/有 1 处引用/)
  })

  it('焦点在输入框里按 Ctrl+Z 不会撤销整个项目（QA 5-3）', () => {
    render(<App />)
    fireEvent.click(selectBox('官道遇匪'))
    fireEvent.click(screen.getByRole('button', { name: '批量停用' }))
    expect(enableBox('官道遇匪').checked).toBe(false)

    // 在批量权重输入框里按 Ctrl+Z（本意是撤销输入）：项目状态不应变化
    const weightInput = screen.getByLabelText('批量权重')
    fireEvent.change(weightInput, { target: { value: '42' } })
    fireEvent.keyDown(weightInput, { key: 'z', ctrlKey: true })
    expect(enableBox('官道遇匪').checked).toBe(false)

    // 焦点在页面上（非输入框）时，Ctrl+Z 才恢复项目状态
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(enableBox('官道遇匪').checked).toBe(true)
  })

  it('批量加减标签用「显示名」也能生效，不会产生同名重复标签（QA 5-5）', () => {    const pack = JSON.parse(JSON.stringify(mechanicsPack)) as typeof mechanicsPack
    pack.tags = [{ id: 'qingyun', name: '青云门' }]
    pack.events = [
      {
        id: 'evt_tag_test',
        kind: 'random' as const,
        title: '标签测试',
        text: '测试用事件。',
        tags: ['qingyun'],
        weight: 5,
        minAge: 6,
        maxAge: 80,
      },
    ]
    pack.achievements = []
    pack.endings = [{ id: 'end', title: '终', text: 'x', requires: { age: '>=', value: 999 }, priority: 1 }]
    pack.origins = []
    pack.talents = []
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(pack))
    try {
      render(<App />)
      const tagChips = () => document.querySelectorAll('table.events .chip.tag')
      expect(tagChips().length).toBe(1)
      expect(tagChips()[0].textContent).toBe('青云门')

      fireEvent.click(selectBox('标签测试'))
      // 写显示名「青云门」移除：应映射回编号 qingyun
      fireEvent.change(screen.getByLabelText('批量移除标签'), { target: { value: '青云门' } })
      fireEvent.click(screen.getByLabelText('移除标签'))
      expect(tagChips().length).toBe(0)

      // 写显示名添加：应加回编号（表格仍显示「青云门」，且只有一个）
      fireEvent.change(screen.getByLabelText('批量添加标签'), { target: { value: '青云门' } })
      fireEvent.click(screen.getByLabelText('添加标签'))
      expect(tagChips().length).toBe(1)
      expect(tagChips()[0].textContent).toBe('青云门')
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })

  it('事件选择器可搜索：搜索后只显示匹配事件，并且能选中', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('官道遇匪')[0])
    // 「后续事件」选择器在折叠的共同后续里，先展开
    fireEvent.click(screen.getByText(/添加后续事件/))
    fireEvent.change(screen.getByLabelText('搜索后续事件'), { target: { value: '择门' } })

    const select = screen.getByLabelText('后续事件') as HTMLSelectElement
    const optionTexts = () => Array.from(select.options).map((o) => o.textContent ?? '')
    expect(optionTexts()).toContain('择门而入')
    // 不匹配的事件不渲染（不再有整份事件列表）
    expect(optionTexts().some((t) => t.includes('测骨'))).toBe(false)

    const target = Array.from(select.options).find((o) => o.textContent === '择门而入') as HTMLOptionElement
    fireEvent.change(select, { target: { value: target.value } })
    expect(screen.getByRole('button', { name: '移除择门而入' })).toBeTruthy()
    expect(Array.from(select.options).some(o => o.value === target.value)).toBe(false)
  })

  it('条件编辑器里的事件选择器可搜索并选中（经历过事件）', () => {
    render(<App />)
    fireEvent.click(screen.getAllByText('+ 新建随机事件')[0])
    // 事件级「触发条件」区域在选项区之前，取第一个「+ 添加条件」
    fireEvent.click(screen.getAllByRole('button', { name: '+ 添加条件' })[0])

    // 条件类型改成「经历过事件」，出现轻量事件选择器
    const form = () => document.querySelector('.event-editor-form') as HTMLElement
    const kindSelect = Array.from(form().querySelectorAll('select')).find(
      (s) => (s as HTMLSelectElement).value === 'attr',
    ) as HTMLSelectElement
    expect(kindSelect).toBeTruthy()
    fireEvent.change(kindSelect, { target: { value: 'eventDone' } })
    // 世界设定等常驻页签里也有同名的事件选择器（隐藏），这里限定在编辑表单内查找
    const inForm = (selector: string) =>
      document.querySelector(`.event-editor-form ${selector}`) as HTMLElement
    fireEvent.change(inForm('[aria-label="搜索选择事件（经历过）"]') as HTMLInputElement, {
      target: { value: '择门' },
    })
    const select = inForm('[aria-label="选择事件（经历过）"]') as HTMLSelectElement
    const target = Array.from(select.options).find((o) => o.textContent === '择门而入') as HTMLOptionElement
    expect(target).toBeTruthy()

    fireEvent.change(select, { target: { value: target.value } })
    expect(screen.getAllByText(/择门而入/).length).toBeGreaterThan(0)
  })

  it('1000 事件时编辑表单不渲染全量 option（折叠不挂载 + 选择器只放前若干条）', () => {
    localStorage.setItem('shanhai-editor-project-v1', JSON.stringify(makeManyEventsPack(1000)))
    try {
      render(<App />)
      fireEvent.click(document.querySelector('table.events tbody tr') as HTMLElement)
      expect(document.querySelector('.event-editor-form')).toBeTruthy()

      // 共同后续折叠着：它的内容（含「后续事件」选择器）不挂载，表单 option 总数远小于事件数
      expect(document.querySelectorAll('.event-editor-form option').length).toBeLessThan(300)

      fireEvent.click(screen.getByText(/添加后续事件/))
      const followSelect = screen.getByLabelText('后续事件') as HTMLSelectElement
      // 展开后也只渲染前 N 条，不会一次挂 1000 个 option
      expect(followSelect.options.length).toBeLessThanOrEqual(EVENT_OPTION_LIMIT + 1)

      // 搜索后只显示匹配事件
      fireEvent.change(screen.getByLabelText('搜索后续事件'), { target: { value: '分页事件 99' } })
      const texts = Array.from(followSelect.options).map((o) => o.textContent ?? '')
      expect(texts.length).toBeLessThan(60)
      expect(texts).toContain('分页事件 99')
      expect(texts).not.toContain('分页事件 1')
    } finally {
      localStorage.removeItem('shanhai-editor-project-v1')
    }
  })
})
