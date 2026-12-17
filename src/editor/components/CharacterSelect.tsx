import { useMemo } from 'react'
import type { ContentPack } from '../../core'
import { packRefs } from '../authoring'

export function CharacterSelect({ pack, value, onChange, label = '选择人物' }: { pack: ContentPack; value: string; onChange: (id: string) => void; label?: string }) {
  const legacy = useMemo(() => [...packRefs(pack).relations].filter((id) => id && !pack.characters?.some((c) => c.id === id)), [pack])
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">（选择人物）</option>
    {(pack.characters ?? []).map((c) => <option key={c.id} value={c.id}>{c.name || '未命名人物'}</option>)}
    {legacy.map((id) => <option key={id} value={id}>{id}（未建档）</option>)}
    {value && !legacy.includes(value) && !pack.characters?.some((c) => c.id === value) && <option value={value}>{value}（未建档）</option>}
  </select>
}

export function MemorySelect({ pack, value, onChange, label = '选择人物记忆' }: { pack: ContentPack; value: string; onChange: (id: string) => void; label?: string }) {
  const memories = (pack.characters ?? []).flatMap((c) => c.memories.map((m) => ({ ...m, character: c.name })))
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">（先在人物档案中添加记忆）</option>
    {memories.map((m) => <option key={m.id} value={m.id}>{m.character} · {m.title || '未命名记忆'}</option>)}
    {value && !memories.some((m) => m.id === value) && <option value={value}>{value}（记忆不存在）</option>}
  </select>
}
