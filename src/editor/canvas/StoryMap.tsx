import { canvasLineKey } from './backup'
import type { Places } from './layout'
const noPositions: Places = {}
import { useEffect, type ReactNode, useMemo, useRef, useState, type PointerEvent } from 'react'
import { inspectGraph } from './graph'
import { EdgeDialog, MapInspector, type EdgeSelection } from './MapInspector'
import { MiniMap } from './MiniMap'
import type { ContentPack, EventDef } from '../../core'
import { type BranchSlot } from '../../core/eventRoutes'
import { newId } from '../store'
import { buildStoryMap, cardHeight, cardWidth, connectBranch, type MapNode } from './layout'
import { AddDialog, BranchDialog, type Branch } from './MapDialogs'
import { FinaleDialog, type FinaleSelection } from './FinaleDialog'
import { useStoryCanvas } from './useStoryCanvas'
import type { Point } from './layout'
import './story-map.css'
import './canvas-tools.css'

type Props = {
  pack: ContentPack
  lineId?: string
  activeId: string | null
  onLayout: (line: string, places: Places) => void
  onOpenEvent: (id: string) => void
  onTrial: (id: string) => void
  onChange: (patch: Partial<ContentPack>) => void
  onAdd: (story?: EventDef['story'], kind?: EventDef['kind']) => string
  manage: boolean
  onManage: (open: boolean) => void
  children: ReactNode
}

interface Connecting { source: string; pointer: number; start: Point; end: Point; target?: string }

