import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { ContentPack, EventDef, LintIssue } from '../../core'
import { describeCondition } from '../../core'

type SortBy = 'default' | 'age' | 'weight' | 'title'
/** 空数组常量：避免每行每次渲染都新建一个 []（会让行组件的 memo 失效） */
const EMPTY_ISSUES: LintIssue[] = []

interface Props {
  pack: ContentPack
  issues: LintIssue[]
  issueMap: Map<string, LintIssue[]>
  activeId: string | null
  onSelect: (id: string) => void
  onToggleEnabled: (id: string, enabled: boolean) => void
  onSetAllEnabled: (enabled: boolean, ids: string[]) => void
  kindFilter: string
  onlyIssues: boolean
  sortBy: SortBy
  onKindFilter: (v: string) => void
  onAdd: () => void
  // ---- 批量选择 / 批量操作（与「启用」开关严格分开）----
  /** 已勾选「选择」列的事件编号 */
  selectedIds: ReadonlySet<string>
  onToggleSelect: (id: string, selected: boolean) => void
  /** 把当前筛选结果全部加入选择（不改变已有的其他选择） */
  onSelectFiltered: (ids: string[]) => void
  /** 把当前筛选结果从选择中移除（不动其他已选的） */
  onUnselectFiltered: (ids: string[]) => void
  onClearSelection: () => void
  /** 批量修改（走 App 的 commit，可 Ctrl+Z 撤销） */
  onBatchPatch: (ids: string[], patch: Partial<EventDef>) => void
  onBatchAddTags: (ids: string[], tags: string[]) => void
  onBatchRemoveTags: (ids: string[], tags: string[]) => void
  onBatchDelete: (ids: string[]) => void
  /** 统计这些事件被别的多少事件引用（删除前提示用） */
  countRefs: (ids: string[]) => number
}

