import { useState } from 'react'
import type { Condition, ContentPack } from '../../core'
import { EventSelect } from './EventSelect'
import { CharacterSelect, MemorySelect } from './CharacterSelect'
import { MartialArtSelect } from './MartialArtSelect'

/**
 * 条件构建器：且/或分组 + 行式条件；保留空分组的逻辑含义。
 * - 即使 0/1 条，也保留用户选的「且/或」模式
 * - 支持：属性 / 年龄 / 标签 / 事件经历 / 选项经历 / 成就 / 剧情开关 / 概率
 * - 混合且/或可视化编辑；NOT 保留经过结构检查的 JSON 精修入口
 */

type Mode = 'all' | 'any'
const OP_LABEL: Record<string, string> = {
  '>': '>',
  '>=': '≥',
  '<': '<',
  '<=': '≤',
  '==': '=',
  '!=': '≠',
}

type SimpleLeaf = Extract<
  Condition,
  | { attr: string }
  | { age: string }
  | { flag: string }
  | { tag: string }
  | { noTag: string }
  | { martialArt: string }
  | { noMartialArt: string }
  | { eventDone: string }
  | { eventNotDone: string }
  | { choiceDone: string }
  | { choiceNotDone: string }
  | { achievement: string }
  | { origin: string }
  | { talent: string }
  | { item: string }
  | { relation: string }
  | { memory: string }
  | { noMemory: string }
  | { chance: number }
>

const isSimpleLeaf = (c: Condition): boolean =>
  'attr' in c ||
  'age' in c ||
  'flag' in c ||
  'tag' in c ||
  'noTag' in c ||
  'martialArt' in c ||
  'noMartialArt' in c ||
  'eventDone' in c ||
  'eventNotDone' in c ||
  'choiceDone' in c ||
  'choiceNotDone' in c ||
  'achievement' in c ||
  'origin' in c ||
  'talent' in c ||
  'item' in c ||
  'relation' in c ||
  'memory' in c ||
  'noMemory' in c ||
  'chance' in c

function leafKind(c: SimpleLeaf): string {
  if ('attr' in c) return 'attr'
  if ('age' in c) return 'age'
  if ('flag' in c) return 'flag'
  if ('tag' in c) return 'tag'
  if ('noTag' in c) return 'noTag'
  if ('martialArt' in c) return 'martialArt'
  if ('noMartialArt' in c) return 'noMartialArt'
  if ('eventDone' in c) return 'eventDone'
  if ('eventNotDone' in c) return 'eventNotDone'
  if ('choiceDone' in c) return 'choiceDone'
  if ('choiceNotDone' in c) return 'choiceNotDone'
  if ('achievement' in c) return 'achievement'
  if ('origin' in c) return 'origin'
  if ('talent' in c) return 'talent'
  if ('item' in c) return 'item'
  if ('relation' in c) return 'relation'
  if ('memory' in c) return 'memory'
  if ('noMemory' in c) return 'noMemory'
  if ('chance' in c) return 'chance'
  return 'attr'
}

function defaultLeaf(kind: string, pack: ContentPack): SimpleLeaf {
  const firstAttr = pack.attrs[0]?.id ?? 'wugong'
  const firstChoiceEvent = pack.events.find((e) => (e.choices?.length ?? 0) > 0)
  switch (kind) {
    case 'age':
      return { age: '>=', value: 18 }
    case 'flag':
      return { flag: '', value: true }
    case 'tag':
      return { tag: '' }
    case 'noTag':
      return { noTag: '' }
    case 'martialArt':
      return { martialArt: pack.martialArts?.[0]?.id ?? '' }
    case 'noMartialArt':
      return { noMartialArt: pack.martialArts?.[0]?.id ?? '' }
    case 'eventDone':
      return { eventDone: '' }
    case 'eventNotDone':
      return { eventNotDone: '' }
    case 'choiceDone':
      return { choiceDone: firstChoiceEvent ? `${firstChoiceEvent.id}:${firstChoiceEvent.choices![0].id}` : '' }
    case 'choiceNotDone':
      return { choiceNotDone: firstChoiceEvent ? `${firstChoiceEvent.id}:${firstChoiceEvent.choices![0].id}` : '' }
    case 'achievement':
      return { achievement: pack.achievements?.[0]?.id ?? '' }
    case 'origin':
      return { origin: pack.origins?.[0]?.id ?? '' }
    case 'talent':
      return { talent: pack.talents?.[0]?.id ?? '' }
    case 'item':
      return { item: '' }
    case 'relation':
      return { relation: pack.characters?.[0]?.id ?? '师父', op: '>=', value: 50 }
    case 'memory':
      return { memory: pack.characters?.flatMap((c) => c.memories)[0]?.id ?? '' }
    case 'noMemory':
      return { noMemory: pack.characters?.flatMap((c) => c.memories)[0]?.id ?? '' }
    case 'chance':
      return { chance: 0.5 }
    default:
      return { attr: firstAttr, op: '>=', value: 10 }
  }
}

