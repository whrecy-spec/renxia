import type { BattleDef, ChoiceDef, ContentPack, GameState } from './types'
import { martialArtName } from './martialArts'

/** 仅用于静态引用检查，不可用于执行效果。 */
export function choiceEffects(c: ChoiceDef) {
  return c.battle ? [...c.effects, ...c.battle.win, ...c.battle.lose] : c.effects
}

export const combatAttrs = ['genggu', 'neigong', 'wugong'] as const

export const combatKeys = (pack: ContentPack) => pack.rules?.combat ?? combatAttrs
export const decayKey = (pack: ContentPack) => pack.rules?.decayAttr ?? 'shouyuan'

export function fighter(pack: ContentPack, name: string, attrs: Record<string, number>, ids: string[]) {
  const value = (key: string) => Math.max(0, Math.min(100, attrs[key] ?? 0))
  const arts = [...new Set(ids)].filter(id => pack.martialArts?.some(a => a.id === id))
  const bonus = arts.length * 3
  const [body, inner, power] = combatKeys(pack)
  const hp = 30 + Math.floor(value(body) / 2 + value(inner) / 3)
  const attack = 10 + Math.floor(value(power) / 3 + value(inner) / 6) + bonus
  return { name, hp, attack, bonus, moves: arts.map(id => martialArtName(pack, id)) }
}

export type Fighter = ReturnType<typeof fighter>

// 展示、存档重放与批量模拟共用，不消耗剧情随机数。
export function duel(pack: ContentPack, state: GameState, battle: BattleDef) {
  const hero = fighter(pack, '你', state.attrs, state.martialArts ?? [])
  const rival = fighter(pack, battle.name.trim() || '无名侠客', battle.attrs, battle.martialArts)
  let left = hero.hp, right = rival.hp
  const rounds = []
  const move = (f: Fighter, i: number) => {
    const moves = f.moves.length ? f.moves : ['拨云见日', '燕子回身', '长风破浪']
    return moves[i % moves.length]
  }
  for (let i = 0; i < 6 && left && right; i++) {
    const dealt = Math.min(right, hero.attack)
    right -= dealt
    const taken = right ? Math.min(left, rival.attack) : 0
    left -= taken
    rounds.push({ left, right, dealt, taken, heroMove: move(hero, i), rivalMove: move(rival, i + 1) })
  }
  const won = left * rival.hp >= right * hero.hp
  const summary = `与${rival.name}交手${rounds.length}回合，${won ? '你略胜一筹' : '你惜败一招'}。`
  return { hero, rival, rounds, won, summary }
}
