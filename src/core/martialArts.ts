import type { ContentPack } from './types'

export function martialArtName(pack: ContentPack | undefined, id: string): string {
  return pack?.martialArts?.find((art) => art.id === id)?.name.trim() || id
}
