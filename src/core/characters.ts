import type { ContentPack, GameState } from './types'

export const characterName = (pack: ContentPack | undefined, id: string) =>
  pack?.characters?.find((c) => c.id === id)?.name || id

export function memoryDefinition(pack: ContentPack | undefined, id: string) {
  for (const character of pack?.characters ?? []) {
    const memory = character.memories.find((m) => m.id === id)
    if (memory) return { character, memory }
  }
  return undefined
}

export function meetCharacter(state: GameState, id: string) {
  state.metCharacters ??= []
  if (id && !state.metCharacters.includes(id)) state.metCharacters.push(id)
}

export function knownCharacters(pack: ContentPack, state: GameState) {
  const ids = new Set(state.metCharacters ?? [])
  Object.keys(state.relations).forEach((id) => ids.add(id))
  for (const id of Object.keys(state.memories ?? {})) {
    const def = memoryDefinition(pack, id)
    if (def) ids.add(def.character.id)
  }
  return [...ids].map((id) => ({ id, definition: pack.characters?.find((c) => c.id === id) }))
}

export const relationshipLabel = (value: number) =>
  value >= 50 ? '相知甚深' : value >= 20 ? '日渐亲近' : value <= -50 ? '积怨已深' : value <= -20 ? '渐生嫌隙' : '初识之交'
