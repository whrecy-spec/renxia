import type { ContentPack } from '../core/types'
import { playerPack } from './playerPack'
export { playerPack }

export type PlayerBundle = { js: string; css: string }

/** 作品字符串永远作为 JSON 数据解析，不作为可执行脚本模板。 */
export function standaloneHtml(pack: ContentPack, bundle: PlayerBundle, withAudio = true) {
  const safeTitle = pack.title.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
  const data = JSON.stringify(playerPack(pack, withAudio)).replace(/</g, '\\u003c')
  return '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; media-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
    '<title>' + safeTitle + '</title><style>' + bundle.css.replace(/<\/style/gi, '<\\/style') + '</style></head>' +
    '<body><div id="root"></div><script type="application/json" id="story-data">' + data +
    '</script><script>' + bundle.js.replace(/<\/script/gi, '<\\/script') + '</script></body></html>'
}

export function fileStem(title: string) {
  const value = title.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80).replace(/[. ]+$/, '')
  return !value || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(value) ? '作品' : value
}