export const EventTable = memo(function EventTable({
  pack,
  issueMap,
  activeId,
  onSelect,
  onToggleEnabled,
  onSetAllEnabled,
  kindFilter,
  onlyIssues,
  sortBy,
  onKindFilter,
  onAdd,
  selectedIds,
  onToggleSelect,
  onSelectFiltered,
  onUnselectFiltered,
  onClearSelection,
  onBatchPatch,
  onBatchAddTags,
  onBatchRemoveTags,
  onBatchDelete,
  countRefs,
}: Props) {
  // 搜索框状态放在表格内部：输入时只重渲染表格，不会带着整个编辑器（其他页签）一起重渲染
  const [search, setSearch] = useState('')
  // 批量工具栏里的草稿输入：只有点「应用」才生效，避免输入半截数字就改到内容
  const [weightDraft, setWeightDraft] = useState('')
  const [minAgeDraft, setMinAgeDraft] = useState('')
  const [maxAgeDraft, setMaxAgeDraft] = useState('')
  const [addTagsDraft, setAddTagsDraft] = useState('')
  const [removeTagsDraft, setRemoveTagsDraft] = useState('')
  // 批量删除的应用内二次确认：第一次点变成「确认删除 N 项？」，第二次才真的删
  const [confirmDelete, setConfirmDelete] = useState(false)

  // 选择变化（或换了勾选对象）时，退回未确认状态，避免误删
  const selectionKey = Array.from(selectedIds).sort().join('|')
  useEffect(() => {
    setConfirmDelete(false)
  }, [selectionKey])

  // ---- 行组件 memo 用的稳定回调（App 每次渲染都会传新函数，这里包一层固定引用）----
  const handlersRef = useRef({ onSelect, onToggleEnabled, onToggleSelect })
  handlersRef.current = { onSelect, onToggleEnabled, onToggleSelect }
  const handleSelect = useCallback((id: string) => handlersRef.current.onSelect(id), [])
  const handleToggleEnabled = useCallback(
    (id: string, enabled: boolean) => handlersRef.current.onToggleEnabled(id, enabled),
    [],
  )
  const handleToggleSelect = useCallback(
    (id: string, selected: boolean) => handlersRef.current.onToggleSelect(id, selected),
    [],
  )

  /** 分类标签编号 → 显示名（只随 pack.tags 变化） */
  const tagLabels = useMemo(() => {
    const map = new Map<string, string>()
    for (const t of pack.tags ?? []) map.set(t.id, t.name)
    return map
  }, [pack.tags])

  // 搜索用延迟值：输入框立即响应，过滤/排序等浏览器空闲再算，1000 事件时不会每按一键卡一下
  const deferredSearch = useDeferredValue(search)

  // 筛选 + 排序：只在真正依赖变化时重算（每次渲染都全量 filter + 排序是原来的性能瓶颈之一）
  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()
    let list = pack.events.filter((e) => {
      if (kindFilter !== 'all' && e.kind !== kindFilter) return false
      if (onlyIssues && (issueMap.get(e.id)?.length ?? 0) === 0) return false
      if (!q) return true
      return (
        e.title.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.text.toLowerCase().includes(q) ||
        (e.note ?? '').toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q) || (tagLabels.get(t) ?? t).toLowerCase().includes(q))
      )
    })
    if (sortBy === 'age') {
      list = [...list].sort((a, b) => (a.minAge ?? 0) - (b.minAge ?? 0) || (a.maxAge ?? 0) - (b.maxAge ?? 0))
    } else if (sortBy === 'weight') {
      list = [...list].sort((a, b) => b.weight - a.weight)
    } else if (sortBy === 'title') {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'))
    }
    return list
  }, [pack.events, kindFilter, onlyIssues, deferredSearch, sortBy, tagLabels, issueMap])

  // ---- 分页：每页默认 100 条（可切 50 / 100 / 200）；批量选择存在 App，翻页不会丢 ----
  const [pageSize, setPageSize] = useState(100)
  const [page, setPage] = useState(1)
  useEffect(() => {
    setPage(1) // 搜索 / 筛选 / 排序 / 每页条数变了：回到第一页
  }, [deferredSearch, kindFilter, onlyIssues, sortBy, pageSize])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount) // 事件被删后页码可能越界，这里兜底
  const pageEvents = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  )

  // 当前页每一行要显示的数据（质检计数、条件/效果文字）：只算当前页，不再每次渲染算全部事件
  const rows = useMemo(
    () =>
      pageEvents.map((e) => {
        const list = issueMap.get(e.id) ?? EMPTY_ISSUES
        return {
          event: e,
          errors: list.filter((i) => i.level === 'error').length,
          warns: list.filter((i) => i.level === 'warn').length,
          conditionText: describeCondition(e.requires, pack),
          effectsText:
            (e.choices?.length ?? 0) > 0
              ? `${e.choices!.length} 个选项`
              : (e.effects?.length ?? 0) > 0
                ? `${e.effects!.length} 条效果`
                : '—',
        }
      }),
    [pageEvents, issueMap, pack],
  )

  const allEnabled = filtered.length > 0 && filtered.every((e) => e.enabled !== false)
  const someDisabled = filtered.some((e) => e.enabled === false)
  const disabledCount = filtered.filter((e) => e.enabled === false).length

  // ---- 批量选择（「选择」列）：只是「选中」，绝不改变启用状态 ----
  const filteredIds = filtered.map((e) => e.id)
  const selectedCount = selectedIds.size
  const selectedIdList = Array.from(selectedIds)
  const selectedInFiltered = filteredIds.filter((id) => selectedIds.has(id)).length
  const allFilteredSelected = filteredIds.length > 0 && selectedInFiltered === filteredIds.length
  const someFilteredSelected = selectedInFiltered > 0 && !allFilteredSelected
  /**
   * 分类标签输入：中文顿号 / 逗号 / 空格都算分隔符。
   * 作者可能写「显示名」（如「青云门」）也可能写「编号」（如 qingyun）：
   * 这里统一映射成世界设定里的标签编号，避免按显示名加/减标签时静默失败或产生同名重复标签。
   */
  const parseTagList = (raw: string) =>
    raw
      .split(/[、,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => pack.tags?.find((x) => x.id === t || x.name === t)?.id ?? t)
  const refsToDelete = confirmDelete ? countRefs(selectedIdList) : 0

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <div className="row">
          <input
            type="text"
            placeholder="搜索标题 / id / 正文 / 标签 / 备注…"
            style={{ width: 280 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={kindFilter} onChange={(e) => onKindFilter(e.target.value)}>
            <option value="all">全部类型</option>
            <option value="random">随机事件</option>
            <option value="chapter">章节/主线</option>
            <option value="chain">链式</option>
            <option value="flavor">氛围</option>
          </select>
          <span className="muted small">
            {filtered.length} / {pack.events.length} 个事件
            {disabledCount > 0 && `（已停用 ${disabledCount}）`}
          </span>
        </div>
        <button className="primary" onClick={onAdd}>
          + 新建随机事件
        </button>
      </div>

      {selectedCount > 0 && (
        <div className="batch-bar" role="region" aria-label="批量操作">
          <span className="batch-count">
            已选 <b>{selectedCount}</b> 项
          </span>
          <button type="button" onClick={onClearSelection}>
            取消选择
          </button>
          <button type="button" onClick={() => onSelectFiltered(filteredIds)} disabled={filtered.length === 0}>
            全选当前筛选（{filtered.length}）
          </button>
          {selectedInFiltered > 0 && selectedInFiltered < filtered.length && (
            <button type="button" onClick={() => onUnselectFiltered(filteredIds)}>
              取消当前筛选的勾选
            </button>
          )}

          <span className="batch-sep" />

          <button type="button" onClick={() => onBatchPatch(selectedIdList, { enabled: true })}>
            批量启用
          </button>
          <button type="button" onClick={() => onBatchPatch(selectedIdList, { enabled: false })}>
            批量停用
          </button>

          <span className="batch-sep" />

          <div className="batch-group">
            <span>权重</span>
            <input
              type="number"
              min={0}
              value={weightDraft}
              onChange={(e) => setWeightDraft(e.target.value)}
              placeholder="如 10"
              aria-label="批量权重"
              title="把选中事件的权重都改成这个数（0 = 不随机发生）"
            />
            <button
              type="button"
              aria-label="应用权重"
              disabled={weightDraft === '' || !Number.isFinite(Number(weightDraft))}
              onClick={() => onBatchPatch(selectedIdList, { weight: Number(weightDraft) })}
            >
              应用
            </button>
          </div>

          <div className="batch-group">
            <span>年龄</span>
            <input
              type="number"
              value={minAgeDraft}
              onChange={(e) => setMinAgeDraft(e.target.value)}
              placeholder="最小"
              aria-label="批量最小年龄"
              title="留空 = 这一项不改"
            />
            <span>～</span>
            <input
              type="number"
              value={maxAgeDraft}
              onChange={(e) => setMaxAgeDraft(e.target.value)}
              placeholder="最大"
              aria-label="批量最大年龄"
              title="留空 = 这一项不改"
            />
            <span className="muted">（留空 = 不改）</span>
            <button
              type="button"
              aria-label="应用年龄"
              disabled={minAgeDraft === '' && maxAgeDraft === ''}
              onClick={() => {
                const patch: Partial<EventDef> = {}
                if (minAgeDraft !== '' && Number.isFinite(Number(minAgeDraft))) patch.minAge = Number(minAgeDraft)
                if (maxAgeDraft !== '' && Number.isFinite(Number(maxAgeDraft))) patch.maxAge = Number(maxAgeDraft)
                onBatchPatch(selectedIdList, patch)
              }}
            >
              应用
            </button>
          </div>

          <div className="batch-group">
            <span>加标签</span>
            <input
              type="text"
              value={addTagsDraft}
              onChange={(e) => setAddTagsDraft(e.target.value)}
              placeholder="如：江湖、伏笔"
              aria-label="批量添加标签"
              title="用逗号 / 顿号分隔；写标签名或标签编号都行，已有的标签不会重复添加"
            />
            <button
              type="button"
              aria-label="添加标签"
              disabled={parseTagList(addTagsDraft).length === 0}
              onClick={() => {
                onBatchAddTags(selectedIdList, parseTagList(addTagsDraft))
                setAddTagsDraft('')
              }}
            >
              添加
            </button>
          </div>

          <div className="batch-group">
            <span>减标签</span>
            <input
              type="text"
              value={removeTagsDraft}
              onChange={(e) => setRemoveTagsDraft(e.target.value)}
              placeholder="要移除的分类标签"
              aria-label="批量移除标签"
              title="用逗号 / 顿号分隔"
            />
            <button
              type="button"
              aria-label="移除标签"
              disabled={parseTagList(removeTagsDraft).length === 0}
              onClick={() => {
                onBatchRemoveTags(selectedIdList, parseTagList(removeTagsDraft))
                setRemoveTagsDraft('')
              }}
            >
              移除
            </button>
          </div>

          <span className="batch-sep" />

          {confirmDelete ? (
            <div className="batch-group">
              <span className="batch-danger-text">
                {refsToDelete > 0
                  ? `注意：有 ${refsToDelete} 处引用了这些事件（事件条件/效果/成就/结局），删除后会变成错误。`
                  : '删除后可以按 Ctrl+Z 撤销。'}
                确认删除 {selectedCount} 项？
              </span>
              <button type="button" className="danger" onClick={() => onBatchDelete(selectedIdList)}>
                确认删除
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
            </div>
          ) : (
            <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>
              批量删除
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="empty">
          {search || kindFilter !== 'all' || onlyIssues
            ? '没有符合条件的事件，试试清空筛选。'
            : '还没有事件。可用「写第一幕」创建开场，或导入已有作品。'}
        </div>
      ) : (
        <>
          <div className="event-table-scroll" role="region" aria-label="事件列表（可横向滚动）" tabIndex={0}>
          <table className="events">
            <thead>
              <tr>
                <th className="sel-col" style={{ width: 34 }} title="勾选 = 加入批量操作（不会改变启用状态）">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someFilteredSelected
                    }}
                    onChange={(e) => {
                      if (e.target.checked) onSelectFiltered(filteredIds)
                      else onUnselectFiltered(filteredIds)
                    }}
                    title="全选 / 取消全选（当前筛选结果）"
                    aria-label="全选当前筛选结果"
                  />
                </th>
                <th style={{ width: 84 }} title="勾选 = 启用；取消勾选 = 暂时停用（不删除）">
                  <span className="th-inline">
                    <input
                      type="checkbox"
                      checked={allEnabled}
                      ref={(el) => {
                        if (el) el.indeterminate = !allEnabled && someDisabled
                      }}
                      onChange={(e) => onSetAllEnabled(e.target.checked, filtered.map((x) => x.id))}
                      title="全部启用 / 全部停用（当前筛选结果）"
                      aria-label="全选启用或停用"
                    />
                    启用
                  </span>
                </th>
                <th style={{ width: 44 }}>状态</th>
                <th>标题</th>
                <th style={{ width: 84 }}>类型</th>
                <th style={{ width: 74 }}>年龄</th>
                <th style={{ width: 60 }}>权重</th>
                <th style={{ width: 130 }}>标签</th>
                <th>触发条件</th>
                <th>效果</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <EventRow
                  key={row.event.id}
                  event={row.event}
                  errors={row.errors}
                  warns={row.warns}
                  conditionText={row.conditionText}
                  effectsText={row.effectsText}
                  active={activeId === row.event.id}
                  selected={selectedIds.has(row.event.id)}
                  tagLabels={tagLabels}
                  onSelect={handleSelect}
                  onToggleEnabled={handleToggleEnabled}
                  onToggleSelect={handleToggleSelect}
                />
              ))}
            </tbody>
          </table>
          </div>
          <div className="pager">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
              上一页
            </button>
            <span className="muted small">
              第 {safePage} / {pageCount} 页，共 {filtered.length} 条
            </span>
            <button type="button" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>
              下一页
            </button>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              aria-label="每页显示条数"
            >
              <option value={50}>每页 50 条</option>
              <option value={100}>每页 100 条</option>
              <option value={200}>每页 200 条</option>
            </select>
            <span className="muted small">勾选可以跨页保留，批量操作对全部勾选生效。</span>
          </div>
        </>
      )}
    </div>
  )
})

