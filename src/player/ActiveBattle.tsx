import { useEffect, useRef, useState } from 'react'
import { beginEncounter, enemyIntent, playMove, rawPower, remainingCD, ROUND_LIMIT, type Combatant, type Strike } from '../core/activeBattle'
import { battlePortrait } from '../core/battleAssets'
import type { BattleDef, ContentPack, GameState } from '../core/types'
import { CombatFX, vfxNames } from './CombatFX'
import { arena, female, male } from './battleArtFiles'
import './activeBattle.css'

const names={guard:'减伤',evade:'闪避',weaken:'虚弱'}
const kindName:Record<string,string>={external:'外功',internal:'内功',movement:'轻功'}
function Gauge({a,r}:{a:Combatant;r:number}){
  return <div className="rx-gauge"><b>{a.name}</b><span>{a.hp} / {a.max}</span><i><em style={{width:(100*a.hp/a.max)+'%'}}/></i>
    <small>{Object.entries(a.statuses).filter(([,v])=>v.end>=r).map(([k,v])=>names[k as keyof typeof names]+v.value+'% · '+(v.end-r+1)+'回合').join('　')}</small></div>
}
function words(strike:Strike){const action=strike.kind==='evade'?'落空 · 对手闪避':strike.kind==='support'?'运功':('造成 '+strike.damage+' 点伤害')+(strike.damage<strike.raw?'（原 '+strike.raw+'）':''); return action+(strike.applied?' · '+names[strike.applied.kind]+strike.applied.value+'%（'+strike.applied.duration+'回合）':'')}
export function ActiveBattle({pack,state,battle,finish}:{pack:ContentPack;state:GameState;battle:BattleDef;finish:(actions:string[])=>void}){
  const [s,update]=useState(()=>beginEncounter(pack,state,battle))
  const [art,setArt]=useState(s.hero.moves[0].art)
  const [phase,setPhase]=useState<'ready'|'hero'|'rival'>('ready')
  const last=s.turns.at(-1), done=s.verdict!==undefined, target=enemyIntent(s)
  const shownRound=phase==='ready'?s.round:last?.round??s.round
  const shownResult=done&&phase==='ready'
  useEffect(()=>{
    if(phase==='ready')return
    const t=window.setTimeout(()=>setPhase(phase==='hero'&&last?.rival?'rival':'ready'),phase==='hero'?480:400)
    return ()=>window.clearTimeout(t)
  },[phase,last])
  const fallback=battle.gender==='female'?female:male
  const port=pack.characters?.find(c=>c.id===battle.characterId)?.portrait
  const src=battlePortrait(pack,battle)||fallback
  const audio=useRef<AudioContext | null>(null)
  const [audible,setAudible]=useState(false)
  useEffect(()=>()=>{const ctx=audio.current; if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{})},[])
  const toggleAudio=async()=>{
    if(audible){setAudible(false);return}
    try{
      const ctx=audio.current??new AudioContext()
      audio.current=ctx
      await ctx.resume()
      setAudible(true)
    }catch{setAudible(false)}
  }
  const fx=phase==='hero'?last?.hero:phase==='rival'?last?.rival:undefined
  const visibleAtHero=phase==='hero' ? fx?.kind==='support' : fx?.kind!=='support'
  useEffect(()=>{
    const ctx=audio.current
    if(!audible||!fx||!ctx||ctx.state!=='running')return
    const t=ctx.currentTime,voice=ctx.createOscillator(),gain=ctx.createGain()
    const pitch={slash:465,impact:135,palm:210,ward:390,step:680}[fx.vfx]
    voice.type=fx.kind==='hit'?'triangle':'sine';voice.frequency.setValueAtTime(pitch,t)
    voice.frequency.exponentialRampToValueAtTime(fx.kind==='evade'?pitch*1.6:pitch*.25,t+.14)
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.095,t+.006);gain.gain.exponentialRampToValueAtTime(.0001,t+.17)
    voice.connect(gain);gain.connect(ctx.destination);voice.start(t);voice.stop(t+.18)
    voice.onended=()=>{voice.disconnect();gain.disconnect()}
  },[audible,fx])
  const hit=fx?.kind==='hit'
  const arts=Array.from(new Map(s.hero.moves.map(m=>[m.art,m])).values())
  return <section className="rx-combat" aria-label="招式交手">
    <div className="rx-top"><span>任侠　／　武斗录</span><button type="button" className="rx-audio" aria-pressed={audible} onClick={toggleAudio}>音效 · {audible?'开':'关'}</button><strong>{shownResult?'胜负已分':'第 '+shownRound+' 回合'}</strong></div>
    <div className={'rx-stage'+(hit?' rx-shake':'')} key={s.turns.length+'-'+phase}>
      <img className="rx-backdrop" alt="" src={battle.background||arena} onError={e=>{if(e.currentTarget.getAttribute('src')!==arena)e.currentTarget.src=arena}}/><div className="rx-veil"/>
      <div className={'rx-figure'+(hit&&!visibleAtHero?' rx-recoil':'')}><img src={src} alt={s.rival.name+'立绘'} onError={e=>{const current=e.currentTarget.getAttribute('src');if(current!==fallback)e.currentTarget.src=port&&current===battle.portrait&&port!==current?port:fallback}}/></div>
      <div className="rx-depth" aria-hidden="true"><i/><i/><i/></div>
      <div className="rx-op"><Gauge a={s.rival} r={shownRound}/></div>
      <div className="rx-stage-copy"><small>武　／　切　磋</small><h3>{shownResult?(s.verdict?'胜 · 收招':'败 · 收势'):s.rival.name}</h3><p>{shownResult?'胜负将由剧情承接。':phase!=='ready'?'正在交招…':('对手意图：'+target.name+(rawPower(s.rival,target)?' · 威力 '+rawPower(s.rival,target):' · 运功'))}</p></div>
      {fx&&<div className={'rx-hitbox '+(visibleAtHero?'hero':'enemy')}><CombatFX vfx={fx.kind==='evade'?'step':fx.vfx}/><b>{fx.kind==='hit'?'−'+fx.damage:fx.kind==='evade'?'闪避':'运功'}</b></div>}
    </div>
    <Gauge a={phase==='hero'&&last?.rival?{...s.hero,hp:s.hero.hp+last.rival.damage}:s.hero} r={phase==='ready'?s.round:(last?.round??s.round)}/>
    <div className="rx-readout" aria-live="polite">{last?<><b>第 {last.round} 回合</b>　你使「{last.hero.name}」，{words(last.hero)}。{last.rival&&phase!=='hero'&&<>对方以「{last.rival.name}」回应，{words(last.rival)}。</>}</>:'选定一门武学，再点招式出手。每次出手消耗一回合。'}</div>
    {done?<button className="primary rx-finish" onClick={()=>finish(s.actions)} disabled={phase!=='ready'}>收招，继续剧情</button>:<>
      <div className="rx-arts" aria-label="选择武学">{arts.map(m=><button type="button" key={m.art} aria-pressed={art===m.art} onClick={()=>setArt(m.art)}><small>{m.art?kindName[m.kind]:'通用'}</small> {m.artName}</button>)}</div>
      <div className="rx-forms">{s.hero.moves.filter(m=>m.art===art).map(m=>{
        const cd=remainingCD(s.hero,m,s.round), power=rawPower(s.hero,m)
        return <button type="button" key={m.key} disabled={!!cd||phase!=='ready'} onClick={()=>{if(phase==='ready'){update(playMove(s,m.key));setPhase('hero')}}}><small>{vfxNames[m.vfx]}　{cd?'冷却 '+cd+' 回合':'CD '+m.cd}</small><strong>{m.name}</strong><span>{power?'威力 '+power:'调息'}{m.status&&(' · '+names[m.status.kind]+m.status.value+'% / '+m.status.duration+'回合')}</span></button>
      })}</div></>}
    <details className="rx-ledger"><summary>战报与规则</summary><p>双方轮流出招；基础「平击」始终可用。冷却 N 回合须再行动 N 次。相同状态再次施展时刷新；{ROUND_LIMIT} 回合后按剩余气血比例决胜，平手玩家胜。</p>{s.turns.map(t=><p key={t.round}>{t.round}. {t.hero.name}：{words(t.hero)}。{t.rival&&t.rival.name+'：'+words(t.rival)+'。'}</p>)}</details>
  </section>
}
