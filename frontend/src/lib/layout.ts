import type { GraphNode } from "./types"

export const BOX_W = 184
export const BOX_H = 48
export const GAP_X = 72
export const GAP_Y = 14

/** -1: what the focus depends on (left); 1: what uses it (right); 0: the focus. */
export type Side = -1 | 0 | 1

export interface Box { key: string; id: string; side: Side; depth: number; x: number; y: number }
export interface Edge { from: string; to: string } // values flow from -> to

export interface Layout {
  boxes: Map<string, Box>
  edges: Edge[]
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
}

export const ROOT = "root"

/** Key under which a box's open state on one side is remembered. */
export const openKey = (key: string, side: Side) => (key === ROOT ? `${ROOT}${side}` : key)

export const neighbours = (nodes: Record<string, GraphNode>, id: string, side: Side) =>
  side < 0 ? nodes[id].deps : nodes[id].users

export function computeLayout(
  nodes: Record<string, GraphNode>, root: string, expanded: Set<string>,
): Layout {
  const boxes = new Map<string, Box>()
  boxes.set(ROOT, { key: ROOT, id: root, side: 0, depth: 0, x: 0, y: -BOX_H / 2 })
  const edges: Edge[] = []

  for (const side of [-1, 1] as const) {
    const columns: Box[][] = []
    const parents = new Map<string, string[]>()
    const queue: Box[] = [boxes.get(ROOT)!]
    while (queue.length) {
      const box = queue.shift()!
      if (!expanded.has(openKey(box.key, side))) continue
      for (const id of neighbours(nodes, box.id, side)) {
        const key = id === root ? ROOT : `${side}:${id}`
        edges.push(side < 0 ? { from: key, to: box.key } : { from: box.key, to: key })
        if (!parents.has(key)) parents.set(key, [])
        parents.get(key)!.push(box.key)
        if (!boxes.has(key)) {
          const depth = box.depth + 1
          const next: Box = { key, id, side, depth, x: side * depth * (BOX_W + GAP_X), y: 0 }
          boxes.set(key, next)
          ;(columns[depth] ??= []).push(next)
          queue.push(next)
        }
      }
    }
    columns.forEach((column, depth) => {
      // Order a column by the average height of the boxes that lead to it
      const score = (b: Box) => {
        const ys = parents.get(b.key)!.map((k) => boxes.get(k)!).filter((p) => p.depth === depth - 1)
        return ys.reduce((sum, p) => sum + p.y, 0) / (ys.length || 1)
      }
      column.sort((a, b) => score(a) - score(b))
      const height = column.length * (BOX_H + GAP_Y) - GAP_Y
      column.forEach((b, i) => (b.y = -height / 2 + i * (BOX_H + GAP_Y)))
    })
  }

  const all = [...boxes.values()]
  // Always leave room for one column on each side, for its heading
  const bounds = {
    minX: Math.min(-(BOX_W + GAP_X), ...all.map((b) => b.x)),
    maxX: Math.max(2 * BOX_W + GAP_X, ...all.map((b) => b.x + BOX_W)),
    minY: Math.min(...all.map((b) => b.y)) - 30,
    maxY: Math.max(...all.map((b) => b.y + BOX_H)),
  }
  return { boxes, edges, bounds }
}

export const shownIds = (layout: Layout) => [...new Set([...layout.boxes.values()].map((b) => b.id))]