/** JSON 精修也须检查结构；合法 JSON（如 null/数字）并不一定是条件。 */
function validCondition(value: unknown, depth = 0): value is Condition {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 64) return false
  const c = value as Record<string, unknown>
  const keys = Object.keys(c)
  const only = (...allowed: string[]) => keys.every((key) => allowed.includes(key))
  if ('all' in c || 'any' in c) {
    const mode = 'all' in c ? 'all' : 'any'
    return only(mode) && Array.isArray(c[mode]) && c[mode].every((row) => validCondition(row, depth + 1))
  }
  if ('not' in c) return only('not') && validCondition(c.not, depth + 1)
  const ops = ['>', '>=', '<', '<=', '==', '!=']
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n)
  if ('attr' in c || 'relation' in c) {
    const field = 'attr' in c ? 'attr' : 'relation'
    return only(field, 'op', 'value') && typeof c[field] === 'string' && typeof c.op === 'string' && ops.includes(c.op) && finite(c.value)
  }
  if ('age' in c) return only('age', 'value') && typeof c.age === 'string' && ops.includes(c.age) && finite(c.value)
  if ('flag' in c) return only('flag', 'value') && typeof c.flag === 'string' && (c.value === undefined || typeof c.value === 'boolean')
  if ('chance' in c) return only('chance') && typeof c.chance === 'number' && c.chance >= 0 && c.chance <= 1
  return keys.length === 1 && ['tag', 'noTag', 'martialArt', 'noMartialArt', 'eventDone', 'eventNotDone', 'choiceDone', 'choiceNotDone', 'achievement', 'origin', 'talent', 'item', 'memory', 'noMemory'].some((field) => typeof c[field] === 'string')
}

