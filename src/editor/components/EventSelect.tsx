import { memo, useMemo, useState } from 'react'
import type { ContentPack } from '../../core'

/**
 * 可搜索的轻量事件选择器。
 *
 * 为什么需要它：1000 个事件时，原生 `<select>` 一次性塞 1000 个 `<option>`，
 * 编辑表单每次按键（commit → 新内容包 → 重渲染）都会重新协调上千个 option，输入明显卡顿。
 *
 * 做法：未搜索时只渲染「当前已选 + 前 N 条」，并提示总数；输入搜索词后只渲染匹配的前 N 条。
 * 已选项永远保留在 option 里，保证 `<select>` 的选中状态不丢。
 * 功能与原生 select 一致：单选、多选（按住 Ctrl/⌘）、可清空、可设置「空选项」。
 */

/** 一次最多渲染多少条 option（其余靠搜索定位） */
export const EVENT_OPTION_LIMIT = 60

/** 空选择常量：避免每次渲染新建 []，让内部的 memo 依赖保持稳定 */
const NO_IDS: string[] = []

interface Props {
  pack: ContentPack
  /** 单选时的当前事件编号 */
  value?: string
  /** 多选时的当前事件编号列表 */
  values?: string[]
  onChange?: (id: string) => void
  /** 多选模式下的回调（值为按 option 顺序排好的编号列表） */
  onChangeMany?: (ids: string[]) => void
  /** 多选模式（对应原生 select multiple） */
  multiple?: boolean
  /** 多选模式下的可见行数 */
  size?: number
  /** 只列出「有选项」的事件（「经历过某个选项」条件用） */
  onlyWithChoices?: boolean
  /** 不列出这些编号（例如「后续事件」不能选自己） */
  excludeIds?: string[]
  /** 单选时的空选项文字；不传则没有空选项 */
  emptyLabel?: string
  /** 无障碍名称，例如「后续事件」；搜索框的无障碍名为「搜索{name}」 */
  name: string
  className?: string
}

export const EventSelect = memo(function EventSelect({
  pack,
  value,
  values,
  onChange,
  onChangeMany,
  multiple = false,
  size = 5,
  onlyWithChoices = false,
  excludeIds,
  emptyLabel,
  name,
  className,
}: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const multiValues = values ?? NO_IDS

  // 排除编号转成稳定字符串做依赖，避免父组件每次渲染传新数组导致候选列表反复重建
  const excludeKey = excludeIds && excludeIds.length > 0 ? excludeIds.join('\u0000') : ''

  // 候选事件（只做轻量映射，不创建 React 元素）：事件集合变化时才重建
  const options = useMemo(() => {
    const exclude = excludeKey ? new Set(excludeKey.split('\u0000')) : null
    const list: { id: string; title: string }[] = []
    for (const e of pack.events) {
      if (onlyWithChoices && (e.choices?.length ?? 0) === 0) continue
      if (exclude?.has(e.id)) continue
      list.push({ id: e.id, title: e.title || e.id })
    }
    return list
  }, [pack.events, onlyWithChoices, excludeKey])

  const pickedIds = useMemo(
    () => new Set(multiple ? multiValues : value ? [value] : []),
    [multiple, multiValues, value],
  )

  // 真正渲染进 <select> 的 option：匹配前 N 条 + 当前已选（已选必须保留，否则选中状态会丢）
  const { visible, matchCount } = useMemo(() => {
    const matched = q ? options.filter((o) => o.title.toLowerCase().includes(q) || o.id.toLowerCase().includes(q)) : options
    const head = matched.slice(0, EVENT_OPTION_LIMIT)
    const headIds = new Set(head.map((o) => o.id))
    const out = [...head]
    if (pickedIds.size > 0) {
      for (const o of options) {
        if (pickedIds.has(o.id) && !headIds.has(o.id)) out.push(o)
      }
      // 已选编号若不在候选里（例如数据里引用了别的事件），也留一个兜底选项，避免选中状态丢失
      const known = new Set(out.map((o) => o.id))
      for (const id of pickedIds) {
        if (!known.has(id)) out.push({ id, title: id })
      }
    }
    return { visible: out, matchCount: matched.length }
  }, [options, q, pickedIds])

  // option 元素也 memo：搜索词/选择没变时直接复用，避免每次按键重建
  const optionNodes = useMemo(
    () =>
      visible.map((o) => (
        <option key={o.id} value={o.id}>
          {o.title}
        </option>
      )),
    [visible],
  )

  const hint = !options.length
    ? '没有可选的事件'
    : q
      ? `匹配到 ${matchCount} 个事件，显示前 ${Math.min(matchCount, visible.length)} 个`
      : `共 ${options.length} 个事件，只显示前 ${Math.min(options.length, EVENT_OPTION_LIMIT)} 个；输入事件名可快速定位`

  return (
    <div className={`event-select${className ? ` ${className}` : ''}`}>
      <div className="event-select-bar">
        <input
          type="text"
          className="event-select-search"
          placeholder="输入事件名搜索…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={`搜索${name}`}
          title="事件很多时，先用这里搜索再选，不用在长列表里翻"
        />
        {query && (
          <button type="button" className="ghost" onClick={() => setQuery('')}>
            清空搜索
          </button>
        )}
      </div>
      <select
        multiple={multiple}
        size={multiple ? size : undefined}
        value={multiple ? multiValues : (value ?? '')}
        onChange={(e) => {
          if (multiple) onChangeMany?.(Array.from(e.target.selectedOptions).map((o) => o.value))
          else onChange?.(e.target.value)
        }}
        aria-label={name}
      >
        {!multiple && emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
        {optionNodes}
      </select>
      <div className="event-select-hint small muted">{hint}</div>
    </div>
  )
})
