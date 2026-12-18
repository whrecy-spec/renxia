import { describe, it, expect } from 'vitest'
import { beginEncounter, playMove, enemyIntent, remainingCD, ROUND_LIMIT, settleEncounter } from './activeBattle'
import { LifeEngine } from './engine'
import type { BattleDef, ContentPack, MartialMove } from './types'
import { contentKey, nextInteractive, replayProgress } from '../player/portable/progress'

const form=(id:string, extra:Partial<MartialMove>={}):MartialMove=>({id,name:id,base:9,attr:'power',scale:.1,cd:0,vfx:'slash',...extra})
const b:BattleDef={interactive:true,name:'守关客',attrs:{body:100,power:40},martialArts:[],win:[{op:'triggerEvent',eventId:'win'}],lose:[{op:'triggerEvent',eventId:'lose'}]}
function fixture():ContentPack{
  return {schemaVersion:1,packId:'mechanics-test',title:'招式试验',startAge:18,maxAge:25,
    attrs:[{id:'power',name:'武学',min:0,max:100,init:20}],rules:{combat:['body','inner','power']},
    martialArts:[{id:'art',kind:'internal',name:'虚构武学',moves:[
      form('重击',{base:500,cd:2}),form('避',{base:0,scale:0,cd:2,vfx:'step',status:{kind:'evade',value:100,duration:2,trigger:'cast'}}),
      form('守',{base:0,scale:0,vfx:'ward',status:{kind:'guard',value:65,duration:1,trigger:'cast'}}),
      form('弱',{status:{kind:'weaken',value:50,duration:2,trigger:'hit'}}),
    ]}],origins:[{id:'origin',name:'开局',desc:'',weight:1,effects:[{op:'learnMartialArt',martialArtId:'art'}]}],
    events:[{id:'fight',title:'相逢',text:'试招',tags:[],kind:'chapter',weight:0,priority:100,once:true,choices:[{id:'duel',text:'交手',effects:[],battle:b}]},
      ...['win','lose'].map(id=>({id,title:id,text:'分支',weight:0,tags:[],kind:'chain' as const}))],endings:[]}
}
describe('主动武学回合与剧情结算',()=>{
 it('按已学武学列出多个招式，同名招式分门独立；属性系数生效',()=>{
    const p=fixture();p.martialArts!.push({id:'other',name:'另一本',moves:[form('弱')]})
    const st=new LifeEngine(p,9).state;st.martialArts=['art','other','art']
    const s=beginEncounter(p,st,b)
    expect(s.hero.moves.filter(m=>m.id==='弱').map(m=>m.art)).toEqual(['art','other'])
    const cast=playMove(s,s.hero.moves.find(m=>m.id==='弱')!.key)
    expect(cast.turns[0].hero.raw).toBe(11)
    expect(cast.turns[0].rival!.damage).toBe(10)
    expect(s.hero.hp).toBe(s.hero.max)
  })
 it('CD 2 封锁随后两次行动，闪避持续两次敌方行动，免伤按百分比结算',()=>{
    const p=fixture(),st=new LifeEngine(p,9).state;st.martialArts=['art'];st.attrs.body=100
    let s=beginEncounter(p,st,b)
    const dodge=s.hero.moves.find(m=>m.id==='避')!,guard=s.hero.moves.find(m=>m.id==='守')!
    s=playMove(s,dodge.key);expect(s.turns.at(-1)?.rival?.kind).toBe('evade')
    expect(remainingCD(s.hero,dodge,s.round)).toBe(2);expect(()=>playMove(s,dodge.key)).toThrow()
    s=playMove(s,'basic');expect(s.turns.at(-1)?.rival?.kind).toBe('evade')
    expect(remainingCD(s.hero,dodge,s.round)).toBe(1)
    s=playMove(s,guard.key);expect(s.turns.at(-1)?.rival).toMatchObject({kind:'hit',raw:20,damage:7})
    expect(remainingCD(s.hero,dodge,s.round)).toBe(0)
  })
 it('未命中不施加命中触发的状态，出招触发仍会生效',()=>{
    const p=fixture(),st=new LifeEngine(p,37).state;st.martialArts=['art'];let s=beginEncounter(p,st,b)
    s.rival.statuses.evade={value:100,end:3}
    const m=s.hero.moves.find(m=>m.id==='弱')!
    const t=playMove(s,m.key);expect(t.turns[0].hero.kind).toBe('evade');expect(t.rival.statuses.weaken).toBeUndefined()
    s.hero.moves=s.hero.moves.map(x=>x===m?{...m,status:{...m.status!,trigger:'cast'}}:x)
    expect(playMove(s,m.key).rival.statuses.weaken?.value).toBe(50)
  })
 it('敌方也根据已学武学行动并遵守冷却；旧武学有起式',()=>{
    const p=fixture();p.martialArts!.push({id:'old',name:'旧武学'})
    const st=new LifeEngine(p,37).state;st.attrs.body=100;st.martialArts=['old']
    p.martialArts![0].moves=[form('敌招',{cd:2})]
    const s=beginEncounter(p,st,{...b,martialArts:['art']})
    expect(s.hero.moves[0].name).toBe('旧武学 · 起式');expect(enemyIntent(s).name).toBe('敌招')
    expect(enemyIntent(playMove(s,s.hero.moves[0].key)).name).toBe('平击')
  })
 it('同一遭遇的不同真实操作能分流胜负，续玩重放相同行动；非法记录不能结算',()=>{
    const p=fixture()
    for(const win of [true,false]){
      const engine=new LifeEngine(p,22,{}, {originId:'origin'})
      expect(nextInteractive(engine)).toMatchObject({event:{id:'fight'}})
      let s=beginEncounter(p,engine.state,b)
      expect(s.hero.moves[0].art).toBe('art')
      const winMove=s.hero.moves.find(m=>m.id==='重击')!
      expect(()=>engine.choose('duel',['no-such-move'])).toThrow()
      expect(engine.currentEvent?.id).toBe('fight')
      while(s.verdict===undefined)s=playMove(s,win?winMove.key:'basic')
      expect(s.verdict).toBe(win)
      expect(engine.choose('duel',s.actions)).toBeTruthy()
      const next=nextInteractive(engine);expect(next).toMatchObject({event:{id:win?'win':'lose'}})
      const restored=replayProgress(p,{seed:22,originId:'origin',contentKey:contentKey(p),ops:[{t:'choose',id:'duel',moves:s.actions}]})
      expect(restored.step).toEqual(next);expect(restored.lastEntry?.logs).toEqual(engine.state.log[0].logs)
    }
  })
 it('回合上限、损坏和未完结记录均有界',()=>{
    const p=fixture(),st=new LifeEngine(p,7).state
    expect(()=>settleEncounter(p,st,b,[])).toThrow()
    expect(()=>settleEncounter(p,st,b,Array(ROUND_LIMIT+1).fill('basic'))).toThrow()
    expect(settleEncounter(p,st,b)).toEqual(settleEncounter(p,st,b))
  })
})
