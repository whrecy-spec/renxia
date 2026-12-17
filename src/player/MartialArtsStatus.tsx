import type { ContentPack, GameState } from '../core'
import { martialArtName } from '../core'
import './martial-arts.css'

export function MartialArtsStatus({ pack, state }: { pack: ContentPack; state: GameState }) {
  const known = state.martialArts ?? []
  if (!pack.martialArts?.length && !known.length) return null

  return (
    <section className="martial-arts-status" aria-label="已掌握的武学">
      <b>武学</b>
      {known.length ? (
        <ul tabIndex={0} aria-label="武学列表">
          {known.map((id) => (
            <li key={id} title={pack.martialArts?.find((art) => art.id === id)?.desc}>{martialArtName(pack, id)}</li>
          ))}
        </ul>
      ) : <span>尚未掌握</span>}
    </section>
  )
}
