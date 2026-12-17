import { useEffect, useState } from 'react'
import { cardHeight, cardWidth } from './layout'
import type { useStoryCanvas } from './useStoryCanvas'

export function MiniMap({ canvas, current }: { canvas: ReturnType<typeof useStoryCanvas>; current: string }) {
  const { layout, viewport, view } = canvas
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = viewport.current!
    const read = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    read()
    if (!window.ResizeObserver) return
    const watcher = new ResizeObserver(read)
    watcher.observe(el)
    return () => watcher.disconnect()
  }, [viewport])
  const { left, top, width, height } = layout
  const small = Math.max(width / 164, height / 92)
  return <svg className="map-mini" role="img" aria-label="缩略图，点击移动视野" viewBox={[left, top, width, height].join(' ')}
    onClick={e => {
      const matrix = e.currentTarget.getScreenCTM()
      if (!matrix) return
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
      canvas.center(point.x, point.y)
    }}>
    <title>点击缩略图移动视野</title>
    {layout.nodes.map(n => <rect key={n.key} x={n.x} y={n.y - cardHeight / 2} width={cardWidth} height={cardHeight}
      fill={n.id && n.id === current ? '#a2472d' : n.kind === 'line' ? '#153f34' : '#759686'} />)}
    <rect x={-view.x/view.zoom} y={-view.y/view.zoom} width={size.width/view.zoom} height={size.height/view.zoom}
      stroke="#bf733e" strokeWidth={small * 1.7} fill="#d7983628" />
  </svg>
}