const types = { chain: '链式', chapter: '主线', random: '随机', flavor: '氛围' }
const labels = { join: '汇合', return: '回环', ending: '结局', external: '线外事件', missing: '引用缺失' }
export function StoryMap({ pack, lineId, onOpenEvent, onTrial, onChange, activeId, onAdd, manage, onManage, onLayout, children }: Props) {
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState('')
  const [branch, setBranch] = useState<Branch | null>(null)
  const [expanded, setExpanded] = useState(false)
  const tree = useMemo(() => buildStoryMap(pack, lineId), [pack, lineId])
  const mapKey = canvasLineKey(lineId)
  const canvas = useStoryCanvas(tree.root, pack.editorCanvasV1?.[mapKey] ?? noPositions, next => onLayout(mapKey, next))
  const { viewport, layout, view, folded, setFolded, scale, fit, point } = canvas
  const { zoom } = view
  const [adding, setAdding] = useState<Point | null>(null)
  const [finale, setFinale] = useState<FinaleSelection | null>(null)
  const [edge, setEdge] = useState<EdgeSelection | null>(null)
  const [inspector, setInspector] = useState<string | null | false>(false)
  const [mini, setMini] = useState(true)
  const [connecting, setConnecting] = useState<Connecting | null>(null)
  const draggingPort = useRef(false)
  const graph = useMemo(() => inspectGraph(pack), [pack])
  const issues = [...graph.findings.keys()].filter(id => tree.reachable.has(id))
  const trace = useMemo(() => inspector ? graph.trace(inspector) : undefined, [inspector, graph])
  useEffect(() => {
    if (inspector && !tree.events.has(inspector)) setInspector(false)
  }, [inspector, tree])
  function traceNode(id: string) {
    onManage(false)
    setInspector(old => old === id ? false : id)
    setFocus(id)
  }
  function beginPort(e: PointerEvent<HTMLButtonElement>, source: string) {
    if (e.button !== 0) return
    e.stopPropagation()
    draggingPort.current = false
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const at = canvas.world({ x: e.clientX, y: e.clientY })
    const start = { x: at.x + cardWidth / 2, y: at.y }
    setConnecting({ source, pointer: e.pointerId, start, end: start })
  }
  function targetAt(e: PointerEvent<HTMLButtonElement>) {
    return document.elementFromPoint?.(e.clientX, e.clientY)?.closest<HTMLElement>('[data-map-event]')?.dataset.mapEvent
  }
  function movePort(e: PointerEvent<HTMLButtonElement>) {
    if (!connecting || connecting.pointer !== e.pointerId) return
    const at = canvas.world({ x:e.clientX, y:e.clientY })
    const end = { x: at.x + cardWidth / 2, y: at.y }
    if (Math.hypot(end.x-connecting.start.x, end.y-connecting.start.y) * zoom >= 4) draggingPort.current = true
    setConnecting({ ...connecting, end, target: targetAt(e) })
  }
  function releasePort(e: PointerEvent<HTMLButtonElement>) {
    if (!connecting || connecting.pointer !== e.pointerId) return
    const target = targetAt(e)
    if (target && target !== connecting.source && draggingPort.current) {
      setBranch({ source: connecting.source, label: '共同后续', target })
    }
    setConnecting(null)
  }
  const line = pack.storylines?.find(l => l.id === lineId)
  const matches = query.trim() ? pack.events.filter(e => tree.reachable.has(e.id) && [e.title, e.text, e.note, ...e.choices?.map(c => c.text) ?? []].join(' ').includes(query.trim())) : []
  const matched = new Set(matches.map(e => e.id))
  function locate(id: string) {
    setFocus(id)
    canvas.locate(id)
  }
  function add(kind: EventDef['kind'], chapter: string, existing?: EventDef) {
    if (!adding) return
    const story = line ? {lineId: line.id, chapterId: chapter || undefined,
      order: Math.max(0,...tree.members.map(e => e.story?.order ?? 0)) + 1} : undefined
    const id = existing?.id ?? onAdd(story,kind)
    if (existing && (existing.story?.lineId !== lineId || existing.story?.chapterId !== story?.chapterId)) {
      onChange({events: pack.events.map(e => e.id === id ? {...e,story} : e)})
    }
    if (!existing) setExpanded(false)
    const position = { ...adding }
    for (const n of [...layout.nodes].sort((a,b) => a.y-b.y)) {
      if (n.id !== id && Math.abs(position.x-n.x)<cardWidth+12 && Math.abs(position.y-n.y)<cardHeight+12)
        position.y = n.y+cardHeight+22
    }
    canvas.place('event:'+id, position)
    setAdding(null)
    locate(id)
  }
  function jump(delta: number) {
    if (!matches.length) return
    const idx = matches.findIndex(e => e.id === focus)
    locate(matches[idx < 0 ? 0 : (idx + delta + matches.length) % matches.length].id)
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || branch || adding || edge || finale) return
      if (connecting) setConnecting(null)
      else if (canvas.picking || canvas.selection.size) canvas.clearSelection()
      else if (inspector !== false) setInspector(false)
      else setExpanded(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [expanded, branch, adding, edge, finale, connecting, canvas.picking, canvas.selection, inspector])
  useEffect(() => {
    if (activeId) setExpanded(false)
  }, [activeId])
  const edit = (id: string) => { setExpanded(false); setFocus(id); onOpenEvent(id) }
  const connect = (dest: EventDef, create: boolean, slot?: BranchSlot, newChoice?: string) => {
    if (!branch) return
    const events = pack.events.map(e => {
      if (e.id !== branch.source) return e
      if (!newChoice) return connectBranch(e, dest.id, slot)
      return { ...e, choices: [...(e.choices ?? []), { id: newId('choice'), text: newChoice,
        effects: [{ op: 'triggerEvent' as const, eventId: dest.id }] }] }
    })
    if (create) events.push(dest)
    onChange({ events })
    setBranch(null)
    setFolded(new Set())
    if (create) { canvas.locate(dest.id); edit(dest.id) }
    else locate(branch.source)
  }
  const fold = (node: MapNode) => {
    const next = new Set(folded)
    if (!next.delete(node.id)) next.add(node.id)
    setFolded(next)

  }
  const renderNode = (n: MapNode) => {
    const ev = tree.events.get(n.id)
    if (n.kind === 'line') return <div className="map-origin">
      <small>剧 情 线　/　{tree.members.length} 篇</small>
      <strong title={n.title}>{n.title}</strong>
      <button onClick={() => { setAdding(canvas.world()) }}>＋ 写一篇</button>
    </div>
    if (n.kind === 'empty') return <button className="map-empty" onClick={() => setBranch({ source: n.parent!.id, slot: n.route!.slot, label: n.route!.label })}>
      <span title={n.route!.label}>{n.route!.label}</span><b>＋ 续写此选项</b>
    </button>
    const label = n.route?.label
    const heading = label || (line?.chapters.find(c => c.id === ev?.story?.chapterId)?.title ?? '本线起点')
    if ((n.kind !== 'event' && n.kind !== 'external') || !ev) {
      const ref = n.kind === 'join' || n.kind === 'return'
      const ending = n.kind === 'ending' ? pack.endings.find(e => e.id === n.id) : undefined
      return <button className="map-ref" disabled={!ref && !ending} aria-label={ending ? '编辑结局「' + n.title + '」' : undefined} title={heading + ' → ' + n.title}
        onClick={() => ending ? setFinale({ ending }) : locate(n.id)}>
        <span>{heading}</span><strong>{n.title}</strong><small>{labels[n.kind as keyof typeof labels]}{ref ? ' · 定位 ↗' : ending ? ' · 编辑' : ''}</small>
      </button>
    }
    const age = ev.kind === 'chain' ? '' : ' · ' + (ev.minAge ?? pack.startAge) + ((ev.minAge ?? pack.startAge) === (ev.maxAge ?? pack.maxAge) ? '' : '–' + (ev.maxAge ?? pack.maxAge)) + ' 岁'
    return <>
      <button className="map-port" title="拖到另一个事件建立连线，或点击选择去向" aria-label={'拖线连接 ' + n.title}
        onPointerDown={e => beginPort(e, n.id)} onPointerMove={movePort} onPointerUp={releasePort}
        onPointerCancel={() => setConnecting(null)} onLostPointerCapture={() => setConnecting(null)}
        onClick={e => {
          if (draggingPort.current && e.detail) { draggingPort.current = false; return }
          setBranch({ source:n.id, label:'共同后续' })
        }}>↗</button>
      {graph.findings.has(n.id) && <button className="map-badge" aria-label={'检查 ' + n.title}
        title={[...graph.findings.get(n.id)!].join(' · ')} onClick={() => { onManage(false); setInspector(null); setFocus(n.id) }}>
        {[...graph.findings.get(n.id)!][0]}</button>}
      <button className="map-edit" aria-label={'编辑事件「' + n.title + '」'} onClick={() => edit(n.id)} title={heading + ' → ' + n.title}>
        <span>{n.kind === 'external' && <b title={pack.storylines?.find(l => l.id === ev.story?.lineId)?.title ?? '待编排'}>线外 · </b>}{heading}</span>
        <strong>{n.title}</strong>
      </button>
      <div className="map-actions"><small>{ev.enabled === false ? '已停用' : types[ev.kind] + age}</small>
        <button aria-label={'查看脉络 ' + n.title} aria-pressed={inspector === n.id} onClick={() => traceNode(n.id)}>脉络</button>
        <button aria-label={'试演 ' + n.title} onClick={() => { setExpanded(false); onTrial(ev.id) }}>试演</button>
        <button aria-label={'添加后续 ' + n.title} title={ev.choices?.length ? '添加共同后续' : '添加后续'}
          onClick={() => setBranch({ source: n.id, label: '共同后续' })}>＋</button>
      </div>
      {!!n.count && <button className="map-fold" aria-expanded={!folded.has(n.id)} aria-label={(folded.has(n.id) ? '展开 ' : '收起 ') + n.title} onClick={() => fold(n)}>{folded.has(n.id) ? '+' + n.count : '−'}</button>}
    </>
  }
  return <section className={'story-map' + (expanded ? ' is-wide' : '')} aria-label="剧情分支图">
    <div className="map-tools">
      <button className="canvas-add" onClick={() => setAdding(canvas.world())}>＋ 添加事件</button>
      <button aria-pressed={manage} onClick={() => { setInspector(false); onManage(!manage) }}>章节管理</button>
      <button aria-pressed={inspector === null} className={issues.length ? 'map-warning' : ''} onClick={() => {
        onManage(false); setInspector(inspector === null ? false : null)
      }}>巡检 {issues.length}</button>
      <button aria-pressed={canvas.picking} title="拖动空白框选，拖动选中卡片整体移动，也可按住 Shift" onClick={() => {
        if (canvas.picking) canvas.clearSelection(); else canvas.setPicking(true)
      }}>{canvas.picking ? '退出框选' : '框选'}</button>
      {!!canvas.selection.size && <button onClick={canvas.clearSelection}>取消选择 · {canvas.selection.size}</button>}
      <div className="map-find">
        <input type="search" placeholder="定位事件或选项" aria-label="查找导图节点" value={query}
          onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') jump(e.shiftKey ? -1 : 1) }} />
        {query.trim() && <><small>{matches.length} 项</small><button disabled={!matches.length} onClick={() => jump(-1)} aria-label="上一处匹配">‹</button><button disabled={!matches.length} onClick={() => jump(1)} aria-label="下一处匹配">›</button></>}
      </div>
      <div className="map-controls">
        <button onClick={() => scale(zoom - .1)} aria-label="缩小导图">−</button>
        <button onClick={() => scale(1)} title="恢复原大小">{Math.round(zoom * 100)}%</button>
        <button onClick={() => scale(zoom + .1)} aria-label="放大导图">＋</button>
        <button onClick={fit}>全览</button>
        <button aria-pressed={mini} title="点击小地图移动视野" onClick={() => setMini(!mini)}>小地图</button>
        <button disabled={!canvas.canUndoLayout} onClick={canvas.undoLayout} aria-label="撤回排版" title="撤回排版，不修改剧情">↶</button>
        <button disabled={!canvas.canRedoLayout} onClick={canvas.redoLayout} aria-label="重做排版" title="重做排版">↷</button>
        <button disabled={!canvas.manual} onClick={() => { if (confirm('清除本机保存的节点位置，重新自动排列？剧情和连线不变。')) canvas.reset() }}>自动排列</button>
        {!!folded.size && <button onClick={() => setFolded(new Set())}>展开全部</button>}
        <button onClick={() => setExpanded(!expanded)}>{expanded ? '退出大图' : '展开大图'}</button>
      </div>
    </div>
    <div className="canvas-body">
      {manage && <aside className="canvas-manager" onClick={e => { if ((e.target as Element).closest('.story-event-title')) setExpanded(false) }}><div className="row"><strong>章节管理</strong><button onClick={() => onManage(false)}>收起管理</button></div>{children}</aside>}
      {inspector !== false && <MapInspector key={String(inspector)} inspect={inspector} graph={graph}
        events={tree.events} visible={tree.reachable} locate={id => { locate(id); if (viewport.current && viewport.current.clientWidth < 760) setInspector(false) }}
        edit={id => { setInspector(false); edit(id) }} close={() => setInspector(false)} />}
      <div ref={viewport} tabIndex={0} className={'map-viewport' + (canvas.picking ? ' is-picking' : '') + (connecting ? ' is-connecting' : '')} aria-label="可拖动的剧情画布"
        {...canvas.handlers}
        onDoubleClick={e => {
          if (!canvas.picking && !(e.target as Element).closest('.map-node,.map-hit,.map-mini')) setAdding(canvas.world({x:e.clientX,y:e.clientY}))
        }}>
        <div className="map-paper" style={{ transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + zoom + ')' }}>
          <svg width="1" height="1" className="story-edges">
            {layout.nodes.map((n, i) => {
              if (!n.parent) return null
              const parent = point(n.parent), child = point(n)
              const reverse = child.x < parent.x
              const x = parent.x + (reverse ? 0 : cardWidth), y = parent.y
              const end = child.x + (reverse ? cardWidth : 0)
              const bend = (reverse ? -1 : 1)*Math.max(32, Math.abs(end-x)*.42)
              const d = 'M' + x + ' ' + y + ' C' + (x + bend) + ' ' + y + ' ' + (end - bend) + ' ' + child.y + ' ' + end + ' ' + child.y
              const route = n.route, source = tree.events.get(n.parent.id)
              const open = () => { if (source && route?.path) setEdge({ source, route }) }
              const lit = !!trace && (n.id === inspector || trace.before.has(n.id) || trace.after.has(n.id))
              return <g key={n.key} className={trace && !lit ? 'edge-muted' : ''}>
                <path className={!route ? 'map-group' : route.shared ? 'map-shared' : n.kind === 'empty' ? 'map-stub' : ''} d={d} />
                {source && route?.path && <path className="map-hit" d={d} tabIndex={0} role="button"
                  aria-label={'编辑连线 ' + source.title + ' · ' + route.label + ' → ' + n.title}
                  onClick={open} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
                  <title>点击修改或解除：{route.label} → {n.title}</title>
                </path>}
              </g>
            })}
            {connecting && <path className="map-drag-line" d={'M' + connecting.start.x + ' ' + connecting.start.y + ' L' + connecting.end.x + ' ' + connecting.end.y} />}
          </svg>
          {layout.nodes.map(n => <div key={n.key} data-map-key={n.key} data-map-event={n.kind === 'event' || n.kind === 'external' ? n.id : undefined}
            style={{ zIndex: canvas.moving?.keys.has(n.key) ? 5 : undefined, left: point(n).x, top: point(n).y - cardHeight/2, width: cardWidth, height: cardHeight }}
            className={['map-node', 'map-' + n.kind, n.kind === 'external' && 'map-event', n.route?.shared && 'has-shared', layout.positions.has(n.id) && (activeId === n.id || focus === n.id) && 'is-current',
              canvas.selection.has(n.key) && 'is-selected', connecting && connecting.target === n.id && 'port-target',
              trace && n.id !== inspector && !trace.before.has(n.id) && !trace.after.has(n.id) && 'trace-muted',
              trace?.before.has(n.id) && 'is-upstream', trace?.after.has(n.id) && 'is-downstream',
              layout.positions.has(n.id) && matched.has(n.id) && 'is-match'].filter(Boolean).join(' ')}>{renderNode(n)}</div>)}
        </div>
        {canvas.box && <div className="selection-box" style={{ left:canvas.box.x, top:canvas.box.y, width:canvas.box.width, height:canvas.box.height }} />}
        {mini && tree.members.length > 0 && <MiniMap canvas={canvas} current={focus || activeId || ''} />}
      </div>
    </div>
    <div className="map-caption"><span>┄ 归属</span><span>━ 分支</span><span>━ 共同后续</span>
      <small>{connecting ? '松开到目标卡片，选择连接方式。' : canvas.picking ? '框住卡片中心或逐个点击，再拖动选中卡片。Esc 退出。' :
        '拖动 ↗ 连线 · 点击实线修改去向 · Shift 框选 · 排版随作者备份'}</small></div>
    {edge && <EdgeDialog selection={edge} pack={pack} close={() => setEdge(null)} apply={updated => {
      if (updated !== edge.source) onChange({ events:pack.events.map(e => e === edge.source ? updated : e) })
      setEdge(null); setFocus(edge.source.id)
    }} />}
    {adding && <AddDialog pack={pack} lineId={lineId} close={() => setAdding(null)} add={add} />}
    {branch && <BranchDialog pack={pack} branch={branch} close={() => setBranch(null)} save={connect}
      finish={source => { setBranch(null); setFinale({ source }) }} />}
    {finale && <FinaleDialog pack={pack} selection={finale} close={() => setFinale(null)}
      apply={patch => { onChange(patch); setFinale(null); setFolded(new Set()) }} />}
  </section>
}
