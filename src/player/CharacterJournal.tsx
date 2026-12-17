import { Encounter, portraitFor } from './portable/Encounter'
import { useState } from 'react'
import type { ContentPack, GameState } from '../core'
import { characterName, knownCharacters, memoryDefinition, relationshipLabel, renderText } from '../core'

/** 只列已相识的人与已获得的记忆，作者备注和未发生的伏笔不会进入视图。 */
export function CharacterJournal({ pack, state, resolvePortrait = portraitFor }: { pack: ContentPack; state: GameState; resolvePortrait?: typeof portraitFor }) {
  const [replay, setReplay] = useState(false)
  const [selected, setSelected] = useState('')
  const known = knownCharacters(pack, state)
  if (known.length === 0) return null
  const person = known.find((c) => c.id === selected) ?? known[0]
  const character = person.definition
  const portrait = character && resolvePortrait(character)
  const memories = (character?.memories ?? []).filter((m) => Object.hasOwn(state.memories ?? {}, m.id))
    .sort((a, b) => state.memories![a.id].age - state.memories![b.id].age)
  const encounters = state.log.filter((entry) => pack.events.find((e) => e.id === entry.eventId)?.characters?.includes(person.id)
    || entry.relationChanges?.some((c) => c.npc === person.id)
    || [...(entry.memoriesGained ?? []), ...(entry.memoriesLost ?? [])].some((id) => memoryDefinition(pack, id)?.character.id === person.id))
  return <details className="character-journal">
    <summary><span>江湖故人</span><small>{known.length} 位相识 · 展卷看牵绊</small></summary>
    <div className="journal-layout">
      <nav className="journal-index" aria-label="相识人物">{known.map((c) => <button key={c.id} className={person.id === c.id ? 'active' : ''} aria-pressed={person.id === c.id} onClick={() => setSelected(c.id)}>{characterName(pack, c.id)}</button>)}</nav>
      <article className="journal-page">
        <div className="journal-heading">{portrait ? <img className="journal-portrait" src={portrait} alt={character!.name + '立绘'} /> : <span className="journal-monogram">{characterName(pack, person.id).slice(0, 1)}</span>}<div><h3>{characterName(pack, person.id)}</h3><p>{character?.subtitle || '江湖相识'}</p></div></div>
        {character && <button className="journal-replay" onClick={() => setReplay(true)}>回看初识</button>}
        {character && replay && <Encounter person={{ ...character, portrait }} onDismiss={() => setReplay(false)} />}
        {character?.bio && <p className="journal-bio">{character.bio}</p>}
        <div className="journal-bonds"><span title="关系数值对应的亲疏程度">{relationshipLabel(state.relations[person.id] ?? 0)} · 情分 {state.relations[person.id] ?? 0}</span>{[...new Set(memories.map((m) => m.bond).filter(Boolean))].map((bond) => <span key={bond} className="memory-bond">{bond}</span>)}</div>
        <h4>心中留痕</h4>
        {memories.length === 0 ? <p className="journal-empty">故事才刚开始，来日尚长。</p> : <ol className="journal-memories">{memories.map((m) => <li key={m.id}><span className="memory-age">{state.memories![m.id].age} 岁</span><div><b>{m.title}</b><p>{renderText(m.text, { ...state, age: state.memories![m.id].age }, pack)}</p></div></li>)}</ol>}
        {encounters.length > 0 && <details className="journal-encounters"><summary>与你相逢的 {encounters.length} 件往事</summary><ol>{encounters.map((e, i) => <li key={i}><span>{e.age} 岁</span> · {e.eventTitle}{e.choiceText ? ` · ${e.choiceText}` : ''}</li>)}</ol></details>}
      </article>
    </div>
  </details>
}
