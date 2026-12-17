// 仅在使用者明确运行 npm run sync:sdk 时安装。构建过程绝不自动装包。
import { spawnSync } from 'node:child_process'
import { packages } from './self-host.mjs'
import { existsSync, lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../', import.meta.url))
const prefix = resolve(dir, '.self-host')
if (!process.env.npm_execpath || (existsSync(prefix) && (!lstatSync(prefix).isDirectory() || lstatSync(prefix).isSymbolicLink()))) {
  throw Error('请在源码根目录运行 npm run sync:sdk，并确认 .self-host 是普通目录。')
}
const args = ['install', '--prefix', prefix, '--ignore-scripts', '--no-save', '--package-lock=false',
  '--no-audit', '--no-fund', ...Object.entries(packages).map(([name, v]) => name + '@' + v)]
const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit', cwd: dir })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
