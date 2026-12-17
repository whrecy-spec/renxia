import { portraits } from '../instance/portraits'
import { Encounter as SharedEncounter, portraitFor as customPortrait, useEncounters as sharedEncounters } from './portable/Encounter'
import type { CharacterDef, ContentPack } from '../core'
import type { ComponentProps } from 'react'
export function portraitFor(person: CharacterDef) {
  return customPortrait(person) ?? (person.preferMonogram ? undefined : portraits.get(person.name.trim()))
}
export function Encounter(props: ComponentProps<typeof SharedEncounter>) {
  return <SharedEncounter {...props} person={{ ...props.person, portrait: portraitFor(props.person) }} />
}
export function useEncounters(pack: ContentPack) {
  return sharedEncounters(pack, portraitFor)
}
