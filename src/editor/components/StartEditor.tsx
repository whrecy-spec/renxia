import { useState } from 'react'
import type { ContentPack, Effect, OriginDef, StartConfig, TalentDef } from '../../core'
import { openingConfig } from '../../core'
import { template } from '../../instance/template'
import { uniqueId } from '../store'
import { EffectEditor, describeEffect } from './EffectEditor'

export type StartSection = 'config' | 'origins' | 'talents'

interface Props {
  pack: ContentPack
  onChange: (patch: Partial<ContentPack>) => void
  /** 只显示某个分区（App 的子标签用）；不传则全部显示 */
  section?: StartSection | 'all'
}

const RARITY_LABEL = ['普通', '优秀', '稀有', '传说']

export function StartEditor({ pack, onChange, section = 'all' }: Props) {
  const show = (s: StartSection) => section === 'all' || section === s
  const cfg = openingConfig(pack)
  const origins = pack.origins ?? []
  const talents = pack.talents ?? []
  const [notice, setNotice] = useState<string | null>(null)

  const updateConfig = (patch: Partial<StartConfig>) =>
    onChange({ startConfig: { ...cfg, ...patch } })

  const updateOrigin = (i: number, patch: Partial<OriginDef>) => {
    const next = [...origins]
    next[i] = { ...next[i], ...patch }
    onChange({ origins: next })
  }
  const addOrigin = () => {
    const id = uniqueId('origin', origins.map((o) => o.id))
    onChange({
      origins: [
        ...origins,
        { id, name: '新出身', desc: '描述这个出身给人的第一印象。', weight: 10, effects: [] },
      ],
    })
  }
  const removeOrigin = (i: number) => {
    if (!confirm(`删除出身「${origins[i]?.name}」？（Ctrl+Z 可撤销）`)) return
    onChange({ origins: origins.filter((_, j) => j !== i) })
  }

  const updateTalent = (i: number, patch: Partial<TalentDef>) => {
    const next = [...talents]
    next[i] = { ...next[i], ...patch }
    onChange({ talents: next })
  }
  const addTalent = () => {
    const id = uniqueId('tal', talents.map((t) => t.id))
    onChange({
      talents: [
        ...talents,
        { id, name: '新天赋', desc: '描述这个天赋的来历。', rarity: 1, weight: 8, effects: [] },
      ],
    })
  }
  const removeTalent = (i: number) => {
    if (!confirm(`删除天赋「${talents[i]?.name}」？（Ctrl+Z 可撤销）`)) return
    onChange({ talents: talents.filter((_, j) => j !== i) })
  }

  /** 从实例可选模板载入开局设定（不弹浏览器确认框：点了立即生效，Ctrl+Z 可撤销） */
  const importTemplateOpening = () => {
    if (!template) return
    const source = template.pack
    const templateOrigins = JSON.parse(JSON.stringify(source.origins ?? [])) as OriginDef[]
    const templateTalents = JSON.parse(JSON.stringify(source.talents ?? [])) as TalentDef[]
    onChange({
      origins: templateOrigins,
      talents: templateTalents,
      startConfig: { ...openingConfig(source) },
    })
    setNotice(`已载入 ${templateOrigins.length} 个出身、${templateTalents.length} 个天赋（Ctrl+Z 可撤销）`)
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10, alignItems: 'flex-start' }}>
        <div className="small muted" style={{ maxWidth: 720, lineHeight: 1.7 }}>
          当前作品：<b>{origins.length}</b> 个出身、<b>{talents.length}</b> 个天赋。
          出身 = 玩家从哪来，选一个，决定初始属性；天赋 = 抽到就跟着一生，可能好也可能坏。
          没有配置时，播放器会跳过开局直接开始。
        </div>
        {template && <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
          <button onClick={importTemplateOpening}>从{template.label}载入一套开局设定</button>
          {notice && (
            <div className="small" style={{ color: 'var(--ok)' }} role="status">
              {notice}
            </div>
          )}
        </div>}
      </div>

      <div className="section" style={{ display: show('config') ? 'block' : 'none' }}>
        <h3>开局参数</h3>
        <div className="grid2">
          <div className="field">
            <label>展示几个出身供玩家选择（0 = 不选出身）</label>
            <input
              type="number"
              min={0}
              max={6}
              value={cfg.originChoices}
              onChange={(e) => updateConfig({ originChoices: Math.max(0, Number(e.target.value)) })}
            />
          </div>
          <div className="field">
            <label>抽几个天赋</label>
            <input
              type="number"
              min={0}
              max={6}
              value={cfg.talentCount}
              onChange={(e) => updateConfig({ talentCount: Math.max(0, Number(e.target.value)) })}
            />
          </div>
          <div className="field">
            <label>允许重抽次数</label>
            <input
              type="number"
              min={0}
              max={9}
              value={cfg.rerolls}
              onChange={(e) => updateConfig({ rerolls: Math.max(0, Number(e.target.value)) })}
            />
          </div>
          <div className="field">
            <label className="row" style={{ paddingTop: 8 }}>
              <input
                type="checkbox"
                checked={cfg.showTalentEffects}
                onChange={(e) => updateConfig({ showTalentEffects: e.target.checked })}
              />
              开局时展示具体数值（关闭则只展示描述）
            </label>
          </div>
        </div>
        <div className="note">
          没有配置出身 / 天赋时，播放器会跳过开局，直接进入人生。天赋按权重抽取，支持「互斥」配置（如「天煞孤星」不会和「福星高照」同时出现）。
        </div>
      </div>

      <div className="section" style={{ display: show('origins') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>出身库（{origins.length}）</h3>
          <button onClick={addOrigin}>+ 添加出身</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 10px' }}>
          玩家开局时从库里按权重随机看到 N 个，选一个。效果直接作用到初始属性 / 状态上。权重 = 相对概率，数字越大越容易被抽到。
        </div>
        {origins.length === 0 && <div className="empty">还没有出身。点「+ 添加出身」开始配。</div>}
        {origins.map((o, i) => (
          <div key={o.id} className="section" style={{ background: '#fffefb', marginBottom: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <input style={{ width: 140 }} value={o.name} onChange={(e) => updateOrigin(i, { name: e.target.value })} />
                <span className="small muted">权重</span>
                <input
                  type="number"
                  min={0}
                  style={{ width: 70 }}
                  value={o.weight}
                  onChange={(e) => updateOrigin(i, { weight: Number(e.target.value) })}
                />
                <span className="mono small muted">{o.id}</span>
              </div>
              <button className="danger ghost" onClick={() => removeOrigin(i)}>
                删除
              </button>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>描述</label>
              <textarea rows={2} value={o.desc} onChange={(e) => updateOrigin(i, { desc: e.target.value })} />
            </div>
            <div className="field">
              <label>开局效果（属性 / 状态标签 / 剧情开关）</label>
              <EffectEditor value={o.effects} onChange={(effects) => updateOrigin(i, { effects })} pack={pack} />
              <div className="small muted">
                「剧情开关」是给故事记一个开/关：比如孤儿出身时打开「孤苦」开关，后面事件的条件里选「剧情开关 · 孤苦 · 为真」，就能写只属于孤儿的剧情。
                也可以直接用现成的「出身是」条件，二者效果一样。
              </div>
            </div>
            <div className="small muted">{(o.effects ?? []).map((e) => describeEffect(e, pack)).join('；')}</div>
          </div>
        ))}
      </div>

      <div className="section" style={{ display: show('talents') ? 'block' : 'none' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>天赋库（{talents.length}）</h3>
          <button onClick={addTalent}>+ 添加天赋</button>
        </div>
        <div className="small muted" style={{ margin: '4px 0 10px' }}>
          开局按权重抽 N 个（自动排除互斥项）。稀有度只决定名字颜色和星星数，<b>不影响抽中概率</b>；概率由「权重」决定。
        </div>
        {talents.length === 0 && <div className="empty">还没有天赋。点「+ 添加天赋」开始配。</div>}
        {talents.map((t, i) => (
          <div key={t.id} className="section" style={{ background: '#fffefb', marginBottom: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <input style={{ width: 130 }} value={t.name} onChange={(e) => updateTalent(i, { name: e.target.value })} />
                <select value={t.rarity} onChange={(e) => updateTalent(i, { rarity: Number(e.target.value) as TalentDef['rarity'] })}>
                  {RARITY_LABEL.map((label, n) => (
                    <option key={n} value={n}>
                      {label}
                    </option>
                  ))}
                </select>
                <span className="small muted">权重</span>
                <input
                  type="number"
                  min={0}
                  style={{ width: 70 }}
                  value={t.weight}
                  onChange={(e) => updateTalent(i, { weight: Number(e.target.value) })}
                />
                <span className="mono small muted">{t.id}</span>
              </div>
              <button className="danger ghost" onClick={() => removeTalent(i)}>
                删除
              </button>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label>描述</label>
              <textarea rows={2} value={t.desc} onChange={(e) => updateTalent(i, { desc: e.target.value })} />
            </div>
            <div className="grid2">
              <div className="field">
                <label>互斥天赋（抽到它时不会同时出现这些，可多选）</label>
                <select
                  multiple
                  size={4}
                  value={t.exclude ?? []}
                  onChange={(e) => updateTalent(i, { exclude: Array.from(e.target.selectedOptions).map((o) => o.value) })}
                >
                  {talents
                    .filter((x) => x.id !== t.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
                <div className="small muted">按住 Ctrl（Mac 为 ⌘）可多选；两边都配也生效。</div>
              </div>
              <div className="field">
                <label>开局效果（属性 / 状态标签 / 剧情开关）</label>
                <EffectEditor value={t.effects} onChange={(effects) => updateTalent(i, { effects })} pack={pack} />
                <div className="small muted">
                  天赋效果也在这局人生开始时生效。想让「拥有某天赋才触发的事件」，事件条件里选「拥有天赋」即可；
                  剧情开关适合「抽到 A 或 B 都算」这类组合标记。
                </div>
                <div className="small muted">{(t.effects ?? []).map((e: Effect) => describeEffect(e, pack)).join('；')}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
