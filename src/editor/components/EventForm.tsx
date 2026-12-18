import { useEffect, useMemo, useRef, useState } from 'react'
import { BattleEditor } from './BattleEditor'
import type { ChoiceDef, ContentPack, EventDef, LintIssue } from '../../core'
import { describeCondition, LifeEngine, renderText } from '../../core'
import { findEventReferences } from '../references'
import { uniqueId } from '../store'
import { ConditionEditor } from './ConditionEditor'
import { EventFlow, SharedRoutes } from './EventFlow'
import { EditingEvent, EffectEditor } from './EffectEditor'


interface Props {
  pack: ContentPack
  event: EventDef
  issues: LintIssue[]
  onChange: (patch: Partial<EventDef>) => void
  onDelete: () => void
  onDuplicate: () => void
  onClose: () => void
  onOpenEvent?: (id: string) => void
  onTrial?: () => void
  syncMessage?: string
  onSync?: () => void
}

const KINDS: { value: EventDef['kind']; label: string }[] = [
  { value: 'random', label: '随机事件（按权重出现）' },
  { value: 'chapter', label: '章节事件（到年龄必发生）' },
  { value: 'chain', label: '链式事件（由别的故事引出）' },
  { value: 'flavor', label: '氛围事件（只有文字）' },
]

const KIND_HELP: Record<EventDef['kind'], string> = {
  random: '按权重满足条件就可随机出现。若必须先经历上文，请选链式事件。',
  chapter: '到最小年龄后每年强制发生（优先级会自动设为 100）；可用「只发生一次」限制重演。',
  chain: '仅由上文引出，沿用上文年龄，不参加年度抽取。',
  flavor: '只有正文、通常没有选项和效果；适合做过渡或氛围描写。',
}

