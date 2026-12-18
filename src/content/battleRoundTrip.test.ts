import { describe,it,expect } from 'vitest'
import type { ContentPack, MartialMove, BattleDef } from '../core/types'
import { withEventBattle } from '../core/battleChoices'
import { battlePortrait } from '../core/battleAssets'
import { playerPack } from './playerPack'
import { validatePackShape } from './validation'
import { emptyPack } from './empty'
import { LifeEngine } from '../core/engine'
import { connectBranch } from '../editor/canvas/layout'
import { eventRoutes } from '../core/eventRoutes'
const image = 'data:image/png;base64,AAAA'
const move:MartialMove={id:'river',name:'行云',base:4,attr:'wugong',scale:0.5,cd:2,vfx:'palm',status:{kind:'weaken',duration:2,value:35,trigger:'hit'}}
const battle:BattleDef={interactive:true,name:'试招者',attrs:{},martialArts:['test'],gender:'female',characterId:'actor',background:image,win:[{op:'endGame',endingId:'w'}],lose:[{op:'endGame',endingId:'l'}]}
function story():ContentPack {return {...emptyPack('fixture-fight'),martialArts:[{id:'test',name:'散手',kind:'external',moves:[structuredClone(move)]}],characters:[{id:'actor',name:'对手',subtitle:'',bio:'',memories:[],portrait:image}],events:[{id:'book',title:'切磋',text:'试招',tags:[],kind:'chapter',weight:0,battle:structuredClone(battle),effects:[]}]}}
describe('battle package boundary',()=>{
  it('copies configurable moves, references, scenes and branches but not editor-only additions',()=>{
    const p=story(), e=p.events[0];e.note='secret-note'
    Object.assign(p.martialArts![0].moves![0].status!,{privateMemo:'secret-note'})
    const exported=playerPack(p);expect(JSON.stringify(exported)).not.toContain('secret-note')
    expect(exported.martialArts).toEqual([{...p.martialArts![0],moves:[move]}])
    const b=exported.events[0].battle!;expect(b).toEqual(battle);expect(battlePortrait(exported,b)).toEqual(image)
    expect(eventRoutes(e).map(r=>r.target)).toEqual(['w','l'])
    expect(validatePackShape(JSON.parse(JSON.stringify(exported)))).toBe(true)
  })
  it('uses the authored override first and falls back for deleted characters',()=>{
    const p=story();expect(battlePortrait(p,{...battle,portrait:image+'AA'})).toBe(image+'AA')
    expect(battlePortrait(p,{...battle,characterId:'deleted'})).toBeUndefined()
  })
  it('preserves encounter precedence and direct effects when no choice is available',()=>{
    const e=story().events[0]
    const direct=withEventBattle(e,[]);expect(direct).toHaveLength(1);expect(direct[0].effects).toBe(e.effects)
    const own={...battle,name:'专属'}; const choices=[{id:'a',text:'1',effects:[]},{id:'b',text:'2',effects:[],battle:own}]
    expect(withEventBattle(e,choices).map(c=>c.battle?.name)).toEqual(['试招者','专属'])
    expect(withEventBattle({...e,battle:undefined},choices)).toBe(choices)
  })
  it('plays an event-only encounter once, applies direct effects and never records a fictional author choice',()=>{
    const p=story(),ev=p.events[0];ev.choices=[{id:'@event-battle',text:'隐藏选项',requires:{flag:'absent'},effects:[]}]
    ev.effects=[{op:'setFlag',flag:'visited'}];ev.battle!.win=[];ev.battle!.lose=[]
    const routes=eventRoutes(ev,true),slot=routes.find(r=>r.slot?.result==='win')!.slot
    const linked=connectBranch(ev,'victory',slot);expect(linked.battle!.win).toEqual([{op:'triggerEvent',eventId:'victory'}])
    const engine=new LifeEngine(p,41);const step=engine.openTrialEvent(ev.id)
    if(step?.type!=='event')throw Error('no event')
    const [pick]=step.choices;expect(pick.id).not.toBe('@event-battle')
    expect(engine.advanceCurrent()).toBeNull(); expect(engine.choose(pick.id)?.choiceId).toBeUndefined()
    expect(engine.state.flags.visited).toBe(true);expect(engine.state.eventCounts[ev.id]).toBe(1);expect(engine.state.choiceCounts).toEqual({})
  })
  it('rejects bad media, nonnumeric formula, negative cooldowns and invalid durations',()=>{
    const p=story();p.events[0].battle!.background='https://invalid.test/scene';expect(validatePackShape(p)).toBe(false)
    delete p.events[0].battle!.background;const m=p.martialArts![0].moves![0];m.cd=-1;expect(validatePackShape(p)).toBe(false)
    m.cd=1;m.status!.duration=0;expect(validatePackShape(p)).toBe(false);m.status!.duration=1;m.scale=NaN;expect(validatePackShape(p)).toBe(false)
  })
})
