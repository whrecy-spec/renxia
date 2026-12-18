import type { ContentPack, EditorCanvasLayout } from '../../core/types'
import { workshop } from '../../instance/settings'

/** Layouts belong to the author backup, not runtime exports or cloud synchronization. */
export const canvasLineKey = (lineId?: string) => JSON.stringify(lineId ?? null)
export const withoutCanvas = (pack: ContentPack): ContentPack => {
  if (!Object.hasOwn(pack, 'editorCanvasV1')) return pack
  const { editorCanvasV1: _layout, ...story } = pack
  return story
}

function points(input: unknown): EditorCanvasLayout[string] | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const entries = Object.entries(input)
  // Accept finite, renderable coordinates only, without inheriting arbitrary keys.
  return Object.fromEntries(entries.filter(([, p]) => p && typeof p === 'object' &&
    typeof p.x === 'number' && typeof p.y === 'number' && Math.abs(p.x) <= 1e7 && Math.abs(p.y) <= 1e7)
    .map(([k,p]) => [k,{x:p.x,y:p.y}]))
}

export function validCanvas(pack: ContentPack, data: unknown): EditorCanvasLayout {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const known = new Set([canvasLineKey(), ...(pack.storylines ?? []).map(line => canvasLineKey(line.id))])
  return Object.fromEntries(Object.entries(data).flatMap(([key, value]) => {
    const coords = known.has(key) ? points(value) : null
    return coords && Object.keys(coords).length ? [[key,coords]] : []
  }))
}

export function loadLegacyCanvas(pack: ContentPack): EditorCanvasLayout {
  const ids = [undefined, ...(pack.storylines ?? []).map(line => line.id)]
  return Object.fromEntries(ids.flatMap(id => {
    try {
      const raw = localStorage.getItem(workshop.mapPrefix + JSON.stringify([pack.packId, id]))
      const coords = raw && points(JSON.parse(raw))
      return coords && Object.keys(coords).length ? [[canvasLineKey(id), coords]] : []
    } catch { return [] }
  }))
}

export function checkedAuthorPack(pack: ContentPack, legacy = false): ContentPack {
  if (Object.hasOwn(pack, 'editorCanvasV1')) return { ...pack, editorCanvasV1: validCanvas(pack, pack.editorCanvasV1) }
  return legacy ? { ...pack, editorCanvasV1: loadLegacyCanvas(pack) } : pack
}
