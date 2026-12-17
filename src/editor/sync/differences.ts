import type { ContentPack } from '../../core/types'
export interface DraftDifference { label: string; local: string; remote: string }
const concise = (value: unknown) => {
  if (value === undefined) return '（不存在）'
  if (typeof value === 'string') return value || '（空白）'
  return JSON.stringify(value, null, 2)
}
/** 按实体编号和字段比较，能看清改了哪篇正文、哪个选项或人物档案。 */
export function draftDifferences(local: ContentPack, remote: ContentPack): DraftDifference[] {
  const differences: DraftDifference[] = []
  const add = (label: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) differences.push({ label, local: concise(a), remote: concise(b) }) }
  for (const field of ['title', 'packId', 'startAge', 'maxAge', 'startConfig'] as const) add(({ title: '作品名称', packId: '作品编号', startAge: '开始年龄', maxAge: '最大年龄', startConfig: '开局参数' })[field], local[field], remote[field])
  const collections = { events: '事件', characters: '人物', storylines: '剧情线', endings: '结局', achievements: '成就', attrs: '属性', tags: '标签', martialArts: '武学', origins: '出身', talents: '天赋' } as const
  const fields: Record<string, string> = { text: '正文', title: '标题', choices: '选项', effects: '效果', requires: '条件', note: '作者备注', memories: '记忆', bio: '简介', portrait: '人物立绘', entrance: '初识动效', story: '编排', chapters: '章节', name: '姓名 / 名称', desc: '描述' }
  for (const [key, label] of Object.entries(collections)) {
    const a = (local as any)[key] as Record<string, any>[] ?? [], b = (remote as any)[key] as Record<string, any>[] ?? []
    const left = new Map(a.map((item) => [item.id, item])), right = new Map(b.map((item) => [item.id, item]))
    for (const id of new Set([...left.keys(), ...right.keys()])) {
      const mine = left.get(id), other = right.get(id), name = mine?.title || mine?.name || other?.title || other?.name || id
      if (!mine || !other) { add(`${label}「${name}」`, mine, other); continue }
      for (const field of new Set([...Object.keys(mine), ...Object.keys(other)])) add(`${label}「${name}」· ${fields[field] ?? field}`, mine[field], other[field])
    }
    if (a.length === b.length && a.every((item) => right.has(item.id))) add(`${label}排列顺序`, a.map((item) => item.id), b.map((item) => item.id))
  }
  return differences
}
