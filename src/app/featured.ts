import type { ContentPack } from '../core/types'

/**
 * 手工发布开关。未来仅在取得授权后导入审阅过的玩家版数据。
 * 不扫描目录、猜测路径、读取本机稿件或把浏览器数据放在首页。
 */
export interface Featured {
  title: string
  description: string
  pack: ContentPack
}
export const featured: Featured | null = null
