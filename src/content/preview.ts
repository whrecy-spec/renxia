import { workshop } from '../instance/settings'
import { parsePack } from './validation'

/** 播放器只读预览入口。禁止隐式迁移其他项目、切换来源或写入恢复区。 */
export const projectKey = workshop.project
export function readPreview() {
  const raw = localStorage.getItem(projectKey)
  return raw === null ? null : parsePack(raw)
}
