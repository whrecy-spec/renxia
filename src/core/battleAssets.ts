import type { BattleDef, ContentPack } from './types'

// Only read artwork that the creator explicitly imported into the work.
export function battlePortrait(pack: ContentPack, battle: BattleDef): string | undefined {
  return battle.portrait || pack.characters?.find(c => c.id === battle.characterId)?.portrait || undefined
}
