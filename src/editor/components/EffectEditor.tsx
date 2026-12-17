import { createContext, useContext, useState } from 'react'
import type { Condition, ContentPack, Effect } from '../../core'
import { ConditionEditor } from './ConditionEditor'
import { EventSelect } from './EventSelect'
import { characterName, martialArtName, memoryDefinition } from '../../core'
import { CharacterSelect, MemorySelect } from './CharacterSelect'
import { MartialArtSelect } from './MartialArtSelect'

// 作品开局等其他表单仍用原有的完整效果菜单。
export const EditingEvent = createContext<string | null>(null)

interface Props {
  value: Effect[]
  onChange: (value: Effect[]) => void
  pack: ContentPack
  depth?: number
  sharedOnly?: boolean
}

const ATTR_OPS = new Set(['addAttr', 'setAttr', 'clampAttr'])
const TAG_OPS = new Set(['addTag', 'removeTag'])

/** 「+ 添加效果」下拉的固定选项（模块级常量：避免每次渲染重建这批 option 元素） */
const ADD_EFFECT_OPTIONS: { value: string; label: string }[] = [
  { value: 'addAttr', label: '加减属性' },
  { value: 'setAttr', label: '设置属性' },
  { value: 'clampAttr', label: '把属性限制在上下限内' },
  { value: 'addTag', label: '获得状态标签' },
  { value: 'removeTag', label: '移除状态标签' },
  { value: 'learnMartialArt', label: '学会武学' },
  { value: 'forgetMartialArt', label: '失去武学' },
  { value: 'setFlag', label: '设置剧情开关' },
  { value: 'addItem', label: '获得物品（显示在游戏状态栏）' },
  { value: 'addRelation', label: '改变与某人的关系（显示在游戏状态栏）' },
  { value: 'remember', label: '记住一段共同经历' },
  { value: 'forgetMemory', label: '放下这段记忆（不再满足记忆条件）' },
  { value: 'triggerEvent', label: '引出另一个事件' },
  { value: 'log', label: '记一笔人生经历（会出现在结局回顾里）' },
  { value: 'endGame', label: '进入结局' },
]
const ADD_EFFECT_OPTION_NODES = ADD_EFFECT_OPTIONS.map((o) => (
  <option key={o.value} value={o.value}>
    {o.label}
  </option>
))

/** 效果行开头的徽章：一律用中文，不暴露内部操作码 */
const BRANCH_OPTIONS = ADD_EFFECT_OPTION_NODES.filter(node => node.key !== 'triggerEvent')
const OP_LABEL: Record<string, string> = {
  addAttr: '属性',
  setAttr: '设属性',
  clampAttr: '限制',
  setFlag: '开关',
  addTag: '标签',
  removeTag: '去标签',
  learnMartialArt: '学会',
  forgetMartialArt: '失去',
  addItem: '物品',
  addRelation: '关系',
  remember: '记忆',
  forgetMemory: '放下',
  triggerEvent: '后续',
  log: '编年史',
  endGame: '结局',
  branch: '分支',
}

export function defaultEffect(op: string, pack: ContentPack): Effect {
  const attr = pack.attrs[0]?.id ?? 'wugong'
  const tag = pack.tags?.[0]?.id ?? ''
  const eventId = pack.events[0]?.id ?? ''
  const endingId = pack.endings[0]?.id ?? ''
  switch (op) {
    case 'addAttr':
      return { op: 'addAttr', attr, value: 5 }
    case 'setAttr':
      return { op: 'setAttr', attr, value: 50 }
    case 'clampAttr': {
      const def = pack.attrs.find((a) => a.id === attr)
      return { op: 'clampAttr', attr, min: def?.min, max: def?.max }
    }
    case 'setFlag':
      return { op: 'setFlag', flag: '', value: true }
    case 'addTag':
      return { op: 'addTag', tag }
    case 'removeTag':
      return { op: 'removeTag', tag }
    case 'learnMartialArt':
    case 'forgetMartialArt':
      return { op, martialArtId: pack.martialArts?.[0]?.id ?? '' }
    case 'addItem':
      return { op: 'addItem', item: 'item', count: 1 }
    case 'addRelation':
      return { op: 'addRelation', npc: pack.characters?.[0]?.id ?? '某人', value: 5 }
    case 'remember':
    case 'forgetMemory':
      return { op, memoryId: pack.characters?.flatMap((c) => c.memories)[0]?.id ?? '' }
    case 'triggerEvent':
      return { op: 'triggerEvent', eventId }
    case 'log':
      return { op: 'log', text: '写一句会被记进编年史的话' }
    case 'endGame':
      return { op: 'endGame', endingId }
    default:
      return { op: 'branch', when: { chance: 0.5 }, then: [], else: [] }
  }
}

