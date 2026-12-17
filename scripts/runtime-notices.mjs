import { noticePlugin } from './notices.mjs'
import { selfHost } from './self-host.mjs'

// 离线工作台与单文件播放器绝不读取站点的自建服务配置。
export const offlinePlugins = () => [noticePlugin(true), selfHost(true)]
export const finishScript = code => code
