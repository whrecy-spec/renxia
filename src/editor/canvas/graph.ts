import type { ContentPack, Effect, EventDef } from '../../core'
import { eventRoutes, randomEntry, type StoryRoute } from '../../core/eventRoutes'

/** 只复用引擎从当前事件推导出的路径，绝不根据导入 JSON 中的字段路径写入。 */
export function editRoute(event: EventDef, selected: StoryRoute, target: string | null): EventDef {
  const route = eventRoutes(event).find(r => r.ending === selected.ending && r.target === selected.target
    && r.label === selected.label && JSON.stringify(r.path) === JSON.stringify(selected.path))
  const path = route?.path
  if (!route || !path?.length || target === route.target) return event
  if (target !== null && (!target || (!route.ending && (target === event.id ||
    (event.children ?? []).includes(target) || (route.shared && eventRoutes(event).some(r => !r.ending && r.target === target)))))) return event
  const copy = structuredClone(event)
  if (path[0] === 'ending') {
    if (target === null) delete copy.ending
    else copy.ending!.endingId = target
  } else if (path[0] === 'children') {
    const index = Number(path[1])
    if (target === null) copy.children!.splice(index, 1)
    else copy.children![index] = target
  } else {
    let parent: unknown = copy
    for (const key of path.slice(0, -1)) parent = (parent as Record<string,unknown>)[key]
    if (!Array.isArray(parent)) return event
    const index = Number(path.at(-1))
    if (target === null) parent.splice(index, 1)
    else if (route.ending) parent[index].endingId = target
    else parent[index].eventId = target
  }
  return copy
}

type Index = Map<string, Set<string>>
export type Finding = '去向缺失' | '目标停用' | '无入口' | '回环'
function walk(seeds: Iterable<string>, links: Index) {
  const seen = new Set(seeds)
  for (const id of seen) for (const next of links.get(id) ?? []) seen.add(next)
  return seen
}

/** 迭代版强连通分量。避免长线递归溢出，也不把环之后的普通尾部误标为环。 */
function inCycles(outgoing: Index, incoming: Index) {
  const order: string[] = [], visited = new Set<string>(), marked = new Set<string>()
  for (const id of outgoing.keys()) {
    if (visited.has(id)) continue
    const stack: [string, boolean][] = [[id, false]]
    while (stack.length) {
      const [node, finish] = stack.pop()!
      if (finish) { order.push(node); continue }
      if (visited.has(node)) continue
      visited.add(node); stack.push([node, true])
      for (const child of outgoing.get(node) ?? []) if (!visited.has(child)) stack.push([child, false])
    }
  }
  visited.clear()
  for (const id of order.reverse()) {
    if (visited.has(id)) continue
    const component = new Set([id])
    for (const n of component) {
      visited.add(n)
      for (const prev of incoming.get(n) ?? []) if (!visited.has(prev)) component.add(prev)
    }
    if (component.size > 1 || outgoing.get(id)?.has(id)) for (const n of component) marked.add(n)
  }
  return marked
}

/** 忽略条件概率，分析整个作品而非当前画布；提示潜在回环，不宣称必然死循环。 */
export function inspectGraph(pack: ContentPack) {
  const events = new Map(pack.events.map(e => [e.id, e]))
  const endings = new Set(pack.endings.map(e => e.id))
  const outgoing: Index = new Map(), incoming: Index = new Map()
  const findings = new Map<string, Set<Finding>>()
  function report(id: string, value: Finding) {
    if (!findings.has(id)) findings.set(id, new Set())
    findings.get(id)!.add(value)
  }
  const roots = new Set<string>()
  for (const e of pack.events) {
    if (e.enabled === false) continue
    outgoing.set(e.id, new Set()); incoming.set(e.id, new Set())
    if (e.kind !== 'chain' && (randomEntry(e) || (e.priority ?? 0) >= 100)) roots.add(e.id)
  }
  function opening(list: Effect[]) {
    for (const e of list) {
      if (e.op === 'triggerEvent' && outgoing.has(e.eventId)) roots.add(e.eventId)
      if (e.op === 'branch') { opening(e.then); opening(e.else ?? []) }
    }
  }
  for (const start of [...(pack.origins ?? []), ...(pack.talents ?? [])]) opening(start.effects)
  for (const e of pack.events) {
    if (e.enabled === false) continue
    for (const r of eventRoutes(e)) {
      if (r.ending) {
        if (!endings.has(r.target)) report(e.id, '去向缺失')
      } else if (!events.has(r.target)) report(e.id, '去向缺失')
      else if (!outgoing.has(r.target)) report(e.id, '目标停用')
      else {
        outgoing.get(e.id)!.add(r.target)
        incoming.get(r.target)!.add(e.id)
      }
    }
  }
  const reachable = walk(roots, outgoing)
  for (const id of outgoing.keys()) if (!reachable.has(id)) report(id, '无入口')
  for (const id of inCycles(outgoing, incoming)) report(id, '回环')
  return {
    findings, incoming, outgoing,
    trace(id: string) {
      const before = walk([id], incoming), after = walk([id], outgoing)
      before.delete(id); after.delete(id)
      return { before, after }
    },
  }
}
