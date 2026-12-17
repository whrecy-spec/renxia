import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { cardWidth, layoutStoryMap, type MapNode, type Places, type Point } from './layout'

const clamp = (z: number) => Math.max(.02, Math.min(2, z))
function load(key: string): Places {
  try {
    const obj = JSON.parse(localStorage.getItem(key) ?? '{}')
    return Object.fromEntries(Object.keys(obj).filter(k => Number.isFinite(obj[k]?.x) && Number.isFinite(obj[k]?.y))
      .map(k => [k, { x: obj[k].x, y: obj[k].y }]))
  } catch { return {} }
}

export function useStoryCanvas(root: MapNode, storage: string) {
  const viewport = useRef<HTMLDivElement>(null)
  const [places, setPlaces] = useState(() => load(storage))
  const [unsaved, setUnsaved] = useState(false)
  const [folded, setFolded] = useState(new Set<string>())
  const [view, setView] = useState({ x: 0, y: 0, zoom: .9 })
  const [moving, setMoving] = useState<{ key: string; delta: Point; keys: Set<string> } | null>(null)
  const [picking, setPicking] = useState(false)
  const [selection, setSelection] = useState(new Set<string>())
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const [history, setHistory] = useState<{ past: Places[]; future: Places[] }>({ past: [], future: [] })
  const layout = useMemo(() => layoutStoryMap(root, folded, places), [root, folded, places])
  const [request, setRequest] = useState<{id?: string; fit?: boolean}>({})
  const drag = useRef<{ start: Point; origin: Point; key?: string; pointer: number; moved: boolean; multi: boolean; keys: Set<string> } | null>(null)
  const suppress = useRef(false)
  function save(next: Places, record = true) {
    if (record) setHistory(old => ({ past: [...old.past.slice(-19), places], future: [] }))
    setPlaces(next)
    try {
      if (Object.keys(next).length) localStorage.setItem(storage, JSON.stringify(next))
      else localStorage.removeItem(storage)
      setUnsaved(false)
    } catch { setUnsaved(true) }
  }
  function undoLayout() {
    if (!history.past.length) return
    setHistory({ past: history.past.slice(0, -1), future: [places, ...history.future] })
    save(history.past.at(-1)!, false)
  }
  function redoLayout() {
    if (!history.future.length) return
    setHistory({ past: [...history.past, places], future: history.future.slice(1) })
    save(history.future[0], false)
  }
  function place(key: string, point: Point) {
    const next = { ...places }
    for (const n of layout.nodes) next[n.key] = { x: n.x, y: n.y }
    next[key] = point
    save(next)
  }
  function locate(id: string) {
    if (!layout.positions.has(id)) setFolded(new Set())
    setRequest({id})
  }
  useLayoutEffect(() => {
    const el = viewport.current!
    const w = el.clientWidth, h = el.clientHeight
    if (!w || !h) return
    const node = request.id && layout.positions.get(request.id)
    if (node) {
      setView(v => {
        const zoom = Math.max(.8, v.zoom)
        return { zoom, x: w/2 - (node.x + cardWidth/2)*zoom, y: h/2 - node.y*zoom }
      })
    } else {
      const zoom = request.fit ? clamp(Math.min(1, w/layout.width, h/layout.height)) : Math.min(1, Math.max(.78, w/layout.width))
      setView({zoom, x: Math.max(0,(w-layout.width*zoom)/2)-layout.left*zoom,
        y: Math.max(0,(h-layout.height*zoom)/2)-layout.top*zoom})
    }
    // 只在主动定位时移动镜头，编辑正文或拖动节点时保留视野。
  }, [request])
  function scale(value: number, at?: Point) {
    const el = viewport.current!
    const x = at?.x ?? el.clientWidth/2, y = at?.y ?? el.clientHeight/2
    setView(v => {
      const zoom = clamp(value)
      return { zoom, x: x-(x-v.x)*zoom/v.zoom, y: y-(y-v.y)*zoom/v.zoom }
    })
  }
  useEffect(() => {
    const el = viewport.current!
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      scale(view.zoom * Math.exp(-e.deltaY * .0015), { x: e.clientX-r.left, y: e.clientY-r.top })
    }
    el.addEventListener('wheel', wheel, {passive:false})
    return () => el.removeEventListener('wheel', wheel)
  }, [view.zoom])
  function world(client?: Point) {
    const rect = viewport.current!.getBoundingClientRect()
    return { x: ((client ? client.x-rect.left : rect.width/2)-view.x)/view.zoom - cardWidth/2,
      y: ((client ? client.y-rect.top : rect.height/2)-view.y)/view.zoom }
  }
  function center(x: number, y: number) {
    const el = viewport.current!
    setView(v => ({ ...v, x: el.clientWidth / 2 - x * v.zoom, y: el.clientHeight / 2 - y * v.zoom }))
  }
  function clearSelection() { setSelection(new Set()); setPicking(false); setBox(null) }
  useEffect(() => {
    const visible = new Set(layout.nodes.map(n => n.key))
    setSelection(old => [...old].every(key => visible.has(key)) ? old : new Set([...old].filter(key => visible.has(key))))
  }, [layout])
  function down(e: PointerEvent<HTMLDivElement>) {
    suppress.current = false
    if (e.button !== 0 || drag.current) return
    const t = e.target as Element
    if (t.closest('.map-actions button,.map-fold,.map-origin button,.map-port,.map-hit,.map-badge,.map-mini')) return
    const key = t.closest<HTMLElement>('[data-map-key]')?.dataset.mapKey
    const multi = picking || e.shiftKey
    const keys = key && selection.has(key) ? selection : new Set(key ? [key] : [])
    if (!multi && (!key || !selection.has(key))) setSelection(new Set())
    drag.current = { start: { x:e.clientX, y:e.clientY }, origin: { x:view.x, y:view.y },
      key, pointer:e.pointerId, moved:false, multi, keys }
    t.setPointerCapture?.(e.pointerId)
  }
  function bounds(e: PointerEvent<HTMLDivElement>, from: Point) {
    const rect = viewport.current!.getBoundingClientRect()
    return { x: Math.min(e.clientX, from.x) - rect.left, y: Math.min(e.clientY, from.y) - rect.top,
      width: Math.abs(e.clientX - from.x), height: Math.abs(e.clientY - from.y) }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const dx = e.clientX-d.start.x, dy = e.clientY-d.start.y
    if (!d.moved && Math.hypot(dx,dy) < 4) return
    d.moved = true
    if (d.key) setMoving({ key: d.key, delta: { x:dx/view.zoom, y:dy/view.zoom }, keys:d.keys })
    else if (d.multi) setBox(bounds(e, d.start))
    else setView({ ...view, x:d.origin.x+dx, y:d.origin.y+dy })
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    if (e.type === 'pointerup') {
      if (d.key && d.moved) {
        const next = { ...places }
        for (const n of layout.nodes) {
          next[n.key] = d.keys.has(n.key)
            ? { x:n.x+(e.clientX-d.start.x)/view.zoom, y:n.y+(e.clientY-d.start.y)/view.zoom }
            : { x:n.x, y:n.y }
        }
        save(next)
      } else if (d.key && d.multi) {
        const next = new Set(selection)
        if (!next.delete(d.key)) next.add(d.key)
        setSelection(next)
      } else if (d.multi && !d.key) {
        const rect = bounds(e, d.start)
        const next = new Set(e.shiftKey ? selection : [])
        if (d.moved) for (const n of layout.nodes) {
          const x = view.x + (n.x + cardWidth / 2) * view.zoom
          const y = view.y + n.y * view.zoom
          if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) next.add(n.key)
        }
        setSelection(next)
      }
    }
    suppress.current = d.moved || d.multi
    drag.current = null
    setMoving(null); setBox(null)
  }
  return { viewport, view, layout, folded, setFolded, scale, locate, place, world, moving, unsaved,
    point: (n:MapNode) => moving?.keys.has(n.key) ? { x: n.x + moving.delta.x, y: n.y + moving.delta.y } : n,
    picking, setPicking, selection, clearSelection, box, center,
    undoLayout, redoLayout, canUndoLayout: !!history.past.length, canRedoLayout: !!history.future.length,
    fit: () => setRequest({fit:true}), reset: () => { save({}); setFolded(new Set()); setRequest({fit:true}) },
    manual: Object.keys(places).length > 0,
    handlers: {onPointerDown:down, onPointerMove:move, onPointerUp:end, onPointerCancel:end, onLostPointerCapture:end,
      onClickCapture: (e:React.MouseEvent) => {
        if (suppress.current && e.detail) { e.preventDefault(); e.stopPropagation() }
        suppress.current = false
      }},
  }
}
