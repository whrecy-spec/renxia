import type { ContentPack } from '../core/types'

/** 只提供可编辑的属性定义，不生成角色、章节、事件、作品素材或剧情。 */
export function emptyPack(id: string): ContentPack {
  return {
    schemaVersion: 1, packId: id, title: '未命名作品', startAge: 16, maxAge: 80,
    attrs: [
      { id: 'genggu', name: '根骨', min: 0, max: 100, init: 30 },
      { id: 'neigong', name: '内功', min: 0, max: 100, init: 10 },
      { id: 'wugong', name: '武功', min: 0, max: 100, init: 10 },
    ],
    events: [], endings: [],
  }
}
