import type { AudioTrack } from '../../core/types'

export type BgmTrack = AudioTrack
export type BgmCollection = string
export interface BgmSettings {
  enabled: boolean
  volume: number
  trackIndex: number
  collection: string
  autoNext: boolean
}

export const defaults: BgmSettings = { enabled: true, volume: 40, trackIndex: 0, collection: '', autoNext: true }
export const musicKey = (id: string) => 'shanhai-player-bgm-v1:' + id

export function getBgmPlaylist(tracks: AudioTrack[], group: string): number[] {
  return tracks.flatMap((t, i) => !group || t.group?.trim() === group ? [i] : [])
}

export function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : defaults.volume
}

function normalize(tracks: AudioTrack[], input?: Partial<BgmSettings> | null): BgmSettings {
  const group = typeof input?.collection === 'string' ? input.collection : ''
  const collection = getBgmPlaylist(tracks, group).length ? group : ''
  const playlist = getBgmPlaylist(tracks, collection)
  return {
    enabled: typeof input?.enabled === 'boolean' ? input.enabled : defaults.enabled,
    autoNext: typeof input?.autoNext === 'boolean' ? input.autoNext : defaults.autoNext,
    volume: clampVolume(input?.volume ?? defaults.volume),
    trackIndex: playlist.includes(input?.trackIndex ?? -1) ? input!.trackIndex! : playlist[0] ?? 0,
    collection,
  }
}

export function loadBgmSettings(id: string, tracks: AudioTrack[]): BgmSettings {
  try { return normalize(tracks, JSON.parse(localStorage.getItem(musicKey(id)) ?? 'null')) }
  catch { return { ...defaults } }
}

export function saveBgmSettings(id: string, tracks: AudioTrack[], settings: BgmSettings) {
  try { localStorage.setItem(musicKey(id), JSON.stringify(normalize(tracks, settings))) }
  catch { /* 禁止存储不阻断播放 */ }
}
