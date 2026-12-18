import { useId, type CSSProperties } from 'react'
import type { MartialMove } from '../core/types'
import './activeBattle.css'

const palette = { slash:'#a2faff', impact:'#ffc974', palm:'#ff9072', ward:'#76e9bc', step:'#ccc2ff' }
export const vfxNames = { slash:'寒锋交斩', impact:'金石崩鸣', palm:'赤霞掌印', ward:'碧罡护体', step:'流萤掠影' }
export function CombatFX({vfx}:{vfx:MartialMove['vfx']}) {
  const tone=palette[vfx], id=useId().replace(/:/g,'')
  const config:CSSProperties={'--fx-tone':tone} as CSSProperties
  return <span aria-hidden="true" className={'rx-cfx rx-cfx-'+vfx} style={config}>
    <svg viewBox="-140 -90 280 180" preserveAspectRatio="xMidYMid meet">
      <defs><radialGradient id={id}><stop offset="0" stopColor="#fffde9"/><stop offset=".22" stopColor={tone} stopOpacity=".9"/><stop offset="1" stopColor={tone} stopOpacity="0"/></radialGradient></defs>
      <g className="rx-flare"><ellipse rx="58" ry="45" fill={'url(#'+id+')'}/></g>
      {vfx==='slash'&&<g className="rx-arc" fill={tone}><path d="M-130 52 Q-42 20 91 -68 Q29 -10 -53 30Z"/><path d="M-67 -67 Q-19 -24 83 59 Q4 21 -43 -29Z" fill="#fff5d8"/><path d="M-105 68 Q-44 42 29 -2 Q-10 28 -105 68Z"/></g>}
      {vfx==='impact'&&<g className="rx-wave" fill="none" stroke={tone}><ellipse rx="52" ry="37" strokeWidth="6"/><ellipse rx="73" ry="54" strokeWidth="1.5"/><path d="m-99 53 49-31 -12-1 40-21 M106 -31 39-1 53 0 17 17" strokeWidth="4"/></g>}
      {vfx==='palm'&&<g className="rx-wave" fill="none" stroke={tone}><circle r="36" strokeWidth="5"/><circle r="49" strokeDasharray="32 8" strokeWidth="2"/>{[0,60,120,180,240,300].map(a=><path key={a} transform={'rotate('+a+')'} d="M-8 -61 0 -74 8 -61 M0 -66V-52" strokeWidth="3"/>)}</g>}
      {vfx==='ward'&&<g className="rx-guard" stroke={tone} fill="none"><path d="M0 -62Q18 -46 51 -43 Q57 18 0 58 Q-57 18 -51 -43 Q-18 -46 0 -62Z" fill={tone} fillOpacity=".18" strokeWidth="3"/><path d="M0 -46Q16 -33 37 -31 Q40 12 0 44Q-40 12 -37 -31Q-16 -33 0 -46Z" strokeWidth="1.5"/><path d="m-13 3 9 9 21 -26" strokeWidth="4"/></g>}
      {vfx==='step'&&<g className="rx-drift" fill={tone}>{[-38,0,38].map((x,i)=><path key={x} opacity={.4+.28*i} transform={'translate('+x+' '+(-i*8)+')'} d="M-44 23Q-4 15 37 -38Q31 -1 -21 22Q-2 16 14 6Q-9 26 -44 23Z"/>)}</g>}
      <g stroke={tone}>{Array.from({length:16},(_,i)=><g key={i} transform={'rotate('+i*22.5+')'}><path className="rx-spark" d={i%2?'M12 0h14':'M9 0h23'} strokeWidth={i%3+1}/></g>)}</g>
    </svg>
  </span>
}