export function ConditionEditor({
  value,
  onChange,
  pack,
  depth = 0,
}: {
  value: Condition | undefined
  onChange: (value: Condition | undefined) => void
  pack: ContentPack
  depth?: number
}) {
  const [jsonError, setJsonError] = useState('')
  // ---- 解析现有条件 ----
  let mode: Mode = 'all'
  let rows: Condition[] = []
  let advanced = false
  if (value) {
    if ('all' in value || 'any' in value) {
      const arr = 'all' in value ? value.all : value.any
      mode = 'all' in value ? 'all' : 'any'
      rows = arr
    } else if (isSimpleLeaf(value)) {
      rows = [value as SimpleLeaf]
    } else {
      advanced = true
    }
  }

  // 始终保留模式：1 条也输出 { all: [x] } / { any: [x] }，这样「或」不会在加第二条时变回「且」
  const emit = (nextRows: Condition[], nextMode: Mode = mode) => {
    onChange({ [nextMode]: nextRows } as Condition)
  }

  if (advanced) {
    return (
      <div className="col">
        <div className="note">
          这个条件使用了「非」或特殊结构，保留原文供精修。普通「且/或」可以直接用分组配置。
        </div>
        <textarea
          aria-label="条件源码"
          className="mono"
          rows={6}
          defaultValue={JSON.stringify(value, null, 2)}
          onBlur={(e) => {
            try {
              const parsed: unknown = JSON.parse(e.target.value)
              if (!validCondition(parsed)) throw new Error('条件结构不正确')
              setJsonError('')
              onChange(parsed)
            } catch {
              setJsonError('格式或条件结构不正确，原条件仍保留。请检查后再离开输入框。')
            }
          }}
        />
        {jsonError && <div className="small" role="alert" style={{ color: 'var(--err)' }}>{jsonError}</div>}
        <div>
          <button onClick={() => onChange(undefined)}>清空条件</button>
        </div>
      </div>
    )
  }

  return (
    <div className="col condition-builder">
      <div className="row">
        <div className="cond-mode">
          <button className={mode === 'all' ? 'active' : ''} onClick={() => emit(rows, 'all')}>
            全部满足（且）
          </button>
          <button className={mode === 'any' ? 'active' : ''} onClick={() => emit(rows, 'any')}>
            满足其一（或）
          </button>
        </div>
        <span className="muted small">
          {rows.length === 0
            ? mode === 'all' ? '无条件（总是满足）' : '空的「或」组（不会满足，请添加条件）'
            : rows.length === 1
              ? `1 条条件，按「${mode === 'all' ? '且' : '或'}」计算（再加一条即生效）`
              : `${rows.length} 条`}
        </span>
      </div>
      {rows.map((row, i) => !isSimpleLeaf(row) ? (
        <div className="condition-group" key={i}>
          <div className="row condition-group-heading">
            <span>条件分组 · 第 {depth + 1} 层</span>
            <button className="ghost danger" aria-label="删除整个条件分组" onClick={() => emit(rows.filter((_, j) => j !== i))}>删除分组</button>
          </div>
          <ConditionEditor value={row} pack={pack} depth={depth + 1} onChange={(next) => {
            const arr = [...rows]
            if (next) arr[i] = next
            else arr.splice(i, 1)
            emit(arr)
          }} />
        </div>
      ) : (
        <div className="cond-row" key={i}>
          <select
            aria-label="条件类型"
            value={leafKind(row as SimpleLeaf)}
            onChange={(e) => {
              const next = [...rows]
              next[i] = defaultLeaf(e.target.value, pack)
              emit(next)
            }}
          >
            <option value="attr">属性</option>
            <option value="age">年龄</option>
            <option value="tag">拥有标签</option>
            <option value="noTag">没有标签</option>
            <option value="martialArt">已掌握武学</option>
            <option value="noMartialArt">未掌握武学</option>
            <option value="eventDone">经历过事件</option>
            <option value="eventNotDone">没经历过事件</option>
            <option value="choiceDone">经历过某个选项</option>
            <option value="choiceNotDone">没经历过某个选项</option>
            <option value="achievement">获得成就</option>
            <option value="origin">出身是</option>
            <option value="talent">拥有天赋</option>
            <option value="item">拥有物品</option>
            <option value="relation">与某人的关系</option>
            <option value="memory">记得共同经历</option>
            <option value="noMemory">没有这段记忆</option>
            <option value="flag">剧情开关</option>
            <option value="chance">随机概率</option>
          </select>
          {renderLeaf(row as SimpleLeaf, (next) => {
            const arr = [...rows]
            arr[i] = next
            emit(arr)
          }, pack)}
          <button className="ghost danger" title="删除这一条" onClick={() => emit(rows.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <div className="row">
        <button onClick={() => emit([...rows, defaultLeaf('attr', pack)])}>+ 添加条件</button>
        {depth < 3 && <button onClick={() => emit([...rows, { any: [defaultLeaf('tag', pack)] }])}>+ 添加分组</button>}
        {value && <button className="ghost" onClick={() => onChange(undefined)}>清空条件</button>}
      </div>
    </div>
  )
}

function renderLeaf(row: SimpleLeaf, set: (next: SimpleLeaf) => void, pack: ContentPack) {
  const kind = leafKind(row)
  if (kind === 'attr') {
    const c = row as { attr: string; op: string; value: number }
    return (
      <>
        <select value={c.attr} onChange={(e) => set({ attr: e.target.value, op: c.op as never, value: c.value })}>
          {pack.attrs.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select value={c.op} onChange={(e) => set({ attr: c.attr, op: e.target.value as never, value: c.value })}>
          {Object.entries(OP_LABEL).map(([op, label]) => (
            <option key={op} value={op}>
              {label}
            </option>
          ))}
        </select>
        <input type="number" style={{ width: 80 }} value={c.value} onChange={(e) => set({ attr: c.attr, op: c.op as never, value: Number(e.target.value) })} />
      </>
    )
  }
  if (kind === 'age') {
    const c = row as { age: string; value: number }
    return (
      <>
        <span className="muted small">年龄</span>
        <select value={c.age} onChange={(e) => set({ age: e.target.value as never, value: c.value })}>
          {Object.entries(OP_LABEL).map(([op, label]) => (
            <option key={op} value={op}>
              {label}
            </option>
          ))}
        </select>
        <input type="number" style={{ width: 80 }} value={c.value} onChange={(e) => set({ age: c.age as never, value: Number(e.target.value) })} />
      </>
    )
  }
  if (kind === 'flag') {
    const c = row as { flag: string; value?: boolean }
    return (
      <>
        <input type="text" style={{ width: 140 }} value={c.flag} placeholder="开关名，如：救过她" onChange={(e) => set({ flag: e.target.value, value: c.value ?? true })} />
        <select value={c.value === false ? 'false' : 'true'} onChange={(e) => set({ flag: c.flag, value: e.target.value === 'true' })}>
          <option value="true">为真</option>
          <option value="false">为假</option>
        </select>
      </>
    )
  }
  if (kind === 'tag' || kind === 'noTag') {
    const c = row as unknown as Record<string, string>
    const current = c[kind] ?? ''
    return (
      <select value={current} onChange={(e) => set({ [kind]: e.target.value } as never)}>
        <option value="">（选择标签）</option>
        {(pack.tags ?? []).map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    )
  }
  if (kind === 'eventDone' || kind === 'eventNotDone') {
    const c = row as unknown as Record<string, string>
    const current = c[kind] ?? ''
    return (
      <EventSelect
        pack={pack}
        name="选择事件（经历过）"
        value={current}
        onChange={(id) => set({ [kind]: id } as never)}
        emptyLabel="（选择事件）"
      />
    )
  }
  if (kind === 'choiceDone' || kind === 'choiceNotDone') {
    const c = row as unknown as Record<string, string>
    const current = c[kind] ?? ''
    const [evId, chId] = current.split(':')
    const ev = pack.events.find((e) => e.id === evId)
    return (
      <>
        <EventSelect
          pack={pack}
          name="选择事件（选项所属）"
          onlyWithChoices
          value={evId ?? ''}
          onChange={(id) => {
            const nextEv = pack.events.find((x) => x.id === id)
            const firstChoice = nextEv?.choices?.[0]?.id ?? ''
            set({ [kind]: `${id}:${firstChoice}` } as never)
          }}
          emptyLabel="（选择事件）"
        />
        <select value={chId ?? ''} onChange={(e) => set({ [kind]: `${evId}:${e.target.value}` } as never)}>
          {!ev && <option value="">（先选事件）</option>}
          {(ev?.choices ?? []).map((ch) => (
            <option key={ch.id} value={ch.id}>
              {ch.text || ch.id}
            </option>
          ))}
        </select>
      </>
    )
  }
  if (kind === 'achievement') {
    const c = row as { achievement: string }
    return (
      <select value={c.achievement} onChange={(e) => set({ achievement: e.target.value })}>
        <option value="">（选择成就）</option>
        {(pack.achievements ?? []).map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    )
  }
  if (kind === 'origin') {
    const c = row as { origin: string }
    return (
      <select value={c.origin} onChange={(e) => set({ origin: e.target.value })}>
        <option value="">（选择出身）</option>
        {(pack.origins ?? []).map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    )
  }
  if (kind === 'talent') {
    const c = row as { talent: string }
    return (
      <select value={c.talent} onChange={(e) => set({ talent: e.target.value })}>
        <option value="">（选择天赋）</option>
        {(pack.talents ?? []).map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    )
  }
  if (kind === 'item') {
    const c = row as { item: string }
    return (
      <>
        <input
          type="text"
          style={{ width: 170 }}
          value={c.item}
          placeholder="物品名，如：还魂丹"
          onChange={(e) => set({ item: e.target.value })}
        />
        <span className="muted small">（和「获得物品」效果里填的名字一致）</span>
      </>
    )
  }
  if (kind === 'relation') {
    const c = row as { relation: string; op: string; value: number }
    return (
      <>
        <span className="muted small">与</span>
        <CharacterSelect pack={pack} value={c.relation} onChange={(id) => set({ relation: id, op: c.op as never, value: c.value })} />
        <span className="muted small">的关系</span>
        <select value={c.op} onChange={(e) => set({ relation: c.relation, op: e.target.value as never, value: c.value })}>
          {Object.entries(OP_LABEL).map(([op, label]) => (
            <option key={op} value={op}>
              {label}
            </option>
          ))}
        </select>
        <input
          type="number"
          style={{ width: 80 }}
          value={c.value}
          onChange={(e) => set({ relation: c.relation, op: c.op as never, value: Number(e.target.value) })}
        />
        <span className="muted small">（和「改变关系」效果里的人名一致；越高越亲近）</span>
      </>
    )
  }
  if ('memory' in row || 'noMemory' in row) {
    const field = 'memory' in row ? 'memory' : 'noMemory'
    return <MemorySelect pack={pack} value={'memory' in row ? row.memory : row.noMemory} onChange={(id) => set({ [field]: id } as SimpleLeaf)} />
  }
  if ('martialArt' in row) return <MartialArtSelect pack={pack} value={row.martialArt} onChange={(martialArt) => set({ martialArt })} />
  if ('noMartialArt' in row) return <MartialArtSelect pack={pack} value={row.noMartialArt} onChange={(noMartialArt) => set({ noMartialArt })} />
  const c = row as { chance: number }
  return (
    <>
      <span className="muted small">概率</span>
      <input type="number" min={0} max={100} step={1} style={{ width: 80 }} value={Math.round(c.chance * 100)} onChange={(e) => set({ chance: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })} />
      <span className="muted small">%</span>
    </>
  )
}

export type { SimpleLeaf }
export { isSimpleLeaf }