function kindLabel(kind: EventDef['kind']): string {
  switch (kind) {
    case 'random':
      return '随机'
    case 'chapter':
      return '章节'
    case 'chain':
      return '链式'
    case 'flavor':
      return '氛围'
  }
}

interface EventRowProps {
  event: EventDef
  errors: number
  warns: number
  conditionText: string
  effectsText: string
  active: boolean
  selected: boolean
  tagLabels: Map<string, string>
  onSelect: (id: string) => void
  onToggleEnabled: (id: string, enabled: boolean) => void
  onToggleSelect: (id: string, selected: boolean) => void
}

/**
 * 事件表的一行。
 * 用 memo 包起来：父组件（勾选/翻页/改内容）重渲染时，props 没变的行不会重新渲染。
 * props 只传这一行需要的「原始值」+ 稳定回调（不传每行新建的对象，否则浅比较会全部失效）。
 */
const EventRow = memo(function EventRow({
  event: e,
  errors,
  warns,
  conditionText,
  effectsText,
  active,
  selected,
  tagLabels,
  onSelect,
  onToggleEnabled,
  onToggleSelect,
}: EventRowProps) {
  const disabled = e.enabled === false
  return (
    <tr
      tabIndex={0}
      aria-label={`编辑事件「${e.title || e.id}」`}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect(e.id)
        }
      }}
      className={`${active ? 'active' : ''}${disabled ? ' disabled' : ''}${selected ? ' selected' : ''}`}
      onClick={() => onSelect(e.id)}
    >
      <td className="sel-col" onClick={(ev) => ev.stopPropagation()}>
        <input
          type="checkbox"
          checked={selected}
          onChange={(ev) => onToggleSelect(e.id, ev.target.checked)}
          title="勾选 = 加入批量操作（不影响启用状态）"
          aria-label={`选择事件「${e.title || e.id}」`}
        />
      </td>
      <td onClick={(ev) => ev.stopPropagation()}>
        <input
          type="checkbox"
          checked={!disabled}
          onChange={(ev) => onToggleEnabled(e.id, ev.target.checked)}
          title={disabled ? '已停用：不会触发' : '已启用：点一下暂时停用'}
          aria-label={`启用开关「${e.title || e.id}」`}
        />
      </td>
      <td>
        {errors > 0 && <span className="badge err">{errors}</span>}
        {warns > 0 && <span className="badge warn">{warns}</span>}
        {errors === 0 && warns === 0 && <span className="badge ok">✓</span>}
      </td>
      <td>
        <div style={{ fontWeight: 600 }}>
          {e.title || '（未命名）'}
          {disabled && (
            <span className="chip" style={{ marginLeft: 6, color: 'var(--ink-3)' }}>
              已停用
            </span>
          )}
        </div>
        <div className="mono small muted">{e.id}</div>
      </td>
      <td className="small">{kindLabel(e.kind)}</td>
      <td className="small">
        {e.kind === 'chain' ? '随上文' : `${e.minAge ?? '—'}~${e.maxAge ?? '—'}`}
      </td>
      <td className="num small">{e.kind === 'chain' || e.kind === 'chapter' ? '—' : e.weight}</td>
      <td className="small">
        {(e.tags ?? []).slice(0, 3).map((t) => (
          <span key={t} className="chip tag" style={{ marginRight: 3 }}>
            {tagLabels.get(t) ?? t}
          </span>
        ))}
      </td>
      <td className="small">{e.kind === 'chain' && !e.checkChainRequires ? '直接进入' : conditionText}</td>
      <td className="small">{effectsText}</td>
    </tr>
  )
})
