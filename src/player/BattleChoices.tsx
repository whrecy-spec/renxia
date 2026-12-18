import { useState, type ReactNode } from 'react'
import { duel, type ChoiceDef, type ContentPack, type Fighter, type GameState } from '../core'
import './battle.css'
import { ActiveBattle } from './ActiveBattle'

function Health({ fighter, hp }: { fighter: Fighter; hp: number }) {
  return <div>
    <strong>{fighter.name}</strong>
    <div className="duel-track"><div style={{ width: `${100 * hp / fighter.hp}%` }} /></div>
    <div>气血 {hp} / {fighter.hp}</div>
    <div>攻击 {fighter.attack}{fighter.bonus > 0 && <small>（含武学 +{fighter.bonus}）</small>}</div>
  </div>
}

interface Props {
  pack: ContentPack
  state: GameState
  onChoose: (id: string, moves?: string[]) => void
  children: (pick: (choice: ChoiceDef) => void) => ReactNode
}

export function BattleChoices({ pack, state, onChoose, children }: Props) {
  const [choice, select] = useState<ChoiceDef>()
  const [count, show] = useState(0)
  if (!choice?.battle) return children(c => c.battle ? select(c) : onChoose(c.id))
  if (choice.battle.interactive) return <ActiveBattle pack={pack} state={state} battle={choice.battle} finish={moves => onChoose(choice.id, moves)} />
  const { hero, rival, rounds, summary } = duel(pack, state, choice.battle)
  const current = rounds[count - 1]
  const done = count === rounds.length
  const report = rounds.slice(0, count).map((r, i) => <div key={i} className="duel-turn">
    <b>第 {i + 1} 回合</b>　你使出「{r.heroMove}」，对方气血 −{r.dealt}。
    {r.taken > 0 && <span>{rival.name}以「{r.rivalMove}」还招，你气血 −{r.taken}。</span>}
  </div>)
  return <section className="duel" aria-label="交手">
    <div className="duel-pair">
      <Health fighter={hero} hp={current?.left ?? hero.hp} />
      <Health fighter={rival} hp={current?.right ?? rival.hp} />
    </div>
    <div aria-live="polite" className="duel-report">
      {!current && '你先出招。六回合后若未分胜负，气血剩余比例高者胜，平手算你胜。'}
      {report.at(-1)}
      {done && <strong>{summary}</strong>}
    </div>
    <div className="duel-actions">
      {done ? <button className="primary" onClick={() => onChoose(choice.id)}>收招，继续剧情</button> : <>
        <button className="primary" autoFocus onClick={() => show(count + 1)}>{count ? '下一回合' : '出招'}</button>
        <button onClick={() => show(rounds.length)}>快速结算</button>
      </>}
    </div>
    {count > 1 && <details><summary>回看前 {count - 1} 回合</summary>{report.slice(0, -1)}</details>}
  </section>
}
