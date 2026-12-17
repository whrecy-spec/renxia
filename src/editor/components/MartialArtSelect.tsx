import type { ContentPack } from '../../core'

export function MartialArtSelect({ pack, value, onChange }: { pack: ContentPack; value: string; onChange: (id: string) => void }) {
  const arts = pack.martialArts ?? []
  return (
    <select className="martial-art-select" aria-label="选择武学" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{arts.length ? '（选择武学）' : '（先在世界设定添加武学）'}</option>
      {value && !arts.some((art) => art.id === value) && <option value={value}>已缺失 · {value}</option>}
      {arts.map((art, i) => <option key={i} value={art.id}>{art.name.trim() || art.id}</option>)}
    </select>
  )
}