/** 人类可读的效果摘要（表格/调试用） */
export function describeEffect(e: Effect, pack: ContentPack): string {
  const attrName = (id: string) => pack.attrs.find((a) => a.id === id)?.name ?? id
  const tagName = (id: string) => pack.tags?.find((t) => t.id === id)?.name ?? id
  const eventTitle = (id: string) => pack.events.find((x) => x.id === id)?.title ?? id
  const endingTitle = (id: string) => pack.endings.find((x) => x.id === id)?.title ?? id
  switch (e.op) {
    case 'addAttr':
      return `${attrName(e.attr)} ${e.value >= 0 ? '+' : ''}${e.value}`
    case 'setAttr':
      return `${attrName(e.attr)} 设为 ${e.value}`
    case 'clampAttr':
      return `${attrName(e.attr)} 限制在范围内`
    case 'setFlag':
      return `剧情开关「${e.flag}」设为${e.value === false ? '假' : '真'}`
    case 'addTag':
      return `获得「${tagName(e.tag)}」`
    case 'removeTag':
      return `失去「${tagName(e.tag)}」`
    case 'learnMartialArt':
    case 'forgetMartialArt':
      return `${e.op === 'learnMartialArt' ? '学会' : '失去'}「${martialArtName(pack, e.martialArtId) || '未选择武学'}」`
    case 'addItem':
      return `获得物品「${e.item}」×${e.count ?? 1}`
    case 'addRelation':
      return `与「${characterName(pack, e.npc)}」关系 ${e.value >= 0 ? '+' : ''}${e.value}`
    case 'remember':
    case 'forgetMemory':
      return `${e.op === 'remember' ? '记住' : '放下'}「${memoryDefinition(pack, e.memoryId)?.memory.title ?? e.memoryId}」`
    case 'triggerEvent':
      return `触发事件「${eventTitle(e.eventId)}」`
    case 'log':
      return `记一笔：${e.text.slice(0, 14)}${e.text.length > 14 ? '…' : ''}`
    case 'endGame':
      return `进入结局「${endingTitle(e.endingId)}」`
    case 'branch':
      return '条件分支'
  }
}

export function EffectEditor({ value, onChange, pack, depth = 0, sharedOnly }: Props) {
  const source = useContext(EditingEvent)
  const [choosing, setChoosing] = useState(false)
  const linked = value.flatMap(e => e.op === 'triggerEvent' ? [e.eventId] : [])
  const update = (i: number, next: Effect) => {
    const arr = [...value]
    arr[i] = next
    onChange(arr)
  }
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i))

  return (
    <div className="col">
      {value.length === 0 && <div className="muted small">暂无效果</div>}
      {value.map((e, i) => (
        <EffectRow key={i} effect={e} onChange={(next) => update(i, next)} onRemove={() => remove(i)} pack={pack} depth={depth} />
      ))}
      <div className="row">
        <select
          aria-label="添加效果"
          value=""
          onChange={(ev) => {
            if (ev.target.value) onChange([...value, defaultEffect(ev.target.value, pack)])
          }}
        >
          <option value="">+ 添加效果…</option>
          {source ? BRANCH_OPTIONS : ADD_EFFECT_OPTION_NODES}
          {depth < 1 && <option value="branch">按条件分两种情况</option>}
        </select>
        {source && !sharedOnly && <button aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
          {choosing ? '取消选择' : '+ 添加后续'}
        </button>}
      </div>
      {source && choosing && !sharedOnly && <EventSelect pack={pack} name="分支后续" value=""
        emptyLabel="选择要接续的事件" excludeIds={[source, ...linked]}
        onChange={id => {
          if (!id) return
          onChange([...value, { op: 'triggerEvent', eventId: id }])
          setChoosing(false)
        }} />}
    </div>
  )
}

