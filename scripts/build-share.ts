import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { parsePack } from '../src/content/validation'
import { standaloneHtml, fileStem } from '../src/content/portable'
import { makeBundle } from './bundles.mjs'

const args = process.argv.slice(2)
const inputs = args.filter(v => !v.startsWith('-'))
if (inputs.length !== 1 || args.some(v => v.startsWith('-') && v !== '--no-audio')) {
  console.error('用法：npm run share:build -- <作品.json> [--no-audio]')
  process.exit(1)
}
const pack = parsePack(await readFile(resolve(inputs[0]), 'utf8'))
const bundle = await makeBundle('src/player/portable/standalone.tsx')
const html = standaloneHtml(pack, bundle, !args.includes('--no-audio'))
const dir = resolve('dist-share')
await mkdir(dir, { recursive: true })
const stem = fileStem(pack.title)
for (let n = 1; ; n++) {
  const path = join(dir, stem + (n > 1 ? '-' + n : '') + '.html')
  try {
    await writeFile(path, html, { flag: 'wx' })
    console.log('已生成单文件玩家版：' + path)
    break
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
}
