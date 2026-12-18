import type { ContentPack, Effect, EventDef } from '../../core'
import { eventRoutes, type BranchSlot } from '../../core/eventRoutes'

export const cardWidth = 196
export const cardHeight = 124
const padding = 26
const column = cardWidth + 54
const row = cardHeight + 22

type Route = ReturnType<typeof eventRoutes>[number]
export interface MapNode {
  kind: 'line' | 'event' | 'ending' | 'external' | 'missing' | 'return' | 'join' | 'empty'
  title: string
  id: string
  route?: Route
  parent?: MapNode
  children: MapNode[]
  x: number
  y: number
  count: number
  key: string
}

export function membersOf(pack: ContentPack, lineId?: string) {
  const lines = new Set(pack.storylines?.map(l => l.id))
  return pack.events.filter(e => lineId ? e.story?.lineId === lineId : !e.story || !lines.has(e.story.lineId))
    .sort((a, b) => (a.story?.order ?? 0) - (b.story?.order ?? 0))
}

// 每个事件仅展开一次。交汇和回环使用可定位的引用，避免复制整棵子树。
export function buildStoryMap(pack: ContentPack, lineId?: string) {
  const members = membersOf(pack, lineId)
  const events = new Map(pack.events.map(e => [e.id, e]))
  const endings = new Map(pack.endings.map(e => [e.id, e.title]))
  const edges = new Map(members.map(e => [e.id, eventRoutes(e, true)]))
  // 归属只决定起点与计数。跟随实际跳转跨线遍历，直到结局、缺失或已访问节点。
  const reachable = new Set(edges.keys())
  for (const id of reachable) {
    for (const r of edges.get(id)!) {
      const target = events.get(r.target)
      if (r.ending || r.slot || !target || reachable.has(target.id)) continue
      reachable.add(target.id)
      edges.set(target.id, eventRoutes(target, true))
    }
  }
  const incoming = new Set<string>()
  for (const routes of edges.values()) for (const r of routes)
    if (!r.ending && !r.slot) incoming.add(r.target)

  const root: MapNode = {
    kind: 'line', title: pack.storylines?.find(l => l.id === lineId)?.title || '待编排',
    id: '', key: 'root', children: [], x: padding, y: 0, count: 0,
  }
  const memberIds = new Set(members.map(e => e.id))
  const seen = new Set<string>()
  const path = new Set<string>()
  function append(parent: MapNode, id: string, route?: Route) {
    const event = events.get(id)
    const kind = route?.slot ? 'empty' : route?.ending ? (endings.has(id) ? 'ending' : 'missing')
      : !event ? 'missing' : path.has(id) ? 'return' : seen.has(id) ? 'join' : !memberIds.has(id) ? 'external' : 'event'
    const title = route?.ending ? endings.get(id) : event?.title
    const key = kind === 'event' || kind === 'external' ? 'event:' + id
      : JSON.stringify([parent.id, kind, id, route?.slot, parent.children.length])
    const node: MapNode = { key, kind, title: title || id || '未指定', id, route, parent, children: [], x: parent.x + column, y: 0, count: 0 }
    parent.children.push(node)
    return node
  }
  // 先找有自然起点的分支，余下的闭环从编排靠前的事件开始。
  for (const event of [...members.filter(e => !incoming.has(e.id)), ...members]) {
    if (seen.has(event.id)) continue
    const stack = [append(root, event.id)]
    while (stack.length) {
      const node = stack[stack.length - 1]
      seen.add(node.id)
      path.add(node.id)
      const next = edges.get(node.id)?.[node.children.length]
      if (next) {
        const child = append(node, next.target, next)
        if (child.kind === 'event' || child.kind === 'external') stack.push(child)
      } else {
        node.count = node.children.reduce((n, c) => n + 1 + c.count, 0)
        path.delete(node.id)
        stack.pop()
      }
    }
  }
  // 只改变画布展示次序，独立事件排在成串分支后面。
  root.children.sort((a, b) => Number(!a.count) - Number(!b.count))
  return { root, events, members, reachable }
}

export type Point = { x: number; y: number }
export type Places = Record<string, Point>

export function layoutStoryMap(root: MapNode, folded: Set<string>, places: Places = {}) {
  const nodes: MapNode[] = []
  const positions = new Map<string, MapNode>()
  const pending = [{ ...root }]
  // 每次布局只改副本，折叠不会影响先前的布局。
  let height = padding * 2
  let width = 0
  while (pending.length) {
    const node = pending.pop()!
    nodes.push(node)
    if (node.kind === 'event' || node.kind === 'external') positions.set(node.id, node)
    width = Math.max(width, node.x + cardWidth + padding)
    if (node.children.length && !folded.has(node.id)) {
      node.children = node.children.map(c => ({ ...c, parent: node }))
      for (let i = node.children.length - 1; i >= 0; i--) pending.push(node.children[i])
    } else height += row
  }
  let y = height - padding - row / 2
  for (let i = nodes.length - 1; i >= 0; --i) {
    const node = nodes[i]
    if (node.children.length && !folded.has(node.id))
      node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2
    else { node.y = y; y -= row }
  }
  nodes[0].y = Math.min(nodes[0].y, Math.max(195, nodes[0].children[0]?.y ?? 0))
  // 已摆放的节点保留绝对位置。新增分支尽量贴近上文并避开旧卡片。
  const placed = nodes.filter(n => places[n.key])
  if (placed.length) {
    const defaults = new Map(nodes.map(n => [n.key, { x: n.x, y: n.y }]))
    for (const n of placed) Object.assign(n, places[n.key])
    const columns = new Map<number, Point[]>()
    const index = (n: Point) => Math.floor(n.x / column)
    function add(n: Point) {
      const k = index(n)
      if (!columns.has(k)) columns.set(k, [])
      columns.get(k)!.push(n)
    }
    placed.forEach(add)
    for (const n of nodes) {
      if (places[n.key]) continue
      if (n.parent && n.route) {
        const old = defaults.get(n.parent.key)!
        n.x += n.parent.x - old.x
        n.y += n.parent.y - old.y
      }
      const k = index(n)
      const nearby = [k-1,k,k+1].flatMap(i => columns.get(i) ?? [])
        .filter(p => Math.abs(p.x - n.x) < cardWidth + 16).sort((a,b) => a.y-b.y)
      for (const p of nearby) if (Math.abs(p.y - n.y) < cardHeight + 12) n.y = p.y + row
      add(n)
    }
  }
  const left = Math.min(...nodes.map(n => n.x)) - padding
  const top = Math.min(...nodes.map(n => n.y)) - cardHeight / 2 - padding
  width = Math.max(...nodes.map(n => n.x)) + cardWidth + padding - left
  height = Math.max(...nodes.map(n => n.y)) + cardHeight / 2 + padding - top
  return { nodes, positions, width, height, left, top }
}

/** 续写时只改选中的分支，保留其他选项、奖励和章节。 */
export function connectBranch(source: EventDef, target: string, slot?: BranchSlot): EventDef {
  if (!slot) return { ...source, children: [...(source.children ?? []), target] }
  const effect: Effect = { op: 'triggerEvent', eventId: target }
  if (!slot.choiceId && slot.result && source.battle) return { ...source,
    battle: { ...source.battle, [slot.result]: [...source.battle[slot.result],effect] } }

  return { ...source, choices: source.choices?.map(c => {
    if (c.id !== slot.choiceId) return c
    if (!slot.result) return { ...c, effects: [...c.effects, effect] }
    const battle = c.battle!
    return { ...c, battle: { ...battle, [slot.result]: [...battle[slot.result], effect] } }
  }) }
}
