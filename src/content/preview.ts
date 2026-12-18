import { workshop } from '../instance/settings'
import { parsePack } from './validation'
import { draftSlot, readDraft } from './draftDb'

/** 播放器只读预览入口。禁止隐式迁移其他项目、切换来源或写入恢复区。 */
export const projectKey = workshop.project
export async function readPreview(legacy = false) {
  if (!legacy) {
    const saved = await readDraft(draftSlot(projectKey))
    if (saved) return saved.raw === null ? null : parsePack(saved.raw)
  }
  return readLegacyPreview()
}
export function readLegacyPreview() {
  const raw = localStorage.getItem(projectKey)
  return raw === null ? null : parsePack(raw)
}
