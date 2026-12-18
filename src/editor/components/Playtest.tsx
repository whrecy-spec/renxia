import { useEncounters } from '../../player/Encounter'
import { BattleChoices } from '../../player/BattleChoices'
import { useEffect, useRef, useState } from 'react'
import type { ContentPack, EngineStep, LifeResult } from '../../core'
import { LifeEngine, simulateLife, renderText, martialArtName } from '../../core'
import { MartialArtsStatus } from '../../player/MartialArtsStatus'
interface Props {
  pack: ContentPack
}

interface BatchStats {
  n: number
  avgAge: number
  endings: { title: string; count: number }[]
  covered: number
  totalEvents: number
  never: string[]
}

export function Playtest({ pack }: Props) {
  const { introduce, stage } = useEncounters(pack)
  const engineRef = useRef<LifeEngine | null>(null)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1_000_000_000))
  const [step, setStep] = useState<EngineStep | null>(null)
  const [, setVersion] = useState(0)
  const [batch, setBatch] = useState<BatchStats | null>(null)

  const start = (customSeed?: number) => {
    const s = customSeed ?? seed
    setSeed(s)
    engineRef.current = new LifeEngine(pack, s)
    introduce()
    setStep(null)
    setBatch(null)
    setVersion((v) => v + 1)
  }

  useEffect(() => {
    start(seed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack])

  const next = () => {
    const eng = engineRef.current
    if (!eng) return
    if (!step) introduce(eng.state.metCharacters)
    setStep(eng.nextStep())
    setVersion((v) => v + 1)
  }

  const choose = (choiceId: string, moves?: string[]) => {
    const eng = engineRef.current
    if (!eng) return
    introduce(eng.choose(choiceId, moves)?.firstMet)
    setStep(eng.nextStep())
    setVersion((v) => v + 1)
  }

  const continueEvent = () => {
    const eng = engineRef.current
    if (!eng) return
    introduce(eng.advanceCurrent()?.firstMet)
    setStep(eng.nextStep())
    setVersion((v) => v + 1)
  }

  const runBatch = (n: number) => {
    const endings = new Map<string, number>()
    const fired = new Set<string>()
    let ageSum = 0
    for (let i = 1; i <= n; i++) {
      const r = simulateLife(pack, i)
      endings.set(r.endingTitle, (endings.get(r.endingTitle) ?? 0) + 1)
      ageSum += r.age
      for (const id of r.firedEvents) fired.add(id)
    }
    const never = pack.events.filter((e) => !fired.has(e.id)).map((e) => e.title)
    setBatch({
      n,
      avgAge: ageSum / n,
      endings: [...endings.entries()].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count),
      covered: fired.size,
      totalEvents: pack.events.length,
      never,
    })
  }

  const eng = engineRef.current
  const state = eng?.state

  return (
    <div>
      {stage}
      <div className="note" style={{ marginBottom: 12 }}>
        试跑 = 按真实规则跑一局，检查事件会不会在该出现的时候出现。这里只统计、不改内容，放心点。改完内容记得回来跑几局。
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <div className="row">
          <label>随机种子</label>
          <input
            type="number"
            style={{ width: 130 }}
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
            title="同一个数字 = 同一局人生，用来复现问题"
          />
          <button className="primary" onClick={() => start(seed)}>
            开始新生
          </button>
          <button onClick={() => start(Math.floor(Math.random() * 1_000_000_000))}>换一个种子</button>
          <span className="small muted">同一个种子 = 同一局人生</span>
        </div>
        <div className="row">
          <span className="small muted">只统计，不改内容</span>
          <button onClick={() => runBatch(100)}>跑 100 局统计</button>
          <button onClick={() => runBatch(1000)}>跑 1000 局统计</button>
        </div>
      </div>

      {state && (
        <>
          <MartialArtsStatus pack={pack} state={state} />
          {(state.originId || (state.talentIds?.length ?? 0) > 0) && (
            <div className="section">
              <div className="row" style={{ gap: 24 }}>
                {state.originId && (
                  <span className="small">
                    出身 <b>{pack.origins?.find((o) => o.id === state.originId)?.name ?? state.originId}</b>
                  </span>
                )}
                {(state.talentIds?.length ?? 0) > 0 && (
                  <span className="small">
                    天赋{' '}
                    <b>
                      {(state.talentIds ?? []).map((id) => pack.talents?.find((t) => t.id === id)?.name ?? id).join('、')}
                    </b>
                  </span>
                )}
              </div>
            </div>
          )}
          <div className="section">
            <div className="row" style={{ gap: 18 }}>
              <span>
                年龄 <b>{state.age}</b>
              </span>
              {pack.attrs
                .filter((a) => !a.hidden)
                .map((a) => (
                  <span key={a.id} className="small">
                    {a.name} <b>{state.attrs[a.id]}</b>
                  </span>
                ))}
              {state.tags.length > 0 && (
                <span className="small muted">
                  状态：{state.tags.map((t) => pack.tags?.find((x) => x.id === t)?.name ?? t).join('、')}
                </span>
              )}
            </div>
          </div>

          <div className="section">
            {step?.type === 'event' && (
              <div>
                <div className="small muted">
                  {step.event.kind === 'chapter' ? '主线' : step.event.kind === 'chain' ? '后续' : '事件'} · {step.event.title}
                </div>
                <div style={{ fontSize: 15, lineHeight: 1.9, margin: '8px 0 12px' }}>
                  {renderText(step.event.text, state, pack)}
                </div>
                {step.choices.length > 0 ? (
                  <BattleChoices key={step.event.id + '-' + state.log.length} pack={pack} state={state} onChoose={choose}>{pick => step.choices.map((c) => (
                    <button key={c.id} className="choice-btn" onClick={() => pick(c)}>
                      {c.text}{c.battle && ' · 交手'}
                    </button>
                  ))}</BattleChoices>
                ) : (
                  <button className="primary" onClick={continueEvent}>
                    继续 →
                  </button>
                )}
              </div>
            )}
            {step?.type === 'year' && (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <b style={{ fontSize: 18 }}>{step.age} 岁</b>
                  <span className="muted small" style={{ marginLeft: 10 }}>
                    风平浪静，江湖无事。
                  </span>
                </div>
                <button className="primary" onClick={next}>
                  继续 →
                </button>
              </div>
            )}
            {step?.type === 'end' && <EndCard result={step.result} pack={pack} onRestart={() => start(Math.floor(Math.random() * 1_000_000_000))} />}
            {!step && (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted">点击「继续」，让时间开始走。</span>
                <button className="primary" onClick={next}>
                  继续 →
                </button>
              </div>
            )}
          </div>

          {state.log.length > 0 && (
            <div className="section">
              <h3>人生编年史（最近 15 条）</h3>
              <div className="play-log">
                {state.log
                  .slice(-15)
                  .reverse()
                  .map((l, i) => (
                    <div key={i} style={{ marginBottom: 6 }}>
                      <span className="age">{l.age} 岁</span>
                      <span>{l.choiceText ? `【${l.eventTitle}】${l.choiceText}` : `【${l.eventTitle}】`}</span>
                      {l.changes.length > 0 && (
                        <span className="changes">
                          {' '}
                          {l.changes.map((c) => `${c.name}${c.delta > 0 ? '+' : ''}${c.delta}`).join(' ')}
                        </span>
                      )}
                      {l.logs?.map((t, j) => (
                        <div key={j} className="log-text">
                          {t}
                        </div>
                      ))}
                      {l.martialArtsLearned?.map((id, j) => <div key={`learned-${j}`}>学会武学「{martialArtName(pack, id)}」</div>)}
                      {l.martialArtsForgotten?.map((id, j) => <div key={`forgotten-${j}`}>失去武学「{martialArtName(pack, id)}」</div>)}
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      )}

      {batch && (
        <div className="section">
          <h3>批量统计：{batch.n} 局人生</h3>
          <div className="row" style={{ gap: 24, marginBottom: 10 }}>
            <span>
              平均寿命 <b>{batch.avgAge.toFixed(1)}</b> 岁
            </span>
            <span title="N 局里至少出现过一次的事件，占全部事件的比例">
              事件覆盖率 <b>{batch.covered}</b> / {batch.totalEvents}（
              {((batch.covered / Math.max(1, batch.totalEvents)) * 100).toFixed(0)}%）
            </span>
          </div>
          <table className="stat-table">
            <thead>
              <tr>
                <th>结局</th>
                <th style={{ textAlign: 'right' }}>局数</th>
                <th style={{ textAlign: 'right' }}>占比</th>
              </tr>
            </thead>
            <tbody>
              {batch.endings.map((e) => (
                <tr key={e.title}>
                  <td>{e.title}</td>
                  <td className="num" style={{ textAlign: 'right' }}>
                    {e.count}
                  </td>
                  <td className="num" style={{ textAlign: 'right' }}>
                    {((e.count / batch.n) * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {batch.never.length > 0 && (
            <div className="note" style={{ marginTop: 10 }}>
              {batch.n} 局里从未触发：{batch.never.join('、')}。可能是权重太低、条件太苛刻，或事件根本不可达。
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function EndCard({ result, pack, onRestart }: { result: LifeResult; pack: ContentPack; onRestart: () => void }) {
  return (
    <div>
      <h3 style={{ color: 'var(--accent)' }}>结局：{result.endingTitle}</h3>
      <div style={{ lineHeight: 1.9, marginBottom: 10 }}>{renderText(result.endingText, result.state, pack)}</div>
      <div className="small muted">
        享年 {result.age} 岁 · 触发事件 {result.firedEvents.length}/{pack.events.length}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="primary" onClick={onRestart}>
          再来一生
        </button>
      </div>
    </div>
  )
}
