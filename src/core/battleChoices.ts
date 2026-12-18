import type { ChoiceDef, EventDef } from './types'

export function withEventBattle(ev: EventDef, available: ChoiceDef[]): ChoiceDef[] {
  if (!ev.battle) return available
  if (!available.length) {
    let id='@event-battle'
    while(ev.choices?.some(c=>c.id===id)) id+=':'
    return [{ id, text: '应战', battle: ev.battle, effects: ev.effects ?? [] }]
  }
  return available.map(c => c.battle ? c : { ...c, battle: ev.battle })
}
