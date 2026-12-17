import type { AchievementDef, AttrDef, ContentPack, EndingDef, TagDef } from '../../core'
import { AppearanceEditor, RuleEditor } from './AppearanceEditor'
import { uniqueId } from '../store'
import { ConditionEditor } from './ConditionEditor'
import { MartialArtsEditor } from './MartialArtsEditor'

export type WorldSection = 'basic' | 'appearance' | 'attrs' | 'tags' | 'martialArts' | 'endings' | 'achievements'

interface Props {
  pack: ContentPack
  onChange: (patch: Partial<ContentPack>) => void
  onOpenEvent: (id: string) => void
  /** 只显示某个分区（App 的子标签用）；不传则全部显示 */
  section?: WorldSection | 'all'
}

export function WorldEditor({ pack, onChange, onOpenEvent, section = 'all' }: Props) {
  const show = (s: WorldSection) => section === 'all' || section === s
  const updateAttr = (i: number, patch: Partial<AttrDef>) => {
    const attrs = [...pack.attrs]
    attrs[i] = { ...attrs[i], ...patch }
    onChange({ attrs })
  }
  const removeAttr = (i: number) => {
    if (!confirm(`删除属性「${pack.attrs[i]?.name}」？引用它的条件和效果会变成错误（Ctrl+Z 可撤销）。`)) return
    onChange({ attrs: pack.attrs.filter((_, j) => j !== i) })
  }
  const addAttr = () => {
    const id = uniqueId('attr', pack.attrs.map((a) => a.id))
    onChange({ attrs: [...pack.attrs, { id, name: '新属性', min: 0, max: 100, init: 10 }] })
  }

  const updateTag = (i: number, patch: Partial<TagDef>) => {
    const tags = [...(pack.tags ?? [])]
    tags[i] = { ...tags[i], ...patch }
    onChange({ tags })
  }
  const removeTag = (i: number) => {
    if (!confirm(`删除标签「${(pack.tags ?? [])[i]?.name}」？引用它的条件和效果会变成错误（Ctrl+Z 可撤销）。`)) return
    onChange({ tags: (pack.tags ?? []).filter((_, j) => j !== i) })
  }
  const addTag = () => {
    const id = uniqueId('tag', (pack.tags ?? []).map((t) => t.id))
    onChange({ tags: [...(pack.tags ?? []), { id, name: '新标签' }] })
  }

  const updateEnding = (i: number, patch: Partial<EndingDef>) => {
    const endings = [...pack.endings]
    endings[i] = { ...endings[i], ...patch }
    onChange({ endings })
  }
  const removeEnding = (i: number) => {
    if (!confirm(`删除结局「${pack.endings[i]?.title}」？（Ctrl+Z 可撤销）`)) return
    onChange({ endings: pack.endings.filter((_, j) => j !== i) })
  }

  const addEnding = () => {
    const id = uniqueId('end', pack.endings.map((e) => e.id))
    onChange({
      endings: [
        ...pack.endings,
        {
          id,
          title: '新结局',
          text: '这里写结局描述，可用 {age} 模板。',
          priority: 10,
          // 关键：默认条件永不成立。以前默认 undefined = 无条件 = 所有试跑在 6 岁结束。
          requires: { age: '>=', value: 9999 },
        },
      ],
    })
  }

  const addAchievement = () => {
    const id = uniqueId('ach', (pack.achievements ?? []).map((a) => a.id))
    const firstEvent = pack.events[0]?.id
    onChange({
      achievements: [
        ...(pack.achievements ?? []),
        {
          id,
          name: '新成就',
          desc: '描述达成这个成就的场景。',
          hidden: false,
          requires: firstEvent ? { eventDone: firstEvent } : { age: '>=', value: 9999 },
        },
      ],
    })
  }
  const updateAchievement = (i: number, patch: Partial<AchievementDef>) => {
    const list = [...(pack.achievements ?? [])]
    list[i] = { ...list[i], ...patch }
    onChange({ achievements: list })
  }
  const removeAchievement = (i: number) => {
    if (!confirm(`删除成就「${(pack.achievements ?? [])[i]?.name}」？引用它的条件会变成错误（Ctrl+Z 可撤销）。`)) return
    onChange({ achievements: (pack.achievements ?? []).filter((_, j) => j !== i) })
  }

  return (
    <div>
      {show('appearance') && <AppearanceEditor key={pack.packId} pack={pack} onChange={onChange} />}
      {show('martialArts') && <MartialArtsEditor pack={pack} onChange={onChange} onOpenEvent={onOpenEvent} />}
      <div className="section" style={{ display: show('basic') ? 'block' : 'none' }}>
        <h3>基础设定</h3>
        <div className="grid3">
          <div className="field">
            <label>作品名</label>
            <input type="text" aria-label="作品名" value={pack.title} onChange={(e) => onChange({ title: e.target.value })} />
          </div>
          <div className="field">
            <label>起始年龄</label>
            <input type="number" value={pack.startAge} onChange={(e) => onChange({ startAge: Number(e.target.value) })} />
          </div>
          <div className="field">
            <label>最大年龄（到了就自动结束一生）</label>
            <input type="number" value={pack.maxAge} onChange={(e) => onChange({ maxAge: Number(e.target.value) })} />
          </div>
        </div>
        <RuleEditor pack={pack} onChange={onChange} />
      </div>

      <div className="section" style={{ display: show('attrs') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>属性（玩家一生的数值面板）</h3>
          <button onClick={addAttr}>+ 添加属性</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 8px' }}>
          会显示在游戏顶栏（勾了「隐藏」的不显示），条件和效果都用它。建议先配属性 → 状态标签 → 结局，再去写事件。
        </div>
        <table className="stat-table" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>编号（自动 · 不能改）</th>
              <th>显示名</th>
              <th>最小</th>
              <th>最大</th>
              <th>初始</th>
              <th>隐藏</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pack.attrs.map((a, i) => (
              <tr key={i}>
                <td>
                  <input
                    className="mono"
                    style={{ width: 90, background: 'var(--paper-2)', cursor: 'not-allowed' }}
                    value={a.id}
                    readOnly
                    title="编号用于条件和效果引用，改了会断引用"
                  />
                </td>
                <td>
                  <input style={{ width: 90 }} value={a.name} onChange={(e) => updateAttr(i, { name: e.target.value })} />
                </td>
                <td>
                  <input type="number" style={{ width: 70 }} value={a.min} onChange={(e) => updateAttr(i, { min: Number(e.target.value) })} />
                </td>
                <td>
                  <input type="number" style={{ width: 70 }} value={a.max} onChange={(e) => updateAttr(i, { max: Number(e.target.value) })} />
                </td>
                <td>
                  <input type="number" style={{ width: 70 }} value={a.init} onChange={(e) => updateAttr(i, { init: Number(e.target.value) })} />
                </td>
                <td>
                  <input type="checkbox" checked={!!a.hidden} onChange={(e) => updateAttr(i, { hidden: e.target.checked })} title="隐藏后不显示在游戏顶栏" />
                </td>
                <td>
                  <button className="danger ghost" onClick={() => removeAttr(i)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section" style={{ display: show('tags') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>状态标签（门派 / 受伤 / 入魔…）</h3>
          <button onClick={addTag}>+ 添加标签</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 8px' }}>
          贴在玩家身上的词。事件靠它判断「现在是什么情况」，也可以用来做互斥（有「闭关中」就不出门）。
        </div>
        <table className="stat-table" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th>编号（自动 · 不能改）</th>
              <th>显示名</th>
              <th>说明</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(pack.tags ?? []).map((t, i) => (
              <tr key={i}>
                <td>
                  <input
                    className="mono"
                    style={{ width: 110, background: 'var(--paper-2)', cursor: 'not-allowed' }}
                    value={t.id}
                    readOnly
                    title="编号用于条件和效果引用，改了会断引用"
                  />
                </td>
                <td>
                  <input style={{ width: 110 }} value={t.name} onChange={(e) => updateTag(i, { name: e.target.value })} />
                </td>
                <td>
                  <input className="grow" style={{ width: '100%' }} value={t.desc ?? ''} onChange={(e) => updateTag(i, { desc: e.target.value })} />
                </td>
                <td>
                  <button className="danger ghost" onClick={() => removeTag(i)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section" style={{ display: show('endings') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>结局（每年检查一次）</h3>
          <button onClick={addEnding}>+ 添加结局</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 8px' }}>
          每年结束时检查一次：<b>检查顺序数字越大越先检查，第一个满足条件的结局生效。</b>
          建议留一个「寿元 ≤ 0」的结局当保底，否则可能活到最大年龄还没有结局。
        </div>
        {pack.endings.map((e, i) => (
          <div key={i} className="section" style={{ background: '#fffefb', marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <input
                  className="mono"
                  style={{ width: 110, background: 'var(--paper-2)', cursor: 'not-allowed' }}
                  value={e.id}
                  readOnly
                  title="编号用于条件和效果引用，改了会断引用"
                />
                <input style={{ width: 140 }} value={e.title} placeholder="结局标题，如：归隐山林" onChange={(ev) => updateEnding(i, { title: ev.target.value })} />
                <span className="small muted">检查顺序</span>
                <input
                  type="number"
                  style={{ width: 70 }}
                  value={e.priority}
                  onChange={(ev) => updateEnding(i, { priority: Number(ev.target.value) })}
                  title="数字越大越先检查"
                />
              </div>
              <button className="danger ghost" onClick={() => removeEnding(i)}>
                删除结局
              </button>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>结局文字（可用 {'{age}'}）</label>
              <textarea rows={2} value={e.text} onChange={(ev) => updateEnding(i, { text: ev.target.value })} />
            </div>
            <div className="field">
              <label>达成条件</label>
              <ConditionEditor value={e.requires} onChange={(requires) => updateEnding(i, { requires: requires ?? ({ age: '>=', value: 999 } as never) })} pack={pack} />
            </div>
          </div>
        ))}
      </div>

      <div className="section" style={{ display: show('achievements') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>成就（{pack.achievements?.length ?? 0}）</h3>
          <button onClick={addAchievement}>+ 添加成就</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 10px' }}>
          成就满足条件时自动解锁。结局和事件的条件里可以要求「获得成就」，也可以直接要求「经历过某事件 / 某个选项」。
        </div>
        {(pack.achievements ?? []).map((a, i) => (
          <div key={a.id} className="section" style={{ background: '#fffefb', marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <input
                  className="mono"
                  style={{ width: 150, background: 'var(--paper-2)', cursor: 'not-allowed' }}
                  value={a.id}
                  readOnly
                  title="编号用于条件和效果引用，改了会断引用"
                />
                <input style={{ width: 140 }} value={a.name} onChange={(ev) => updateAchievement(i, { name: ev.target.value })} />
                <label className="row small">
                  <input type="checkbox" checked={!!a.hidden} onChange={(ev) => updateAchievement(i, { hidden: ev.target.checked })} />
                  隐藏（未解锁前不展示）
                </label>
              </div>
              <button className="danger ghost" onClick={() => removeAchievement(i)}>
                删除成就
              </button>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>描述</label>
              <textarea rows={2} value={a.desc} onChange={(ev) => updateAchievement(i, { desc: ev.target.value })} />
            </div>
            <div className="field">
              <label>达成条件</label>
              <ConditionEditor value={a.requires} onChange={(requires) => updateAchievement(i, { requires: requires ?? ({ age: '>=', value: 9999 } as never) })} pack={pack} />
            </div>
          </div>
        ))}
        {(pack.achievements ?? []).length === 0 && (
          <div className="empty">还没有成就。加一个，然后就可以在结局条件里要求「获得成就」。</div>
        )}
      </div>
    </div>
  )
}
