import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const sdkRoot = '.self-host/node_modules/@cloudbase/js-sdk'
const version = '3.11.1'
// 自建同步是可选构建，安装到独立依赖目录；不向默认 lock 或离线包添加 SDK。
export const packages = {
  '@cloudbase/js-sdk': version,
  '@cloudbase/adapter-interface': '0.7.2',
  '@cloudbase/adapter-wx_mp': '1.4.1',
  '@cloudbase/wx-cloud-client-sdk': '1.8.11',
  '@mattiasbuelens/web-streams-adapter': '0.1.0',
  'bson': '6.10.4', 'jwt-decode': '3.1.2', 'lodash': '4.18.1',
  'regenerator-runtime': '0.14.1', 'text-encoding-shim': '1.0.5',
  'web-streams-polyfill': '4.5.1', 'core-js-pure': '3.51.0',
}
export function allowedCloudModule(normalized) {
  if (!normalized.includes('/.self-host/node_modules/')) return false
  const after = normalized.split('/node_modules/').at(-1)
  return Object.keys(packages).some(name => after.startsWith(name + '/'))
}
function notices() {
  const parts = []
  for (const [name, expected] of Object.entries(packages)) {
    const dir = '.self-host/node_modules/' + name + '/'
    const meta = JSON.parse(readFileSync(ordinary(dir + 'package.json', 262144), 'utf8'))
    if (meta.name !== name || meta.version !== expected || !['MIT', 'Apache-2.0'].includes(meta.license)) throw new Error()
    const path = ['@mattiasbuelens/web-streams-adapter', 'bson'].includes(name) ? 'LICENSE.md' : 'LICENSE'
    parts.push([name, expected, meta.license].join(' '), readFileSync(ordinary(dir + path, 262144), 'utf8'))
  }
  parts.push(readFileSync(ordinary(sdkRoot + '/dist/index.esm.js.LICENSE.txt', 524288), 'utf8'))
  return parts.join('\n\n')
}
const id = 'virtual:configured-sync'
const missing = '未配置云端。作品保存在本机，仍可通过局域网同步。'
const invalid = '同步配置无效，云端已关闭。请核对 sync.local.json 后重新构建。'

// 只接受可公开的环境 ID 和地域。拒绝地址、可执行代码及任何其他字段。
export function parseTarget(text) {
  if (typeof text !== 'string' || text.length > 1024) return null
  try {
    const t = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (!t || typeof t !== 'object' || Array.isArray(t) ||
        Object.keys(t).sort().join(',') !== 'enabled,envId,provider,region' || t.enabled !== true ||
        t.provider !== 'cloudbase' || typeof t.envId !== 'string' ||
        !/^[a-z][a-z0-9]{0,31}-[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/.test(t.envId) ||
        !['ap-shanghai', 'ap-guangzhou', 'ap-beijing'].includes(t.region)) return null
    return { envId: t.envId, region: t.region }
  } catch { return null }
}
function ordinary(name, max) {
  const path = resolve(root, name)
  const info = lstatSync(path)
  if (!info.isFile() || info.nlink !== 1 || info.size > max || realpathSync(path) !== path) throw new Error('invalid file')
  return path
}
function settings(offline) {
  if (offline) return { reason: '离线文件未启用云端。' }
  let target
  try {
    target = parseTarget(readFileSync(ordinary('sync.local.json', 1024), 'utf8'))
  } catch (error) {
    return { reason: error.code === 'ENOENT' ? missing : invalid }
  }
  if (!target) return { reason: invalid }
  try {
    const info = JSON.parse(readFileSync(ordinary(sdkRoot + '/package.json', 65536), 'utf8'))
    if (info.name !== '@cloudbase/js-sdk' || info.version !== version || info.license !== 'Apache-2.0') throw new Error()
    const sdk = ordinary(sdkRoot + '/dist/index.esm.js', 4000000)
    const license = notices()
    if (!license.includes('Apache License')) throw new Error()
    return { target, sdk, license, reason: '' }
  } catch { return { reason: '未安装匹配的可选云端 SDK，云端已关闭。请参阅自建同步说明。' } }
}

export function selfHost(offline = false) {
  const { target, sdk, license, reason } = settings(offline)
  const virtual = '\0' + id
  return {
    name: 'shanhai-optional-sync',
    resolveId(name) {
      if (name === id) return virtual
      if (sdk && name === 'virtual:configured-sdk') return sdk.replaceAll('\\', '/')
    },
    load(name) {
      if (name === virtual) return [
        'export const target = ' + JSON.stringify(target ?? null),
        'export const reason = ' + JSON.stringify(reason),
        'export const load = ' + (target ? "() => import('virtual:configured-sdk')" : 'null'),
      ].join(';\n')
    },
    generateBundle() {
      if (license) this.emitFile({ type: 'asset', fileName: 'CloudBase-SDK-LICENSE.txt', source: license })
    },
  }
}
