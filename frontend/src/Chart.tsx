import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { Maximize, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { format } from "@/lib/format"
import { BOX_H, BOX_W, GAP_X, ROOT, computeLayout, neighbours, openKey, type Box, type Layout, type Side } from "@/lib/layout"
import type { Graph, Response } from "@/lib/types"
import { cn } from "@/lib/utils"

interface View { x: number; y: number; k: number }

/** The box to hold still on screen when the chart is next laid out. */
export interface Anchor { side: Side; box: Box }

/** Colour key; the box colours themselves are set in styles.css. */
const LEGEND = [
  ["Formula over time", "bg-time"],
  ["Single-value formula", "bg-single"],
  ["Data", "bg-data"],
  ["Focused variable", "border border-black bg-white"],
]

const clip = (text: string, n: number) => (text.length > n ? text.slice(0, n - 1) + "…" : text)
const clampZoom = (k: number) => Math.max(0.2, Math.min(2.5, k))

function fitView(layout: Layout, width: number, height: number, smallest: number): View {
  const { minX, maxX, minY, maxY } = layout.bounds
  const top = 46, bottom = 34 // room for the buttons, the hint and the legend
  const usable = height - top - bottom
  const k = Math.max(smallest, Math.min(1, (width - 32) / (maxX - minX), usable / (maxY - minY)))
  // Centre the whole chart if it fits, otherwise centre the focus
  const x = (maxX - minX) * k <= width ? width / 2 - ((minX + maxX) / 2) * k : width / 2 - (BOX_W / 2) * k
  const y = (maxY - minY) * k <= usable + 1 ? top + usable / 2 - ((minY + maxY) / 2) * k : height / 2
  return { x, y, k }
}

export function Chart({ graph, root, selected, expanded, fitKey, anchor, response,
  onSelect, onToggle, onFocus, onExpandAll, onCollapse }: {
  graph: Graph
  root: string
  selected: string
  expanded: Set<string>
  fitKey: number
  anchor: RefObject<Anchor | null>
  response: Response
  onSelect: (box: Box) => void
  onToggle: (key: string, side: Side) => void
  onFocus: (id: string) => void
  onExpandAll: () => void
  onCollapse: () => void
}) {
  const nodes = graph.nodes
  const layout = computeLayout(nodes, root, expanded)
  const canvas = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const size = useRef({ width: 0, height: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const latest = useRef(layout)
  latest.current = layout

  // Automatic fits stay readable (pan to see the rest); the Fit button shows everything
  const fit = useCallback((smallest = 0.65) => {
    const { width, height } = size.current
    if (width) setView(fitView(latest.current, width, height, smallest))
  }, [])

  // Keep the chart centred while its panel is resized
  useLayoutEffect(() => {
    const element = canvas.current!
    const measure = () => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      const previous = size.current
      if (!next.width) return
      size.current = next
      if (!previous.width) fit()
      else if (next.width !== previous.width)
        setView((v) => ({ ...v, x: v.x + (next.width - previous.width) / 2 }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [fit])

  // A new focus starts from a fitted view
  useLayoutEffect(() => fit(), [root, fitKey, fit])

  // After a box is opened or closed, keep it where it was and bring new boxes into view
  useLayoutEffect(() => {
    const held = anchor.current
    anchor.current = null
    if (!held) return
    const after = latest.current.boxes.get(held.box.key)
    if (!after) return
    const opened = expanded.has(openKey(after.key, held.side)) &&
      neighbours(nodes, after.id, held.side).length > 0
    setView((v) => {
      let x = v.x + (held.box.x - after.x) * v.k
      const y = v.y + (held.box.y - after.y) * v.k
      if (opened) {
        const reach = (BOX_W + GAP_X) * v.k
        const left = x + after.x * v.k, right = left + BOX_W * v.k
        if (held.side > 0) {
          const over = right + reach + 16 - size.current.width
          if (over > 0) x -= Math.max(0, Math.min(over, left - 16))
        } else {
          const under = 16 - (left - reach)
          if (under > 0) x += Math.max(0, Math.min(under, size.current.width - 16 - right))
        }
      }
      return { ...v, x, y }
    })
  }, [expanded]) // eslint-disable-line react-hooks/exhaustive-deps

  const zoom = useCallback((factor: number, cx?: number, cy?: number) => {
    const px = cx ?? size.current.width / 2, py = cy ?? size.current.height / 2
    setView(({ x, y, k }) => {
      const next = clampZoom(k * factor)
      return { x: px - ((px - x) * next) / k, y: py - ((py - y) * next) / k, k: next }
    })
  }, [])

  // The scroll wheel zooms about the cursor (a native listener, so the page does not scroll)
  useEffect(() => {
    const element = canvas.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = element.getBoundingClientRect()
      const lines = e.deltaMode === 1 ? 16 : 1
      const speed = e.ctrlKey ? 0.01 : 0.0015 // a trackpad pinch arrives as ctrl + wheel
      const delta = Math.max(-300, Math.min(300, e.deltaY * lines))
      zoom(Math.exp(-delta * speed), e.clientX - box.left, e.clientY - box.top)
    }
    element.addEventListener("wheel", wheel, { passive: false })
    return () => element.removeEventListener("wheel", wheel)
  }, [zoom])

  const badge = (id: string) => {
    const b = response.badges?.[id]
    if (!b) return ""
    if (b.note) return b.note
    const label = [b.variant, nodes[id].time ? `t=${response.t}` : ""].filter(Boolean).join(", ")
    return `${label ? label + ": " : ""}${format(b.value)}`
  }

  const edgePath = (a: Box, b: Box) => {
    const y1 = a.y + BOX_H / 2, y2 = b.y + BOX_H / 2
    if (b.x > a.x) {
      const x1 = a.x + BOX_W, x2 = b.x, mid = (x1 + x2) / 2
      return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`
    }
    // A link back to the same or an earlier column loops round underneath
    const x1 = a.x + BOX_W / 2, x2 = b.x + BOX_W / 2
    const low = Math.max(a.y, b.y) + BOX_H + 34
    return `M${x1},${a.y + BOX_H} C${x1},${low} ${x2},${low} ${x2},${b.y + BOX_H}`
  }

  const edges = layout.edges.map((e) => {
    const a = layout.boxes.get(e.from)!, b = layout.boxes.get(e.to)!
    return { ...e, a, b, hot: a.id === selected || b.id === selected }
  }).sort((p, q) => Number(p.hot) - Number(q.hot))

  const heading = (side: -1 | 1) => {
    const count = neighbours(nodes, root, side).length
    return (
      <g key={side} transform={`translate(${side * (BOX_W + GAP_X) + BOX_W / 2},0)`}>
        <text className="mx-heading" y={layout.bounds.minY + 14} textAnchor="middle">
          {side < 0 ? `← Depends on (${count})` : `Used by (${count}) →`}
        </text>
        {!count && (
          <text className="mx-empty" y={4} textAnchor="middle">
            {side < 0 ? "No inputs" : "Not used by another formula"}
          </text>
        )}
      </g>
    )
  }

  const handle = (box: Box, side: -1 | 1) => {
    const count = neighbours(nodes, box.id, side).length
    if (!count) return null
    const open = expanded.has(openKey(box.key, side))
    return (
      <g className="mx-handle" role="button" data-side={side}
        aria-label={`${open ? "Close" : "Open"} ${nodes[box.id].name} ${side < 0 ? "inputs" : "users"}`}
        transform={`translate(${side < 0 ? 0 : BOX_W},${BOX_H / 2})`}
        onClick={(e) => { e.stopPropagation(); anchor.current = { side, box }; onToggle(box.key, side) }}
        onDoubleClick={(e) => e.stopPropagation()}>
        <circle r={10} />
        <text y={4} textAnchor="middle">{open ? "−" : count}</text>
      </g>
    )
  }

  return (
    <div ref={canvas} className="mx-canvas relative size-full overflow-hidden">
      <svg className="mx-svg size-full"
        onPointerDown={(e) => {
          if ((e.target as Element).closest(".mx-node")) return
          drag.current = { x: e.clientX - view.x, y: e.clientY - view.y }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const x = e.clientX - d.x, y = e.clientY - d.y
          setView((v) => ({ ...v, x, y }))
        }}
        onPointerUp={() => (drag.current = null)}>
        <defs>
          <marker id="mx-arrow" viewBox="0 0 8 8" refX={7} refY={4} markerUnits="userSpaceOnUse" markerWidth={8} markerHeight={8} orient="auto">
            <path d="M0,0 L8,4 L0,8 z" className="mx-head" />
          </marker>
        </defs>
        <g className="mx-world" transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {heading(-1)}
          {heading(1)}
          {edges.map((e) => (
            <path key={`${e.from}>${e.to}`} d={edgePath(e.a, e.b)} markerEnd="url(#mx-arrow)"
              className={cn("mx-edge", e.b.x <= e.a.x && "loop", e.hot && "hot")} />
          ))}
          {[...layout.boxes.values()].map((box) => {
            const node = nodes[box.id]
            const kind = node.kind === "data" ? "data" : node.time ? "time" : "scalar"
            return (
              <g key={box.key} data-id={box.id} tabIndex={0} transform={`translate(${box.x},${box.y})`}
                className={cn("mx-node", kind, box.key === ROOT && "root", box.id === selected && "selected")}
                onClick={() => onSelect(box)} onDoubleClick={() => onFocus(box.id)}
                onKeyDown={(e) => e.key === "Enter" && onSelect(box)}>
                <title>{`${node.id}\n${node.summary}`}</title>
                <rect width={BOX_W} height={BOX_H} rx={9} />
                <text x={14} y={20} className="name">{clip(node.name, 21) + (node.recursive ? " ↻" : "")}</text>
                <text x={14} y={37} className="value">{clip(badge(box.id), 28)}</text>
                {box.side <= 0 && handle(box, -1)}
                {box.side >= 0 && handle(box, 1)}
              </g>
            )
          })}
        </g>
      </svg>
      <div className="absolute top-2 right-2 left-2 flex flex-wrap items-center justify-end gap-1.5">
        <Button variant="outline" size="icon-sm" onClick={() => zoom(1.25)} aria-label="Zoom in"><Plus /></Button>
        <Button variant="outline" size="icon-sm" onClick={() => zoom(0.8)} aria-label="Zoom out"><Minus /></Button>
        <Button variant="outline" size="sm" onClick={() => fit(0.2)}><Maximize /> Fit</Button>
        <Button variant="outline" size="sm" onClick={onExpandAll}>Expand all</Button>
        <Button variant="outline" size="sm" onClick={onCollapse}>Collapse</Button>
      </div>
      <p className="pointer-events-none absolute bottom-2 left-2.5 max-w-[calc(100%-12rem)] text-[11px] leading-snug text-slate-400">
        Scroll to zoom · drag to pan · click to select and expand · double-click to focus
      </p>
      <ul aria-label="Legend" className="pointer-events-none absolute right-2 bottom-2 flex flex-col gap-1 rounded-md border bg-card/95 px-2.5 py-2 text-[11px] shadow-xs">
        {LEGEND.map(([label, swatch]) => (
          <li key={label} className="flex items-center gap-2">
            <span className={cn("h-3 w-4.5 shrink-0 rounded-[3px]", swatch)} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}
