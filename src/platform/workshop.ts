import type { ContentPack } from '../core/types'

/** 编辑器、播放器预览、恢复区、画布、同步检查点应使用同一套约定。 */
export interface Workshop {
  project: string
  recovery: string
  mapPrefix: string
  sync: string
  device: string
  filePrefix: string
  editorPort: number
  syncPort: number
  syncPortEnv: string
  landing: '/index.html' | '/editor.html'
  startSync: string
}
export interface ProjectBrand {
  title: string
  mark: string
  sealTail?: string
  wordmark: string
}
export interface ProjectTemplate {
  label: string
  pack: ContentPack
  upgrade?: (pack: ContentPack) => ContentPack
}

/** 公开分发默认值；第三方部署不需要改引擎，也不自动查找其他来源。 */
export const defaults: Workshop = {
  project: 'shanhai-editor-project-v1', recovery: 'shanhai-editor-recovery-v1',
  mapPrefix: 'shanhai-map-v1:', sync: 'shanhai-editor-sync-v1',
  device: 'shanhai-cloud-device-v1', filePrefix: 'shanhai',
  editorPort: 5273, syncPort: 5280, syncPortEnv: 'SHANHAI_SYNC_PORT',
  landing: '/index.html', startSync: 'npm run sync',
}
