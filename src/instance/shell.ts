import { routes, isOffline } from '../app/routes'
import type { LoadResult } from '../editor/store'
import { provider } from './service'

// 离线单文件永不联网。站点只有在管理员已配置服务后才首选云端入口。
export const shell = {
  fileMode: false, hosted: false, offline: isOffline, preferCloud: !!provider,
  home: routes.home, preview: routes.preview, desktop: '',
  prepare: undefined as ((draft: LoadResult) => LoadResult) | undefined,
}
export const registerPwa = () => {}
export const AppUpdate = (_props: { beforeReload: () => boolean | Promise<boolean> }) => null
export const InstallApp = () => null
