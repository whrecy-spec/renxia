import { existsSync, readFileSync } from 'node:fs'
import { allowedCloudModule } from './self-host.mjs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n').trim()
const lock = JSON.parse(read('package-lock.json')).packages
const runtime = ['react', 'react-dom', 'scheduler']

function installed(name) {
  const dir = 'node_modules/' + name
  const info = JSON.parse(read(dir + '/package.json'))
  if (info.name !== name || info.version !== lock[dir]?.version || info.license !== 'MIT' || lock[dir].license !== 'MIT')
    throw Error('请按锁文件安装依赖并复核许可：' + name)
  return name + '@' + info.version
}

export function notices() {
  const mit = read('node_modules/react/LICENSE')
  for (const name of runtime)
    if (read('node_modules/' + name + '/LICENSE') !== mit) throw Error('第三方许可已变动：' + name)
  const vite = read('node_modules/vite/LICENSE.md').split('\n# Licenses of bundled dependencies')[0].trim()
  const browser = [
    '任侠 | Browser runtime',
    runtime.map(installed).join(', '), mit,
    'Web build helpers | ' + installed('vite'), vite,
  ].join('\n\n')
  const server = ['Optional LAN service (not inside the offline HTML) | ' + installed('qrcode'),
    read('node_modules/qrcode/license')].join('\n\n')
  return { browser, all: browser + '\n\n' + server + '\n' }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const licenses = Object.entries(lock).filter(([name]) => name)
  const missing = licenses.filter(([, entry]) => !entry.license)
  if (missing.length) throw Error('依赖缺少许可标记：' + missing.map(([key]) => key).join(', '))
  console.log('锁定条目：' + licenses.length + '，未标注许可：0。')
  if (read('THIRD_PARTY_NOTICES.txt') !== notices().all.trim())
    throw Error('请复核依赖与 THIRD_PARTY_NOTICES.txt 的变化。')
  console.log('第三方声明与当前依赖一致。')
}

// 只检查构建真正携带的模块；若依赖集合发生变化，停下构建供维护者复核。
export function noticePlugin(standalone = false) {
  return {
    name: 'shanhai-licenses',
    apply: 'build',
    generateBundle(_, files) {
      const { browser, all } = notices()
      if (read('THIRD_PARTY_NOTICES.txt') !== all.trim()) this.error('请核对 THIRD_PARTY_NOTICES.txt')
      const firstParty = existsSync(resolve(root, 'LICENSE')) ? read('LICENSE') : ''
      for (const chunk of Object.values(files)) {
        if (chunk.type !== 'chunk') continue
        for (const id of chunk.moduleIds) {
          const normalized = id.replaceAll('\\', '/')
          if (!normalized.includes('/node_modules/')) continue
          const key = normalized.split('/node_modules/').at(-1).split('/')[0]
          if (!standalone && allowedCloudModule(normalized)) continue
          if (!runtime.includes(key)) this.error('新增浏览器依赖需复核许可：' + key)
        }
        if (standalone) {
          const header = [firstParty, browser].filter(Boolean).join('\n\n')
          if (header.includes('*/') || /<\/script/i.test(header)) this.error('许可文本无法内嵌')
          chunk.code = '/*!\n' + header + '\n*/\n' + chunk.code
        }
      }
      if (!standalone) {
        this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.txt', source: all })
        if (firstParty) this.emitFile({ type: 'asset', fileName: 'LICENSE', source: firstParty + '\n' })
      }
    },
  }
}
