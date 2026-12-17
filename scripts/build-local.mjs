import { mkdir, writeFile } from 'node:fs/promises'
import { makeBundle } from './bundles.mjs'

const dir = new URL('../dist-local/', import.meta.url)
const bundle = await makeBundle('src/app/offline.tsx', true)
const html = '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>任侠 · 离线工作台</title><style>' + bundle.css.replace(/<\/style/gi, '<\\/style') +
  '</style><body><div id="root"></div><script>' + bundle.js.replace(/<\/script/gi, '<\\/script') + '</script></body></html>'
await mkdir(dir, { recursive: true })
await writeFile(new URL('index.html', dir), html)
console.log('离线工作台：dist-local/index.html，双击即可使用。')
