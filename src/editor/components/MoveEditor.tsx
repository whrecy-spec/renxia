import { useState } from 'react'
import { combatKeys, type ContentPack, type MartialArtDef, type MartialMove } from '../../core'
import { newId } from '../store'
import { CombatFX, vfxNames as FX } from '../../player/CombatFX'
import './battle-authoring.css'

const KIND = { external: '外功', internal: '内功', movement: '轻功' } as const
const STATUS = { evade: '提高自身闪避率', guard: '减少自身所受伤害', weaken: '降低对手造成的伤害' } as const
function num(v: string, min: number, max: number, whole = false) {
  const n = Math.max(min, Math.min(max, Number(v) || 0))
  return whole ? Math.round(n) : n
}

export function MoveEditor({ pack, art, update }: {pack: ContentPack; art: MartialArtDef; update: (p: Partial<MartialArtDef>) => void}) {
  const moves = art.moves ?? []
  const kind = art.kind ?? 'external'
  const [expanded, setExpanded] = useState<string | null>(null)
  const [preview, setPreview] = useState({id:'', count:0})
  const change = (id: string, patch: Partial<MartialMove>) => update({moves:moves.map(m => m.id === id ? {...m,...patch} : m)})
  const newMove = () => {
    const keys = combatKeys(pack)
    const preferred = keys[kind === 'internal' ? 1 : kind === 'movement' ? 0 : 2]
    const attr = pack.attrs.find(a=>a.id===preferred)?.id ?? pack.attrs[0]?.id ?? ''
    const m: MartialMove = {id:newId('move'),name:'新招式',base:kind === 'external' ? 12 : 0,attr,scale:kind === 'external' && attr ? 0.4 : 0,cd:kind==='external'?0:2,
      vfx:kind==='external'?'slash':kind==='internal'?'ward':'step',
      ...(kind==='external'?{}:{status:{kind:kind==='internal'?'guard' as const:'evade' as const,value:40,duration:2,trigger:'cast' as const}})}
    update({moves:[...moves,m]});setExpanded(m.id)
  }
  return <div className="combat-authoring move-catalog">
    <div className="move-book-head"><label className="field">武学类别<select value={kind} onChange={e=>update({kind:e.target.value as MartialArtDef['kind']})}>
      {Object.entries(KIND).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <div><b>招式谱 · {moves.length} 式</b><p className="small muted">学会这门武学后，玩家可在交手时分别施展这些招式。</p></div>
      <button onClick={newMove}>+ 添加招式</button></div>
    {!moves.length && <p className="small muted">尚未编入招式。点击「添加招式」，设置伤害、冷却和演出。</p>}
    {moves.map((m, i)=>{
      const open=expanded===m.id
      const a=pack.attrs.find(a=>a.id===m.attr)
      const label=m.name.trim() || '未命名招式'
      const s=m.status
      return <div key={m.id} className="move-entry"><button className="move-summary" aria-expanded={open} aria-label={'编辑招式 '+label} onClick={()=>setExpanded(open ? null : m.id)}>
        <span className="move-index">{String(i+1).padStart(2,'0')}</span><strong>{label}</strong><span>{FX[m.vfx]} · {m.cd ? '冷却 '+m.cd+' 回合' : '无冷却'}</span><b>{open?'−':'+'}</b>
      </button>{open && <div className="move-fields">
        <label className="field">招式名称<input value={m.name} onChange={e=>change(m.id,{name:e.target.value})}/></label>
        <div className="grid3"><label className="field">基础伤害<input type="number" min={0} max={999} value={m.base} onChange={e=>change(m.id,{base:num(e.target.value,0,999,true)})}/></label>
          <label className="field">加成属性<select value={m.attr} onChange={e=>change(m.id,{attr:e.target.value})}>
            {!a && <option value={m.attr}>{m.attr?'属性已移除 · '+m.attr:'未设属性'}</option>}
            {pack.attrs.map(a=><option key={a.id} value={a.id}>{a.name || a.id}</option>)}</select></label>
          <label className="field">属性倍率<input type="number" min={0} max={10} step={0.1} value={m.scale} onChange={e=>change(m.id,{scale:num(e.target.value,0,10)})}/></label></div>
        <p className="move-equation">招式基础威力：{m.base}{m.scale ? ' + '+(a?.name || m.attr || '属性')+' × '+m.scale : '（固定值）'}</p>
        <div className="grid3"><label className="field">冷却回合<input type="number" min={0} max={20} value={m.cd} onChange={e=>change(m.id,{cd:num(e.target.value,0,20,true)})}/></label>
          <label className="field">招式效果<select value={s?.kind ?? ''} onChange={e=>change(m.id,{status:e.target.value?{kind:e.target.value as keyof typeof STATUS,value:s?.value??35,duration:s?.duration??2,trigger:s?.trigger??'cast'}:undefined})}>
            <option value="">无附加状态</option>{Object.entries(STATUS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field">演出预设<select value={m.vfx} onChange={e=>change(m.id,{vfx:e.target.value as MartialMove['vfx']})}>
            {Object.entries(FX).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
        {s && <div className="grid3 move-status"><label className="field">效果幅度（%）<input type="number" min={0} max={100} value={s.value} onChange={e=>change(m.id,{status:{...s,value:num(e.target.value,0,100,true)}})}/></label>
          <label className="field">持续回合<input type="number" min={1} max={20} value={s.duration} onChange={e=>change(m.id,{status:{...s,duration:num(e.target.value,1,20,true)}})}/></label>
          <label className="field">触发条件<select value={s.trigger} onChange={e=>change(m.id,{status:{...s,trigger:e.target.value as 'cast'|'hit'}})}><option value="cast">施展即生效</option><option value="hit">命中才生效</option></select></label></div>}
        {s && s.trigger==='hit' && !m.base && !m.scale && <p className="small">提示：这招没有攻击威力，辅助招式通常应选「施展即生效」。</p>}
        <div className="row"><button onClick={()=>setPreview({id:m.id,count:preview.count+1})}>试看演出</button><button className="ghost danger" onClick={()=>{if(window.confirm('移除此招式？可在编辑器中撤销。')){update({moves:moves.filter(x=>x.id!==m.id)});setExpanded(null)}}}>移除招式</button></div>
        {preview.id===m.id && <div className="move-sample" aria-label={'演出预览：'+FX[m.vfx]}><span>演出预览</span><b>{FX[m.vfx]}</b><CombatFX key={preview.count+':'+m.vfx} vfx={m.vfx}/></div>}
      </div>}</div>
    })}
  </div>
}
