import type { ContentPack } from '../core/types'

export interface SyncDocument {
  revision: number
  pack: ContentPack | null
  updatedAt: string | null
  deviceName: string
}
export interface SyncSession { token: string; deviceId: string; serviceId: string; name: string; mode?: 'cloud'; ownerUid?: string }
export interface SyncCheckpoint { session: SyncSession; base: SyncDocument | null }
export interface SyncInfo { serviceId: string; computer: string; localAdmin: boolean; urls: string[] }
export interface Pairing { code: string; expiresAt: string; links: { url: string; qr: string }[] }
export interface SyncBackup { id: string; title: string; savedAt: string; reason: string; revision: number }
export const samePack = (a: ContentPack | null, b: ContentPack | null) => JSON.stringify(a) === JSON.stringify(b)
