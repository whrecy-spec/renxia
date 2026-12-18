import { useEncounters } from '../../player/Encounter'
import { BattleChoices } from '../../player/BattleChoices'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ContentPack, EngineStep, GameState, LogEntry } from '../../core'
import { LifeEngine, characterName, martialArtName, memoryDefinition, renderText } from '../../core'
import { inspectCondition, inspectEvent, type ConditionCheck } from '../../core/inspect'
import { packRefs } from '../authoring'
import { EventSelect } from './EventSelect'
import { MartialArtsStatus } from '../../player/MartialArtsStatus'

export function CheckTree({ check }: { check: ConditionCheck }) {
  return <li className={`check-row is-${check.status}`}><span className="check-symbol">{check.status === 'pass' ? '✓' : check.status === 'fail' ? '×' : '◇'}</span><span>{check.label}</span>{check.children && <ul>{check.children.map((c, i) => <CheckTree key={i} check={c} />)}</ul>}</li>
}

function ToggleList({ title, options, value, onChange }: { title: string; options: { id: string; name: string }[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (!options.length) return null
  return <fieldset className="trial-toggles"><legend>{title}</legend><div className="row">{options.map((o) => <label key={o.id}><input type="checkbox" checked={value.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((id) => id !== o.id))} />{o.name}</label>)}</div></fieldset>
}

export function DirectedPlaytest({ pack, request, onOpenEvent }: { pack: ContentPack; request: { id: string; serial: number } | null; onOpenEvent: (id: string) => void }) {
  const { introduce, stage } = useEncounters(pack)
  const makeDefault = () => new LifeEngine(pack, 1, { skipOpening: true }).state
  const [snapshot, setSnapshot] = useState<GameState>(makeDefault)
  const [targetId, setTargetId] = useState(request?.id ?? pack.events[0]?.id ?? '')
  const [seed, setSeed] = useState(1)
  const [historyId, setHistoryId] = useState('')
  const [step, setStep] = useState<EngineStep | null>(null)
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [notice, setNotice] = useState('')
  const engine = useRef<LifeEngine | null>(null)
  const inventory = useMemo(() => packRefs(pack), [pack])
  const target = pack.events.find((e) => e.id === targetId)
  const diagnostics = target ? inspectEvent(target, snapshot, pack) : []
  const blocked = diagnostics.some((c) => c.status === 'fail')
  const memories = (pack.characters ?? []).flatMap((c) => c.memories.map((m) => ({ id: m.id, name: `${c.name} · ${m.title}` })))
  const resetRun = () => { engine.current = null; setStep(null); setEntries([]); setNotice('') }
  const update = (patch: Partial<GameState>) => { setSnapshot((s) => ({ ...s, ...patch })); resetRun() }
  useEffect(() => {
    if (!request) return
    setTargetId(request.id)
    const event = pack.events.find((e) => e.id === request.id)
    setSnapshot((s) => ({ ...s, age: Math.max(pack.startAge, event?.minAge ?? s.age) }))
    resetRun()
  }, [request])
  useEffect(() => { resetRun() }, [pack])
  const run = () => {
    if (!target) return
    const next = LifeEngine.forTrial(pack, seed, snapshot)
    const opened = next.openTrialEvent(target.id)
    if (!opened) { resetRun(); setNotice('这次没有进入事件。请查看未满足条件；若含概率，可换一个试演种子再试。'); return }
    engine.current = next; setStep(opened); setEntries([]); setNotice('试演已开始。你做出的选择会真实结算到这份临时人生。')
  }
  const settle = (id?: string, moves?: string[]) => {
    const eng = engine.current
    if (!eng) return
    const entry = id ? eng.choose(id, moves) : eng.advanceCurrent()
    if (!entry) return
    introduce(entry.firstMet)
    setEntries([...eng.state.log]); setStep(eng.finished ? { type: 'end', result: eng.result() } : null)
  }
  const next = () => {
    const eng = engine.current
    if (!eng) return
    for (let guard = 0; guard < 100000; guard++) {
      const s = eng.nextStep()
      if (s.type !== 'year') { setStep(s); return }
    }
    setNotice('时间跨度过大，已暂停推进。请缩小作品的年龄范围。')
  }
  const live = engine.current?.state
  const last = entries.at(-1)
  const optionsFor = (ids: Iterable<string>) => [...new Set(ids)].filter(Boolean)
  return <div>
    {stage}
    <div className="authoring-heading"><div><span className="workspace-eyebrow">定点试演 / 在这一刻，故事为何发生</span><h1>把人生翻到这一页</h1><p>指定年龄与经历，逐项核对，再亲自走一遍选择。</p></div></div>
    <div className="note">这是一份临时人生，不改作品和玩家存档。定点进入只跳过年度抽签；随后按正式规则结算选项、记忆、后续事件与结局。</div>
    <div className="trial-layout">
      <section className="trial-state section"><h2>此刻的人生</h2>
        <div className="row"><label className="field">年龄<input aria-label="试演年龄" type="number" value={snapshot.age} onChange={(e) => update({ age: Number(e.target.value) })} /></label><label className="field">试演种子<input aria-label="试演种子" type="number" value={seed} onChange={(e) => { setSeed(Number(e.target.value)); resetRun() }} /></label></div>
        <div className="trial-attrs">{pack.attrs.map((a) => <label key={a.id}>{a.name}<input aria-label={`试演${a.name}`} type="number" min={a.min} max={a.max} value={snapshot.attrs[a.id] ?? a.init} onChange={(e) => update({ attrs: { ...snapshot.attrs, [a.id]: Math.max(a.min, Math.min(a.max, Number(e.target.value))) } })} /></label>)}</div>
        <details className="trial-group" open><summary>身份与状态</summary>
          <label className="field">出身<select aria-label="试演出身" value={snapshot.originId ?? ''} onChange={(e) => update({ originId: e.target.value || undefined })}><option value="">未指定</option>{pack.origins?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
          <ToggleList title="拥有天赋" options={pack.talents ?? []} value={snapshot.talentIds ?? []} onChange={(talentIds) => update({ talentIds })} />
          <ToggleList title="已掌握的武学" options={pack.martialArts ?? []} value={snapshot.martialArts ?? []} onChange={(martialArts) => update({ martialArts })} />
          <p className="small muted">这里只修改身份。需要开局数值时，可点下方按钮重新计算，再调整年龄与属性。</p>
          <button onClick={() => { const state = new LifeEngine(pack, seed, {}, { originId: snapshot.originId, talentIds: snapshot.talentIds ?? [] }).state; update({ ...state, age: snapshot.age }); setNotice('已按正式开局规则重新生成状态，覆盖此前设置；未指定出身时按种子抽取。') }}>按所选出身与天赋重建状态</button>
          <ToggleList title="当前状态标签" options={optionsFor([...(pack.tags ?? []).map((t) => t.id), ...inventory.tags]).map((id) => ({ id, name: pack.tags?.find((t) => t.id === id)?.name ?? id }))} value={snapshot.tags} onChange={(tags) => update({ tags })} />
          <ToggleList title="开启的剧情开关" options={optionsFor(inventory.flags).map((id) => ({ id, name: id }))} value={Object.keys(snapshot.flags).filter((id) => snapshot.flags[id])} onChange={(ids) => update({ flags: Object.fromEntries(ids.map((id) => [id, true])) })} />
        </details>
        <details className="trial-group"><summary>物品与人物关系</summary>
          <div className="trial-attrs">{optionsFor(inventory.items).map((id) => <label key={id}>{id}<input type="number" min={0} aria-label={`试演物品 ${id}`} value={snapshot.items[id] ?? 0} onChange={(e) => update({ items: { ...snapshot.items, [id]: Math.max(0, Number(e.target.value)) } })} /></label>)}</div>
          <div className="trial-attrs">{optionsFor([...inventory.relations, ...(pack.characters ?? []).map((c) => c.id)]).map((id) => <label key={id}>{characterName(pack, id)}<input type="number" aria-label={`试演关系 ${characterName(pack, id)}`} value={snapshot.relations[id] ?? 0} onChange={(e) => update({ relations: { ...snapshot.relations, [id]: Number(e.target.value) } })} /></label>)}</div>
          {!inventory.items.size && !inventory.relations.size && !pack.characters?.length && <p className="small muted">作品尚未配置物品或人物关系。</p>}
        </details>
        <details className="trial-group"><summary>共同记忆与成就</summary>
          <ToggleList title="已获得的共同记忆" options={memories} value={Object.keys(snapshot.memories ?? {})} onChange={(ids) => update({ memories: Object.fromEntries(ids.map((id) => [id, snapshot.memories?.[id] ?? { age: snapshot.age }])) })} />
          <ToggleList title="已获得的成就" options={pack.achievements ?? []} value={snapshot.achievements} onChange={(achievements) => update({ achievements })} />
          {!memories.length && !pack.achievements?.length && <p className="small muted">先在人物档案或世界设定中定义，再在此勾选。</p>}
        </details>
        <details className="trial-group"><summary>经历与冷却</summary>
          <div className="row"><EventSelect pack={pack} name="添加试演经历" value={historyId} onChange={setHistoryId} emptyLabel="（选择曾经历的事件）" /><button disabled={!historyId} onClick={() => { update({ eventCounts: { ...snapshot.eventCounts, [historyId]: 1 }, lastFiredAge: { ...snapshot.lastFiredAge, [historyId]: snapshot.age } }); setHistoryId('') }}>加入经历</button></div>
          <p className="small muted">勾选选项只补充经历标记，不执行其效果；物品、关系与记忆可在上方设置。</p>
          {Object.keys(snapshot.eventCounts).filter((id) => snapshot.eventCounts[id] > 0).map((id) => {
            const ev = pack.events.find((e) => e.id === id)
            return <div className="trial-history" key={id}><b>{ev?.title ?? id}</b><div className="row"><label>发生次数<input aria-label={`经历次数 ${ev?.title ?? id}`} type="number" min={1} value={snapshot.eventCounts[id]} onChange={(e) => update({ eventCounts: { ...snapshot.eventCounts, [id]: Math.max(1, Number(e.target.value)) } })} /></label><label>最近发生年龄<input aria-label={`最近发生年龄 ${ev?.title ?? id}`} type="number" value={snapshot.lastFiredAge[id] ?? snapshot.age} onChange={(e) => update({ lastFiredAge: { ...snapshot.lastFiredAge, [id]: Number(e.target.value) } })} /></label></div>
              <ToggleList title="曾做的选择" options={(ev?.choices ?? []).map((c) => ({ id: `${id}:${c.id}`, name: c.text }))} value={Object.keys(snapshot.choiceCounts).filter((key) => snapshot.choiceCounts[key] > 0)} onChange={(ids) => update({ choiceCounts: Object.fromEntries(ids.map((key) => [key, 1])) })} />
              <button className="ghost" onClick={() => update({ eventCounts: Object.fromEntries(Object.entries(snapshot.eventCounts).filter(([key]) => key !== id)), lastFiredAge: Object.fromEntries(Object.entries(snapshot.lastFiredAge).filter(([key]) => key !== id)), choiceCounts: Object.fromEntries(Object.entries(snapshot.choiceCounts).filter(([key]) => !key.startsWith(`${id}:`))) })}>移除此经历</button>
            </div>
          })}
        </details>
        <button className="ghost" onClick={() => { update(makeDefault()); setNotice('已还原为作品默认属性，临时经历已清空。') }}>清空临时状态</button>
      </section>
      <div className="trial-reading">
        <section className="section"><div className="row"><h2>要试演的事件</h2><span className="spacer" />{target && <button onClick={() => onOpenEvent(target.id)}>编辑此事件 ↗</button>}</div>
          <EventSelect pack={pack} name="定点试演事件" value={targetId} onChange={(id) => { setTargetId(id); resetRun() }} emptyLabel="（选择事件）" />
          {target && <><div className={`trial-verdict ${blocked ? 'is-blocked' : ''}`}>{blocked ? '尚有条件未满足' : diagnostics.some((c) => c.status === 'random') ? '基础条件已满足，仍需概率判定' : '可以进入试演'}</div>
            <ul className="check-tree">{diagnostics.map((check, i) => <CheckTree key={i} check={check} />)}</ul>
            <p className="small muted">{target.kind === 'chain' ? (target.checkChainRequires ? '此链式事件被引出时会检查事件启用状态、触发条件和各选项门槛。' : '此链式事件被引出时会检查事件启用状态和各选项门槛。') : (target.priority ?? 0) >= 100 ? '自然游玩时按优先级强制安排，入场时仍检查条件。' : target.kind === 'chapter' || target.weight <= 0 ? '当前不进年度随机池，需要其他事件引出，或设为强制优先级。' : `自然游玩还要参加权重为 ${target.weight} 的年度抽签；满足条件不代表一定抽到。`}</p>
            <button className="primary" disabled={blocked} onClick={run}>从这里开始试演</button>
            {(target.choices?.length ?? 0) > 0 && <details className="trial-group"><summary>选项门槛 · {target.choices!.length} 项</summary>{target.choices!.map((c) => <div key={c.id}><h4>{c.text}</h4><ul className="check-tree"><CheckTree check={inspectCondition(c.requires, snapshot, pack)} /></ul></div>)}</details>}
          </>}
        </section>
        {notice && <p role="status" className="note">{notice}</p>}
        {live && <section className="trial-stage section" aria-label="临时人生试演">
          <MartialArtsStatus pack={pack} state={live} />
          <div className="row small muted"><span>临时人生 · {live.age} 岁</span>{pack.attrs.map((a) => <span key={a.id}>{a.name} {live.attrs[a.id]}</span>)}</div>
          {step?.type === 'event' && <><h2>{step.event.title}</h2><div className="trial-prose">{renderText(step.event.text, live, pack)}</div>
            <BattleChoices key={step.event.id + '-' + live.log.length} pack={pack} state={live} onChoose={settle}>{pick => [...step.choices, ...(step.event.choices ?? []).filter(c => !step.choices.some(x => c.id === x.id))].map((c) => {
              const available = step.choices.some((x) => x.id === c.id)
              return <div key={c.id}><button className="choice-btn" disabled={!available} onClick={() => pick(c)}>{c.text}{c.battle && ' · 交手'}{!available ? '（本次不可选）' : ''}</button>{!available && <ul className="check-tree"><CheckTree check={inspectCondition(c.requires, live, pack)} /></ul>}</div>
            })}</BattleChoices>
            {step.choices.length === 0 && <><p className="small muted">没有可用选项，继续会执行事件的直接效果。</p><button className="primary" onClick={() => settle()}>结算此事</button></>}
          </>}
          {step?.type === 'end' && <><h2>结局 · {step.result.endingTitle}</h2><div className="trial-prose">{renderText(step.result.endingText, live, pack)}</div></>}
          {!step && <><h2>此事已了</h2><button className="primary" onClick={next}>沿着后续继续试演 →</button></>}
          {last && <div className="trial-result"><h3>刚才的选择留下了什么</h3><p>{last.choiceText ?? last.eventTitle}</p><div className="row">{last.changes.map((c, i) => <span className="chip" key={i}>{c.name} {c.delta >= 0 ? '+' : ''}{c.delta} → {c.after}</span>)}</div>
            {last.logs?.map((t, i) => <p key={i}>{renderText(t, live, pack)}</p>)}
            {last.itemChanges?.map((c, i) => <p key={`item${i}`}>{c.item} {c.delta >= 0 ? '+' : ''}{c.delta}（现有 {c.after}）</p>)}
            {last.relationChanges?.map((c, i) => <p key={`rel${i}`}>{characterName(pack, c.npc)} · 关系 {c.delta >= 0 ? '+' : ''}{c.delta} → {c.after}</p>)}
            {last.tagGained?.map((id) => <p key={`tag${id}`}>获得状态：{pack.tags?.find((t) => t.id === id)?.name ?? id}</p>)}
            {last.tagLost?.map((id) => <p key={`lost${id}`}>失去状态：{pack.tags?.find((t) => t.id === id)?.name ?? id}</p>)}
            {last.unlocked?.map((id) => <p key={`ach${id}`}>解锁成就：{pack.achievements?.find((a) => a.id === id)?.name ?? id}</p>)}
            {last.memoriesGained?.map((id) => <p key={id}>记住：{memoryDefinition(pack, id)?.memory.title ?? id}</p>)}
            {last.memoriesLost?.map((id) => <p key={id}>放下：{memoryDefinition(pack, id)?.memory.title ?? id}</p>)}
            {last.martialArtsLearned?.map((id, i) => <p key={`learned-${i}`}>学会武学「{martialArtName(pack, id)}」</p>)}
            {last.martialArtsForgotten?.map((id, i) => <p key={`forgotten-${i}`}>失去武学「{martialArtName(pack, id)}」</p>)}
          </div>}
          {Object.keys(live.memories ?? {}).length > 0 && <div className="small muted">当前记忆：{Object.keys(live.memories ?? {}).map((id) => memoryDefinition(pack, id)?.memory.title ?? id).join('、')}</div>}
          {entries.length > 1 && <details className="trial-group"><summary>本次试演记录 · {entries.length} 件事</summary>{entries.map((e, i) => <p key={i}>{e.age} 岁 · {e.eventTitle} · {e.choiceText ?? '继续'}</p>)}</details>}
        </section>}
      </div>
    </div>
  </div>
}
