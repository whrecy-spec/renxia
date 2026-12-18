import { combatKeys, fighter } from './battle'
import { createRng } from './rng'
import type { BattleDef, ContentPack, GameState, MartialMove } from './types'

/** Deterministic combat kept separate from story RNG. Only the selected sequence, not trusted HP or verdicts, is saved. */
export const ROUND_LIMIT = 30
type Status = NonNullable<MartialMove['status']>
export type EquippedMove = MartialMove & { key: string; art: string; artName: string; kind: string }
export interface Combatant {
  name: string; hp: number; max: number; attrs: Record<string, number>; moves: EquippedMove[]
  ready: Record<string, number>; statuses: Partial<Record<Status['kind'], { value: number; end: number }>>
}
export interface Strike {name:string; vfx:MartialMove['vfx']; kind:'hit'|'evade'|'support'; raw:number; damage:number; applied?:Status}
export interface Turn {round:number; hero:Strike; rival?:Strike}
export interface Encounter { hero:Combatant; rival:Combatant; round:number; seed:number; turns:Turn[]; actions:string[]; verdict?:boolean }
const limit = (v:number, low:number, high:number) => Number.isFinite(v) ? Math.max(low,Math.min(high,v)) : low
const basic = (power:string):MartialMove => ({id:'basic',name:'平击',base:8,attr:power,scale:.3,cd:0,vfx:'slash'})
function actor(pack:ContentPack,name:string,attrs:Record<string,number>,ids:string[]):Combatant {
  const f=fighter(pack,name,attrs,ids), power=combatKeys(pack)[2], fallback=basic(power)
  const moves:EquippedMove[]=[]
  for(const id of new Set(ids)){
    const a=pack.martialArts?.find(x=>x.id===id); if(!a) continue
    // Old catalog entries still grant a playable first form without modifying the source pack.
    for(const m of a.moves?.length?a.moves:[{...fallback,name:a.name+' · 起式'}]){
      const key=JSON.stringify([a.id,m.id]); if(!moves.some(x=>x.key===key))
        moves.push({...m,key,art:a.id,artName:a.name,kind:a.kind??'external'})
    }
  }
  moves.push({...fallback,key:'basic',art:'',artName:'基础',kind:'external'})
  return {name:f.name,hp:f.hp,max:f.hp,attrs,moves,ready:{},statuses:{}}
}
export function beginEncounter(pack:ContentPack,state:GameState,b:BattleDef):Encounter{
  const hero=actor(pack,'游侠',state.attrs,state.martialArts??[]),rival=actor(pack,b.name?.trim()||'守关客',b.attrs,b.martialArts)
  let seed=(state.seed ^ Math.imul(state.age,31) ^ Math.imul(state.log.length,131))>>>0
  for(const ch of rival.name)seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0
  return {hero,rival,round:1,seed,turns:[],actions:[]}
}
export const remainingCD=(who:Combatant,m:EquippedMove,round:number)=>Math.max(0,(who.ready[m.key]??0)-round)
export const rawPower=(who:Combatant,m:EquippedMove)=>Math.round(limit(m.base+limit(who.attrs[m.attr]??0,0,100)*m.scale,0,99999))
const val=(a:Combatant,k:Status['kind'],round:number)=>((a.statuses[k]?.end??0)>=round?a.statuses[k]?.value??0:0)
export function enemyIntent(s:Encounter):EquippedMove {
  const ms=s.rival.moves.filter(m=>m.key!=='basic'&&!remainingCD(s.rival,m,s.round))
  return ms.length?ms[(s.round-1)%ms.length]:s.rival.moves[s.rival.moves.length-1]
}
function ai(s:Encounter){ return s.hero.moves.filter(m=>!remainingCD(s.hero,m,s.round)).sort((a,b)=>rawPower(s.hero,b)-rawPower(s.hero,a))[0] }
const clone=(a:Combatant)=>({...a,ready:{...a.ready},statuses:{...a.statuses}})
export function playMove(s:Encounter,key:string):Encounter{
  const m=s.hero.moves.find(x=>x.key===key)
  if(s.verdict!==undefined||!m||remainingCD(s.hero,m,s.round))throw Error('当前无法施展该招式。')
  const h=clone(s.hero),e=clone(s.rival),rng=createRng(s.seed),r=s.round
  function cast(from:Combatant,to:Combatant,move:EquippedMove,second:boolean):Strike{
    from.ready[move.key]=r+1+Math.floor(limit(move.cd,0,99))
    const raw=rawPower(from,move)
    const miss=raw>0 && rng.next()*100<val(to,'evade',r)
    const healthHit=raw>0&&!miss
    const damage=healthHit?Math.min(to.hp,Math.round(raw*(1-val(from,'weaken',r)/100)*(1-val(to,'guard',r)/100))):0
    to.hp-=damage
    const st=move.status,applied=st&&(st.trigger==='cast'||healthHit)?st:undefined
    if(applied){
      const target=applied.kind==='weaken'?to:from
      // Status lasts for N opportunities to affect a strike. A second actor
      // casting after the first strike starts its duration with next round.
      const starts=r+(second?1:0)
      target.statuses[applied.kind]={value:limit(applied.value,0,100),end:starts+Math.floor(limit(applied.duration,1,99))-1}
    }
    return {name:move.name,vfx:move.vfx,kind:!raw?'support':miss?'evade':'hit',raw,damage,applied}
  }
  const hero=cast(h,e,m,false), rival=e.hp>0?cast(e,h,enemyIntent(s),true):undefined
  const verdict=e.hp===0?true:h.hp===0?false:r>=ROUND_LIMIT?h.hp*e.max>=e.hp*h.max:undefined
  return {hero:h,rival:e,round:r+1,seed:rng.state(),turns:[...s.turns,{round:r,hero,rival}],actions:[...s.actions,key],verdict}
}
export function settleEncounter(pack:ContentPack,state:GameState,b:BattleDef,actions?:readonly string[]){
  let s=beginEncounter(pack,state,b)
  if(actions){
    if(!Array.isArray(actions)||actions.length>ROUND_LIMIT)throw Error('交手记录无效。')
    for(const key of actions)s=playMove(s,key)
    if(s.verdict===undefined)throw Error('交手尚未结束。')
  } else while(s.verdict===undefined)s=playMove(s,ai(s).key)
  return {won:s.verdict,summary:'与'+s.rival.name+'交手'+s.turns.length+'回合，'+(s.verdict?'你略胜一筹':'你惜败一招')+'。'}
}
