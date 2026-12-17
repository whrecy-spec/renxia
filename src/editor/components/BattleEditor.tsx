import { combatKeys, fighter, type BattleDef, type ContentPack } from '../../core'
import { EffectEditor } from './EffectEditor'

interface Props {
  pack: ContentPack
  battle?: BattleDef
  onChange: (value?: BattleDef) => void
}

export function BattleEditor({ pack, battle, onChange }: Props) {
  const combatAttrs = combatKeys(pack)
  if (!battle) return <button onClick={() => onChange({
    name: '过路侠客', attrs: Object.fromEntries(combatAttrs.map(id => [id, pack.attrs.find(a => a.id === id)?.init ?? 0])),
    martialArts: [], win: [], lose: [],
  })}>+ 添加战斗</button>

  const enemy = fighter(pack, battle.name, battle.attrs, battle.martialArts)
  const update = (patch: Partial<BattleDef>) => onChange({ ...battle, ...patch })
  const arts = pack.martialArts ?? []
  return <div className="section">
    <div className="row"><b>战斗 · 气血 {enemy.hp} / 攻击 {enemy.attack}</b>
      <button className="danger ghost" onClick={() => {
        if (window.confirm('移除本场战斗和胜负效果？')) onChange()
      }}>移除战斗</button>
    </div>
    <label className="field">对手姓名<input type="text" value={battle.name} onChange={e => update({ name: e.target.value })} /></label>
    <div className="row">{combatAttrs.map((id, i) => <label key={i}>
      {pack.attrs.find(a => a.id === id)?.name ?? ['根骨', '内功', '武功'][i]}
      <input type="number" style={{ width: 70 }} min={0} max={100} value={battle.attrs[id] ?? 0}
        onChange={e => update({ attrs: { ...battle.attrs, [id]: Math.min(100, Math.max(0, Number(e.target.value))) } })} />
    </label>)}</div>
    <fieldset className="trial-toggles"><legend>对手武学</legend>
      {!arts.length && <small>可在世界设定中添加武学。</small>}
      <div className="row">{[...new Set([...arts.map(a => a.id), ...battle.martialArts])].map(id =>
        <label key={id}><input type="checkbox" checked={battle.martialArts.includes(id)}
          onChange={e => update({ martialArts: e.target.checked ? [...battle.martialArts, id] : battle.martialArts.filter(x => x !== id) })} />
          {arts.find(a => a.id === id)?.name || '已缺失 · ' + id}</label>)}</div>
    </fieldset>
    <p className="small muted">气血 = 30 + 第一项÷2 + 第二项÷3。攻击 = 10 + 第三项÷3 + 第二项÷6 + 每门武学 3 点。属性按 0–100 计算，缺失按 0，总值向下取整。玩家先手，最多六回合。</p>
    <p className="small">先执行选项通用效果，再执行胜负效果。在胜负分支下点「添加后续」可接续剧情，战败默认继续人生。</p>
    {(['win', 'lose'] as const).map(key => <div className="field" key={key}>
      <b>{key === 'win' ? '战胜后' : '战败后'}</b>
      <EffectEditor pack={pack} value={battle[key]} onChange={effects => update({ [key]: effects })} />
    </div>)}
  </div>
}