export function EventForm({ pack, event, issues, onChange, onDelete, onDuplicate, onClose, onOpenEvent, onTrial, syncMessage, onSync }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  // 「共同后续」默认折叠；折叠时不挂载内容（1000 事件时能省掉上千个 option 的重渲染）
  const [routesOpen, setRoutesOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const references = useMemo(() => findEventReferences(pack, [event.id]), [pack, event.id])

  // 切换事件时把表单滚回顶部（编辑视图的滚动容器是 .main；旧版右侧栏是 .detail）
  useEffect(() => {
    const scroller = rootRef.current?.closest('.detail, .main')
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0
  }, [])

  const updateChoice = (i: number, patch: Partial<ChoiceDef>) => {
    const choices = [...(event.choices ?? [])]
    choices[i] = { ...choices[i], ...patch }
    onChange({ choices })
  }
  const removeChoice = (i: number) => {
    const c = (event.choices ?? [])[i]
    if (!confirm(`删除选项「${c?.text || c?.id}」？（Ctrl+Z 可撤销）`)) return
    const choices = (event.choices ?? []).filter((_, j) => j !== i)
    onChange({ choices: choices.length ? choices : undefined })
  }
  const addChoice = () => {
    const choices = [...(event.choices ?? [])]
    const id = uniqueId('c', choices.map((c) => c.id))
    choices.push({ id, text: '', effects: [] })
    onChange({ choices })
  }

  /** 切换类型时自动给默认权重/优先级，避免「章节事件不触发」这类静默配错 */
  const changeKind = (kind: EventDef['kind']) => {
    const patch: Partial<EventDef> = { kind }
    if (kind === 'chapter') {
      patch.weight = 0
      patch.priority = 100
    } else if (kind === 'chain') {
      patch.weight = 0
      patch.priority = 0
      patch.checkChainRequires = true
    } else if (kind === 'random' || kind === 'flavor') {
      if ((event.weight ?? 0) <= 0) patch.weight = 10
      if ((event.priority ?? 0) >= 100) patch.priority = 0
    }
    onChange(patch)
  }

  /** 在光标位置插入变量，选中文字时替换选区，然后恢复光标。 */
  const insertVariable = (text: string) => {
    const from = textRef.current?.selectionStart ?? event.text.length
    const to = textRef.current?.selectionEnd ?? from
    onChange({ text: event.text.slice(0, from) + text + event.text.slice(to) })
    requestAnimationFrame(() => {
      textRef.current?.focus()
      textRef.current?.setSelectionRange(from + text.length, from + text.length)
    })
  }

  return (
    <EditingEvent.Provider value={event.id}>
    <div ref={rootRef} className="event-draft">
      <div className="row event-form-heading" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <div>
          <div className="small muted">编辑事件</div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{event.title || event.id}</div>
        </div>
        <div className="row">
          {onTrial && <button className="primary" onClick={onTrial}>定点试演</button>}
          <button aria-pressed={previewOpen} onClick={() => setPreviewOpen((v) => !v)}>{previewOpen ? '收起预览' : '阅读预览'}</button>
          <button onClick={onDuplicate}>复制</button>
          <button className="danger" onClick={onDelete} aria-label="删除事件">
            删除
          </button>
          <button onClick={onClose}>关闭</button>
        </div>
      </div>

      <nav aria-label="事件编辑导航" className="draft-nav">
        {['概览', '正文', '触发', '选项', '后续'].map((label, index) =>
          <button key={label} onClick={() => {
            const root = rootRef.current
            const target = index ? root?.querySelectorAll('.draft-step')[index - 1] : root
            target?.scrollIntoView({ block: 'start' })
            if (index === 4) setRoutesOpen(true)
          }}>{label}</button>)}
      </nav>
      {previewOpen && <EventPreview pack={pack} event={event} />}
      {syncMessage && <div className="sync-inline"><span role="status">{syncMessage}</span><button className="ghost" onClick={onSync}>同步详情</button></div>}

      {references.length > 0 && <details className="reference-panel"><summary>被 {references.length} 处引用 · 查看故事关联</summary><div className="row">{references.map((ref) => ref.eventId && onOpenEvent ? <button key={`${ref.kind}:${ref.id}`} onClick={() => onOpenEvent(ref.eventId!)}>{ref.kind} · {ref.name} ↗</button> : <span className="chip" key={`${ref.kind}:${ref.id}`}>{ref.kind} · {ref.name}</span>)}</div></details>}

      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <label className="row small" title="停用后不会触发，内容保留，可以随时再启用">
          <input type="checkbox" checked={event.enabled !== false} onChange={(e) => onChange({ enabled: e.target.checked })} />
          {event.enabled === false ? '已停用（不会触发）' : '已启用'}

        </label>
      </div>

      {issues.length > 0 && (
        <div className="section" style={{ borderColor: '#d8b9a8', background: '#fbf1ea' }}>
          {issues.map((i, idx) => (
            <div
              key={idx}
              className="small"
              style={{ color: i.level === 'error' ? 'var(--err)' : i.level === 'warn' ? 'var(--warn)' : 'var(--ink-2)' }}
            >
              {i.level === 'error' ? '错误：' : i.level === 'warn' ? '警告：' : '提示：'}
              {i.message}
            </div>
          ))}
        </div>
      )}


      <EventFlow pack={pack} event={event} onChange={onChange} onOpenEvent={onOpenEvent} />
      {issues.some(issue => issue.code === 'route_random') &&
        <button className="flow-fix" onClick={() => changeKind('chain')}>改为链式事件，仅由上文引出</button>}
      <h3 className="draft-step"><small>01</small>故事正文</h3>
      <label className="field">标题
        <input type="text" value={event.title} onChange={e => onChange({ title: e.target.value })} />
      </label>
      <details className="reference-panel story-assignment"><summary>故事归属与出场人物</summary>
        <div className="grid2"><label className="field">所属剧情线<select aria-label="所属剧情线" value={event.story?.lineId ?? ''} onChange={(e) => onChange({ story: e.target.value ? { lineId: e.target.value } : undefined })}><option value="">待编排</option>{(pack.storylines ?? []).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}{event.story && !pack.storylines?.some((l) => l.id === event.story?.lineId) && <option value={event.story.lineId}>原剧情线已不存在</option>}</select></label>
        {event.story && <label className="field">所属章节<select aria-label="所属章节" value={event.story.chapterId ?? ''} onChange={(e) => onChange({ story: { ...event.story!, chapterId: e.target.value || undefined } })}><option value="">未分章</option>{pack.storylines?.find((l) => l.id === event.story?.lineId)?.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}</div>
        <fieldset className="trial-toggles"><legend>出场人物</legend><div className="row">{(pack.characters ?? []).map((c) => <label key={c.id}><input type="checkbox" checked={event.characters?.includes(c.id) ?? false} onChange={(e) => onChange({ characters: e.target.checked ? [...(event.characters ?? []), c.id] : event.characters?.filter((id) => id !== c.id) })} />{c.name}</label>)}</div></fieldset>
        <p className="small muted">出场人物会在此事结算后进入玩家的“江湖故人”。记忆需另外配置到效果中。{!pack.characters?.length && '请先在“人物档案”中添加人物。'}</p>
      </details>

      <div className="field">
        <label>正文（可插入变量，让故事随状态变化）</label>
        <textarea
          ref={textRef}
          rows={4}
          value={event.text}
          onChange={(e) => onChange({ text: e.target.value })}
          placeholder="例：你在破庙躲雨，听见隔壁有人磨刀……"
        />
        <div className="row small">
          <span className="muted">可插入变量：</span>
          <select
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                insertVariable(e.target.value)
                e.target.value = ''
              }
            }}
          >
            <option value="">+ 插入变量…</option>
            <option value="{age}">{'{age}'} · 当前年龄</option>
            {(pack.characters ?? []).map((c) => <option key={`npc-${c.id}`} value={`{npc:${c.id}}`}>{c.name} · 人物姓名</option>)}
            {pack.attrs.map((a) => (
              <option key={`v-${a.id}`} value={`{attr:${a.id}}`}>
                {`{attr:${a.id}}`} · {a.name}的数值
              </option>
            ))}
            {pack.attrs.map((a) => (
              <option key={`n-${a.id}`} value={`{attrName:${a.id}}`}>
                {`{attrName:${a.id}}`} · {a.name}的名字
              </option>
            ))}
            {(pack.tags ?? []).map((t) => (
              <option key={`t-${t.id}`} value={`{tag:${t.id}}`}>
                {`{tag:${t.id}}`} · 标签「{t.name}」
              </option>
            ))}
          </select>
        </div>
        <div className="small muted">
          从菜单插入变量，点「阅读预览」查看示例。
        </div>
      </div>


      <h3 className="draft-step"><small>02</small>何时发生</h3>
      <div className="field">
        <label htmlFor="entry-mode">触发方式</label>
        <select id="entry-mode" value={event.kind} onChange={(e) => changeKind(e.target.value as EventDef['kind'])}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <div className="small muted">{KIND_HELP[event.kind]}</div>
      </div>

      {event.kind !== 'chain' && <>
      <div className="grid3">
        <div className="field">
          <label>最小年龄</label>
          <input type="number" value={event.minAge ?? ''} onChange={(e) => onChange({ minAge: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </div>
        <div className="field">
          <label>最大年龄</label>
          <input type="number" value={event.maxAge ?? ''} onChange={(e) => onChange({ maxAge: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </div>
        {event.kind === 'chapter' ? <div className="field">
          <label>出场优先级</label>
          <input type="number" min={100} value={event.priority ?? 0} onChange={e => onChange({ priority: Number(e.target.value) })} />
        </div> : <div className="field">
          <label>权重</label>
          <input type="number" value={event.weight} onChange={(e) => onChange({ weight: Number(e.target.value) })} />
          <div className="small muted">越大越常见，0 不参与抽取。</div>
        </div>}
      </div>

        {((event.kind === 'chapter') !== ((event.priority ?? 0) >= 100)) &&
          <button className="flow-fix" onClick={() => onChange({ priority: event.kind === 'chapter' ? 100 : 0 })}>
            优先级与触发方式不符，恢复{event.kind === 'chapter' ? '强制出场' : '随机抽取'}
          </button>}
      </>}
      <label className="row repeat-rule">
        <input type="checkbox" checked={!!event.once} onChange={e => onChange({ once: e.target.checked })} />
        只发生一次
      </label>
      <div className="field">
        <label>触发条件</label>
        {event.kind === 'chain' && (
          <label className="row small">
            <input type="checkbox" checked={event.checkChainRequires ?? false} onChange={(e) => onChange({ checkChainRequires: e.target.checked })} />
            引出时检查触发条件
          </label>
        )}
        {event.kind === 'chain' && !event.checkChainRequires && <div className="small muted">当前跳过条件。修改条件时将自动启用检查。</div>}
        <ConditionEditor value={event.requires} onChange={(requires) => onChange(event.kind === 'chain' && requires ? { requires, checkChainRequires: true } : { requires })} pack={pack} />
        {event.requires && <div className="small muted">当前：{describeCondition(event.requires, pack)}</div>}
      </div>

      {event.kind !== 'chain' && <details className="reference-panel">
        <summary>冷却与排除状态 · {event.once ? '仅一次' : event.cooldownYears ? '间隔 ' + event.cooldownYears + ' 年' : '不限次数'} · 排除 {event.excludeTags?.length ?? 0} 项</summary>
        {!event.once && <>
          <div className="field">
            <label>冷却（触发后几年内不再出现）</label>
            <input type="number" value={event.cooldownYears ?? 0} onChange={(e) => onChange({ cooldownYears: Number(e.target.value) || undefined })} />
            <div className="small muted">0 = 不限，每年都可能再遇到。</div>
          </div>
        </>}
        <div className="field">
          <label>什么情况下不发生（玩家拥有这些状态时跳过）</label>
          <select
            multiple
            size={4}
            value={event.excludeTags ?? []}
            onChange={(e) => onChange({ excludeTags: Array.from(e.target.selectedOptions).map((o) => o.value) })}
          >
            {(pack.tags ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <div className="small muted">按住 Ctrl（Mac 为 ⌘）点选，可多选。</div>
        </div>

      </details>}
      <h3 className="draft-step"><small>03</small>选项与效果</h3>
      <details className="reference-panel" key={'battle-'+event.id}>
        <summary>事件默认战斗 · {event.battle ? event.battle.name || '已配置' : '未配置'}</summary>
        <p className="small muted">玩家选定分支后触发；没有可选项时直接应战。若选项另配战斗，则只打该选项的战斗，不会连打两次。若想让玩家能避战，仅在应战选项上添加战斗，不要设置事件默认战斗。</p>
        <BattleEditor key={event.id} scope="event" pack={pack} battle={event.battle} onChange={battle => onChange({ battle })} />
      </details>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small muted">{event.choices?.length ?? 0} 个选项</span>
        <button onClick={addChoice}>+ 添加选项</button>
      </div>
      <div className="small muted" style={{ margin: '4px 0 8px' }}>
        {event.choices?.length ? '只执行选中的分支。要让玩家走向不同剧情，请在各选项内点「添加后续」。' : '没有选项时，玩家点「继续」即可。'}
      </div>

      {(event.choices ?? []).map((choice, i) => (
        <div key={choice.id} className="section choice-path">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row">
              <span className="chip">选项 {i + 1}</span>
              {choice.battle && <span className="small muted">交手 · {choice.battle.name}</span>}
            </div>
            <button className="danger ghost" onClick={() => removeChoice(i)}>
              删除选项
            </button>
          </div>
          <div className="field" style={{ marginTop: 8 }}>
            <label>选项文字</label>
            <input type="text" value={choice.text} onChange={(e) => updateChoice(i, { text: e.target.value })} />
          </div>
          <details className="reference-panel">
            <summary>显示条件 · {choice.requires ? describeCondition(choice.requires, pack) : '始终可选'}</summary>
            <ConditionEditor value={choice.requires} onChange={(requires) => updateChoice(i, { requires })} pack={pack} />
          </details>
          <div className="field">
            <label>{choice.battle ? '通用效果（无论胜负）' : '此选项的效果与后续'}</label>
            <EffectEditor value={choice.effects} onChange={(effects) => updateChoice(i, { effects })} pack={pack} />
          </div>
          <BattleEditor key={event.id+":"+choice.id} pack={pack} battle={choice.battle} onChange={battle => updateChoice(i, { battle })} />
        </div>
      ))}


      {(!event.choices?.length || !!event.effects?.length || event.choices.every(c => c.requires)) &&
        <div className="section">
          <strong>{event.choices?.length ? '所有选项都被隐藏时' : '点击「继续」后'}</strong>
          <EffectEditor sharedOnly={!event.choices?.length} value={event.effects ?? []} onChange={effects => onChange({ effects })} pack={pack} />
        </div>}
      <h3 className="draft-step"><small>04</small>{event.choices?.length ? '共同后续' : '后续事件'}</h3>
      <details className="reference-panel" open={routesOpen}>
        <summary onClick={e => { e.preventDefault(); setRoutesOpen(v => !v) }}>
          {event.children?.length ? '已安排 ' + event.children.length + ' 个后续' : '+ 添加后续事件'}
          {event.choices?.length ? ' · 所有选择都会进入' : ' · 按顺序发生'}
        </summary>
        {routesOpen && <SharedRoutes event={event} pack={pack} onChange={onChange} />}
      </details>
      <details className="reference-panel">
        <summary>{event.ending ? '已配置结局' : '结局设置'}</summary>
          <div className="field">
            <label>所有分支共用的结局</label>
            <select
              value={event.ending?.endingId ?? ''}
              onChange={(e) => onChange({ ending: e.target.value ? { ...event.ending, endingId: e.target.value } : undefined })}
            >
              <option value="">（不进入结局）</option>
              {pack.endings.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
            <div className="small muted">{event.ending?.when ? '满足条件才进入结局。' + describeCondition(event.ending.when, pack) : '进入结局后，不再执行后续事件。'}</div>
          </div>
      </details>
      <details className="reference-panel">
        <summary>整理与备注</summary>
      <div className="field">
        <label>分类标签（只用于整理和筛选，用逗号分隔）</label>
        <input
          type="text"
          value={(event.tags ?? []).join('、')}
          onChange={(e) => onChange({ tags: e.target.value.split(/[、,，\s]+/).filter(Boolean) })}
        />
      </div>

        <div className="field">
          <label>作者备注（不展示给玩家）</label>
          <textarea rows={2} value={event.note ?? ''} onChange={(e) => onChange({ note: e.target.value })} />
        </div>
        <div className="small muted">事件编号　{event.id}</div>
      </details>
    </div>
    </EditingEvent.Provider>
  )
}

function EventPreview({ pack, event }: { pack: ContentPack; event: EventDef }) {
  const state = useMemo(() => new LifeEngine(pack, 1).state, [pack])
  return <section className="event-preview" aria-label="阅读预览">
    <div className="workspace-eyebrow">纸 上 江 湖 · 阅读预览</div>
    <h3>{event.title}</h3>
    <p>{renderText(event.text, { ...state, age: event.minAge ?? pack.startAge }, pack)}</p>
    {event.choices?.map((choice, index) => <div className="preview-choice" key={choice.id}>{String(index + 1).padStart(2, '0')}　{choice.text || '尚未填写选项文字'}{(choice.battle || event.battle) && ' · 交手'}</div>)}
    <div className="small muted">使用示例开局数值展示变量；选项完整列出，不执行条件或效果。实际流程请到「试跑」。</div>
  </section>
}
