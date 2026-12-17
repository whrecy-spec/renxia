/**
 * 同步使用的最小浏览器 SDK 接口。账号授权和续期始终由 SDK 处理。
 * 同一份编辑器既可不装 SDK，也可接入部署者指定的 CloudBase 环境。
 */
interface User { id: string; user_metadata?: { name?: string; username?: string } }
interface Result { error?: { code?: string } | null }
export interface CloudClient {
  auth(): {
    getSession(): Promise<Result & { data?: { user?: User; session?: { user?: User } } }>
    signInWithPassword(input: { username: string; password: string }): Promise<Result>
    signOut(): Promise<Result | void>
  }
  rdb(): {
    rpc(name: string, args: Record<string, unknown>): Promise<Result & { data: unknown }>
  }
}
export interface CloudTarget { envId: string; region: string }
export interface CloudProvider {
  serviceId(uid: string): string
  open(): Promise<CloudClient>
}
type Loader = () => Promise<{ default: { init(settings: CloudTargetInit): CloudClient } }>
type CloudTargetInit = { env: string; region: string; endPointMode: 'GATEWAY'; timeout: number }

export function cloudbase(
  target: CloudTarget,
  load: () => Promise<unknown>,
  identity: (uid: string) => string = uid => ['cloudbase', target.region, target.envId, uid].join(':'),
): CloudProvider {
  let opening: Promise<CloudClient> | undefined
  return {
    serviceId: identity,
    open() {
      // 仅在用户选择登录或继续有效同步时加载。首次加载失败时允许重试。
      return opening ??= (load as Loader)()
        .then(({ default: sdk }) => sdk.init({ env: target.envId, region: target.region, endPointMode: 'GATEWAY', timeout: 12000 }))
        .catch(error => { opening = undefined; throw error })
    },
  }
}
