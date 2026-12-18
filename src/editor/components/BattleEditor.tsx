import { useEffect, useRef, useState } from 'react'
import { combatKeys, fighter, type BattleDef, type ContentPack } from '../../core'
import { battlePortrait } from '../../core/battleAssets'
import { readImage } from '../media'
import { EffectEditor } from './EffectEditor'
import { arena as defaultArena, male as defaultMale, female as defaultFemale } from '../../player/battleArtFiles'
import './battle-authoring.css'

interface Props { pack: ContentPack; battle?: BattleDef; onChange: (value?: BattleDef) => void; scope?: 'choice'|'event' }

function BattleArt({ pack, battle, update }: {pack: ContentPack; battle: BattleDef; update:(p:Partial<BattleDef>)=>void}) {
  const [busy,setBusy]=useState(false), [error,setError]=useState('')
  const version=useRef(0), latest=useRef(update)
  latest.current=update
  useEffect(()=>()=>{version.current++},[])
  async function upload(which:'background'|'portrait',file?:File) {
    if (!file || busy) return
    const id=++version.current;setBusy(true);setError('')
    try { const data=await readImage(file,which==='background')
      if (id===version.current) latest.current({[which]:data})
    } catch(err) {if (id===version.current) setError(err instanceof Error?err.message:'无法读取图片，请选择本地 PNG、JPEG 或 WebP。')}
    finally {if(id===version.current)setBusy(false)}
  }
  const linked=pack.characters?.find(c=>c.id===battle.characterId)
  const portraits=(pack.characters??[]).filter(c=>!!c.portrait)
  const portrait=battlePortrait(pack,battle) || (battle.gender==='female'?defaultFemale:defaultMale)
  return <fieldset className="battle-art"><legend>交手场景与敌人立绘</legend>
    <div className="battle-stage-preview" role="img" aria-label="本场战斗构图预览">
      <img className="battle-stage-back" src={battle.background || defaultArena} alt=""/>
      <img className="battle-stage-actor" src={portrait} alt=""/>
      <span>交手预览 · {battle.name||'未命名对手'}</span>
    </div>
    <div className="grid2"><div><b>战斗场景</b><p className="small muted">{battle.background?'本场使用自定义场景':'本场使用通用场景'}。建议横向构图，右侧留出角色站位。</p>
      <div className="row"><label className="art-upload">导入场景<input disabled={busy} type="file" aria-label="导入战斗场景" accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload('background',e.target.files?.[0]);e.target.value=''}}/></label>
      {battle.background && <button disabled={busy} onClick={()=>update({background:undefined})}>还原通用场景</button>}</div></div>
    <div><b>敌人立绘</b><p className="small muted">本场专属图优先；未指定时引用人物图，再回退到默认形象。</p>
      <label className="field">引用已导入的人物立绘<select value={battle.characterId ?? ''} onChange={e=>update({characterId:e.target.value||undefined})}>
        <option value="">不引用人物</option>
        {portraits.map(c=><option key={c.id} value={c.id}>{c.name||c.id}</option>)}
        {battle.characterId && !portraits.some(c=>c.id===battle.characterId) && <option value={battle.characterId}>{linked?.name || battle.characterId}（立绘不可用）</option>}
      </select></label>
      {!portraits.length && <p className="small muted">可先在「人物档案」上传立绘，回来直接选，不必再传。</p>}
      <label className="field">默认敌人形象<select value={battle.gender ?? 'male'} onChange={e=>update({gender:e.target.value as BattleDef['gender']})}><option value="male">男侠客</option><option value="female">女侠客</option></select></label>
      <div className="row"><label className="art-upload">导入专属立绘<input type="file" aria-label="导入本场专属立绘" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload('portrait',e.target.files?.[0]);e.target.value=''}}/></label>
      {battle.portrait && <button disabled={busy} onClick={()=>update({portrait:undefined})}>移除专属立绘</button>}</div>
    </div></div>
    <p className="small muted">支持 PNG、JPEG、WebP；人物建议用透明底。图片会压缩嵌入作品，离线可用。</p>
    {busy && <p role="status">正在处理图片…</p>}{error && <p role="alert">{error}</p>}
  </fieldset>
}
export function BattleEditor({pack,battle,onChange,scope='choice'}:Props) {
  const keys=combatKeys(pack)
  if (!battle) return <button onClick={()=>onChange({interactive:true,gender:'male',name:'过路侠客',attrs:Object.fromEntries(keys.map(id=>[id,pack.attrs.find(a=>a.id===id)?.init??0])),martialArts:[],win:[],lose:[]})}>{scope==='choice'?'+ 添加战斗':'+ 添加事件战斗'}</button>
  const enemy=fighter(pack,battle.name,battle.attrs,battle.martialArts)
  const update=(p:Partial<BattleDef>)=>onChange({...battle,...p})
  const arts=pack.martialArts??[]
  const relevantAttrs=[...new Set([...keys,...arts.filter(a=>battle.martialArts.includes(a.id)).flatMap(a=>a.moves?.filter(m=>m.scale>0 && m.attr).map(m=>m.attr)??[])])]
  return <div className="section combat-authoring">
    <div className="row battle-heading"><div><small>{scope==='event'?'事件默认战斗':'此选项的战斗'}</small><b> {battle.name || '未命名对手'} · 气血 {enemy.hp}</b></div>
      <button className="danger ghost" onClick={()=>{if(window.confirm('移除本场战斗和胜负效果？'))onChange()}}>移除战斗</button></div>
    {!battle.interactive && <div className="legacy-notice"><b>兼容模式 · 旧版自动交手</b><p>保留此模式不会改变原剧情的胜负算法。升级后由玩家主动施招，分支配置保留。</p><button onClick={()=>update({interactive:true})}>升级为招式战斗</button></div>}
    <label className="field">对手姓名<input value={battle.name} onChange={e=>update({name:e.target.value})}/></label>
    <div className="row">{relevantAttrs.map(id=><label key={id}>{pack.attrs.find(a=>a.id===id)?.name ?? id}
      <input type="number" style={{width:70}} min={0} max={100} value={battle.attrs[id]??0} onChange={e=>update({attrs:{...battle.attrs,[id]:Math.round(Math.min(100,Math.max(0,Number(e.target.value)||0)))}})}/></label>)}</div>
    <fieldset className="trial-toggles"><legend>对手武学</legend>
      {!arts.length && <small>可在「世界设定 → 武学」中添加武学和招式。</small>}
      <div className="row">{[...new Set([...arts.map(a=>a.id),...battle.martialArts])].map(id=><label key={id}><input type="checkbox" checked={battle.martialArts.includes(id)} onChange={e=>update({martialArts:e.target.checked?[...battle.martialArts,id]:battle.martialArts.filter(x=>x!==id)})}/>{arts.find(a=>a.id===id)?.name||'已缺失 · '+id}</label>)}</div></fieldset>
    {battle.interactive ? <BattleArt pack={pack} battle={battle} update={update}/> : <p className="small muted">旧版交手：自动结算，最多六回合。</p>}
    <p className="small">胜负由剧情作者安排：在对应分支添加后续或结局。战败不会默认结束人生。</p>
    {(['win','lose'] as const).map(key=><div className="field" key={key}><b>{key==='win'?'战胜后':'战败后'}</b><EffectEditor pack={pack} value={battle[key]} onChange={effects=>update({[key]:effects})}/></div>)}
  </div>
}
