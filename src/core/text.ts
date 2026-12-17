import type { ContentPack, GameState } from './types'

/** 文本模板：{age} {attr:wugong} {attrName:wugong} {tag:xxx}；未知占位保持原样（linter 会提示） */
export function renderText(text: string, state: GameState, pack: ContentPack): string {
  return text.replace(/\{([^{}]+)\}/g, (raw, key: string) => {
    const k = key.trim()
    if (k === 'age') return String(state.age)
    if (k.startsWith('attr:')) {
      const id = k.slice(5)
      return String(state.attrs[id] ?? 0)
    }
    if (k.startsWith('attrName:')) {
      const id = k.slice(9)
      return pack.attrs.find((a) => a.id === id)?.name ?? id
    }
    if (k.startsWith('tag:')) {
      const id = k.slice(4)
      return pack.tags?.find((t) => t.id === id)?.name ?? id
    }
    if (k.startsWith('npc:')) return pack.characters?.find((c) => c.id === k.slice(4))?.name ?? k.slice(4)
    return raw
  })
}

/** 检查文本里引用的模板变量是否都存在（供 linter 用） */
export function findTemplateRefs(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/\{([^{}]+)\}/g)) out.push(m[1].trim())
  return out
}
