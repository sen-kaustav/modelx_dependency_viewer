export type Value = number | string | boolean | null

export interface GraphNode {
  id: string
  name: string
  space: string
  kind: "cell" | "data"
  time: boolean
  params: string[]
  summary: string
  source: string
  /** The documentation after its first line, as HTML ("" if there is none). */
  doc: string
  deps: string[]
  users: string[]
  recursive: boolean
}

export interface Graph {
  model: string
  nodes: Record<string, GraphNode>
  points: Value[]
  pointName: string
  mode: string
}

export interface Badge { value?: Value; variant?: string; note?: string }

export interface Response {
  seq: number
  error?: string
  selected: string
  point: number
  t: number
  maxT: number
  badges: Record<string, Badge>
  spec: { name: string; value: Value }[]
}

export interface Request { seq: number; selected: string; point: number; t: number; visible: string[] }

export interface WidgetModel {
  get(key: "graph"): Graph
  get(key: "request"): Request
  get(key: "response"): Response
  set(key: "request", value: Request): void
  save_changes(): void
  on(event: string, callback: () => void): void
  off(event: string, callback: () => void): void
}
