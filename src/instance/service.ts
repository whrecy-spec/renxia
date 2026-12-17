import { cloudbase, type CloudProvider } from '../platform/cloud'
import { isOffline } from '../app/routes'
import { target, load, reason } from 'virtual:configured-sync'

// 不从 URL、作品 JSON、浏览器历史或其他实例自动选取服务。
const insecure = typeof location !== 'undefined' && location.protocol !== 'https:' &&
  !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
export const provider: CloudProvider | null = !isOffline && !insecure && target && load
  ? cloudbase(target, load) : null
export const cloudNote = isOffline ? '离线单文件未连接云端。'
  : !target ? reason : insecure ? '云端登录仅支持 HTTPS 或本机开发网址。'
    : '这是此站点部署者配置的云端书案。只在你信任的站点登录，登录后将核对本机与云端的稿件。'
