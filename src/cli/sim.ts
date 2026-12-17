import { template } from '../instance/template'
import { readFileSync } from 'node:fs'
import { parsePack } from '../content/validation'
import { simulateLife, lint, lintSummary } from '../core'

const args = process.argv.slice(2)
const valueOf = (name: string): string | undefined => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const path = args[0] && !args[0].startsWith('-') ? args[0] : undefined
if (!path && !template) {
  console.error('用法：npm run sim -- <作品.json> [--seed 17] [--batch 100]')
  process.exit(1)
}
const pack = path ? parsePack(readFileSync(path, 'utf8')) : template!.pack
const batch = Number(valueOf('--batch') ?? 0)
if (!pack.events.some(e => e.enabled !== false) || !Number.isInteger(batch) || batch < 0 || batch > 100000) {
  throw new Error('需要有事件的作品；批量局数应为 0–100000 的整数。')
}

if (batch > 0) {
  // ---------- 批量统计：平衡性/覆盖率 ----------
  const ends: Record<string, number> = Object.create(null)
  const fired: Record<string, number> = Object.create(null)
  let ageSum = 0
  const attrSums: Record<string, number> = Object.create(null)
  for (let seed = 1; seed <= batch; seed++) {
    const r = simulateLife(pack, seed)
    ends[r.endingTitle] = (ends[r.endingTitle] ?? 0) + 1
    ageSum += r.age
    for (const id of r.firedEvents) fired[id] = (fired[id] ?? 0) + 1
    for (const a of pack.attrs) attrSums[a.id] = (attrSums[a.id] ?? 0) + (r.state.attrs[a.id] ?? 0)
  }
  console.log(`\n=== 跑了 ${batch} 局人生 ===`)
  console.log(`平均寿命：${(ageSum / batch).toFixed(1)} 岁`)
  console.log('\n结局分布：')
  for (const [title, count] of Object.entries(ends).sort((a, b) => b[1] - a[1])) {
    const pct = ((count / batch) * 100).toFixed(1)
    console.log(`  ${title.padEnd(8, '　')} ${String(count).padStart(5)} 局  ${pct}%`)
  }
  console.log('\n事件覆盖率：')
  const allEvents = pack.events
  const never = allEvents.filter((e) => !fired[e.id])
  for (const e of allEvents) {
    const pct = (((fired[e.id] ?? 0) / batch) * 100).toFixed(1)
    console.log(`  ${pct.padStart(6)}%  ${e.title}  (${e.id})`)
  }
  if (never.length > 0) console.log(`\n从未触发的事件：${never.map((e) => e.title).join('、')}`)
  console.log('\n属性均值：')
  for (const a of pack.attrs) console.log(`  ${a.name.padEnd(4, '　')} ${(attrSums[a.id] / batch).toFixed(1)}`)
  const issues = lint(pack)
  const sum = lintSummary(issues)
  console.log(`\n质检：${sum.error} error / ${sum.warn} warn / ${sum.info} info`)
  for (const i of issues) console.log(`  [${i.level}] ${i.message}`)
} else {
  // 用批量模式的同一条模拟路径，链式无选项事件也能完整结算。
  const seed = Number(valueOf('--seed') ?? 1)
  if (!Number.isSafeInteger(seed)) throw new Error('seed 必须是整数。')
  const result = simulateLife(pack, seed)
  console.log(pack.title + ' · seed ' + seed)
  let shownAge: number | undefined
  for (const entry of result.state.log) {
    if (shownAge !== entry.age) {
      shownAge = entry.age
      console.log('\n—— ' + entry.age + ' 岁 ——')
    }
    console.log('【' + entry.eventTitle + '】' + entry.text)
    if (entry.choiceText) console.log('  > ' + entry.choiceText)
    if (entry.changes.length) {
      console.log('    ' + entry.changes.map(c => c.name + (c.delta > 0 ? '+' : '') + c.delta).join('  '))
    }
    for (const note of entry.logs ?? []) console.log('    ' + note)
  }
  if (result.state.endingId === undefined) {
    console.error('达到模拟步数上限，请检查剧情回环和年龄设置。')
    process.exitCode = 1
  } else {
    console.log('\n结局：' + result.endingTitle + '（' + result.age + ' 岁）')
    console.log(result.endingText)
  }
  for (const a of pack.attrs) if (!a.hidden) console.log('  ' + a.name + ': ' + result.state.attrs[a.id])
  console.log('触发事件：' + result.firedEvents.length + '/' + pack.events.length)
  const sum = lintSummary(lint(pack))
  console.log('质检：' + sum.error + ' 错误 / ' + sum.warn + ' 警告')
}