function EffectRow({
  effect,
  onChange,
  onRemove,
  pack,
  depth,
}: {
  effect: Effect
  onChange: (next: Effect) => void
  onRemove: () => void
  pack: ContentPack
  depth: number
}) {
  const source = useContext(EditingEvent)
  const attrOptions = pack.attrs.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ))
  const tagOptions = (pack.tags ?? []).map((t) => (
    <option key={t.id} value={t.id}>
      {t.name}
    </option>
  ))
  const endingOptions = pack.endings.map((e) => (
    <option key={e.id} value={e.id}>
      {e.title}
    </option>
  ))

  const set = (next: Effect) => onChange(next)

  let body: React.ReactNode = null
  if (effect.op === 'addAttr' || effect.op === 'setAttr' || effect.op === 'clampAttr') {
    const e = effect
    body = (
      <>
        <span className="muted small">{e.op === 'addAttr' ? '加减' : e.op === 'setAttr' ? '设为' : '限制在'}</span>
        <select value={e.attr} onChange={(ev) => set({ ...e, attr: ev.target.value } as Effect)}>
          {attrOptions}
        </select>
        {e.op !== 'clampAttr' ? (
          <input
            type="number"
            style={{ width: 90 }}
            value={e.value}
            onChange={(ev) => set({ ...e, value: Number(ev.target.value) } as Effect)}
          />
        ) : (
          <>
            <input
              type="number"
              style={{ width: 80 }}
              placeholder="最小"
              value={e.min ?? ''}
              onChange={(ev) => set({ ...e, min: ev.target.value === '' ? undefined : Number(ev.target.value) } as Effect)}
            />
            <span className="muted small">~</span>
            <input
              type="number"
              style={{ width: 80 }}
              placeholder="最大"
              value={e.max ?? ''}
              onChange={(ev) => set({ ...e, max: ev.target.value === '' ? undefined : Number(ev.target.value) } as Effect)}
            />
            <span className="muted small">（留空 = 用属性自身上下限）</span>
          </>
        )}
      </>
    )
  } else if (effect.op === 'addTag' || effect.op === 'removeTag') {
    const e = effect
    body = (
      <>
        <span className="muted small">{e.op === 'addTag' ? '获得' : '移除'}</span>
        <select value={e.tag} onChange={(ev) => set({ ...e, tag: ev.target.value } as Effect)}>
          <option value="">（选择标签）</option>
          {tagOptions}
        </select>
      </>
    )
  } else if (effect.op === 'learnMartialArt' || effect.op === 'forgetMartialArt') {
    body = <MartialArtSelect pack={pack} value={effect.martialArtId} onChange={(martialArtId) => set({ ...effect, martialArtId })} />
  } else if (effect.op === 'setFlag') {
    body = (
      <>
        <span className="muted small">剧情开关</span>
        <input
          type="text"
          style={{ width: 130 }}
          value={effect.flag}
          placeholder="开关名，如：救过她"
          onChange={(ev) => set({ ...effect, flag: ev.target.value })}
        />
        <select value={effect.value === false ? 'false' : 'true'} onChange={(ev) => set({ ...effect, value: ev.target.value === 'true' })}>
          <option value="true">设为真</option>
          <option value="false">设为假</option>
        </select>
        <span className="muted small">（条件里可以检查它）</span>
      </>
    )
  } else if (effect.op === 'addItem') {
    body = (
      <>
        <span className="muted small">物品</span>
        <input type="text" style={{ width: 120 }} value={effect.item} onChange={(ev) => set({ ...effect, item: ev.target.value })} />
        <input
          type="number"
          style={{ width: 70 }}
          value={effect.count ?? 1}
          onChange={(ev) => set({ ...effect, count: Number(ev.target.value) })}
        />
        <span className="muted small">（名字就是玩家看到的物品名，会显示在游戏状态栏）</span>
      </>
    )
  } else if (effect.op === 'addRelation') {
    body = (
      <>
        <span className="muted small">与</span>
        <CharacterSelect pack={pack} value={effect.npc} onChange={(id) => set({ ...effect, npc: id })} />
        <span className="muted small">关系</span>
        <input
          type="number"
          style={{ width: 70 }}
          value={effect.value}
          onChange={(ev) => set({ ...effect, value: Number(ev.target.value) })}
        />
        <span className="muted small">（会显示在游戏状态栏；数值越高越亲近，负数表示疏远）</span>
      </>
    )
  } else if (effect.op === 'remember' || effect.op === 'forgetMemory') {
    body = <MemorySelect pack={pack} value={effect.memoryId} onChange={(id) => set({ ...effect, memoryId: id })} />
  } else if (effect.op === 'triggerEvent') {
    body = (
      <>

        <EventSelect
          pack={pack}
          name="选择要触发的事件"
          excludeIds={source ? [source] : undefined}
          value={effect.eventId}
          onChange={(id) => set({ ...effect, eventId: id })}
          emptyLabel="（选择事件）"
        />
      </>
    )
  } else if (effect.op === 'log') {
    body = <input className="grow" type="text" value={effect.text} placeholder="记进人生编年史的一句话" onChange={(ev) => set({ ...effect, text: ev.target.value })} />
  } else if (effect.op === 'endGame') {
    body = (
      <>
        <span className="muted small">结束并进入</span>
        <select value={effect.endingId} onChange={(ev) => set({ ...effect, endingId: ev.target.value })}>
          <option value="">（选择结局）</option>
          {endingOptions}
        </select>
      </>
    )
  } else if (effect.op === 'branch') {
    body = (
      <div className="grow">
        <div className="row small muted">条件分支：满足条件走「是」，否则走「否」</div>
        <ConditionEditor value={effect.when} onChange={(when) => set({ ...effect, when: when ?? { chance: 1 }, then: effect.then, else: effect.else })} pack={pack} />
        <div className="nest">
          <div className="small muted">是 →</div>
          <EffectEditor value={effect.then} onChange={(then) => set({ ...effect, then })} pack={pack} depth={depth + 1} />
          <div className="small muted" style={{ marginTop: 6 }}>
            否 →
          </div>
          <EffectEditor value={effect.else ?? []} onChange={(els) => set({ ...effect, else: els })} pack={pack} depth={depth + 1} />
        </div>
      </div>
    )
  }

  return (
    <div className="eff-row">
      <span className="chip">{OP_LABEL[effect.op] ?? effect.op}</span>
      {body}
      <button className="ghost danger" onClick={onRemove} title="删除">
        ×
      </button>
    </div>
  )
}
