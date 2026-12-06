import { useState } from "react"
import { Documentation } from "@/Documentation"
import type { Graph } from "@/lib/types"

const TOKENS = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|#[^\n]*|\b[A-Za-z_]\w*\b)/g
const KEYWORDS = new Set("def return if elif else for in and or not is None True False raise import lambda".split(" "))

export function Details({ graph, id, onFollow }: {
  graph: Graph
  id: string
  onFollow: (id: string) => void
}) {
  const node = graph.nodes[id]
  const [showDoc, setShowDoc] = useState(false) // kept while moving between variables
  // Every dependency named in the formula becomes a link
  const targets = new Map(node.deps.map((d) => [graph.nodes[d].name, d]))

  const code = node.source.split(TOKENS).map((part, i) => {
    if (i % 2 === 0) return part
    if (part[0] === "#") return <span key={i} className="text-muted-foreground italic">{part}</span>
    if (part[0] === '"' || part[0] === "'") return <span key={i} className="text-emerald-700">{part}</span>
    const target = targets.get(part)
    if (target)
      return (
        <a key={i} role="button" tabIndex={0} title="Focus on this dependency" onClick={() => onFollow(target)}
          onKeyDown={(e) => e.key === "Enter" && onFollow(target)}
          className="cursor-pointer text-ocean underline underline-offset-2 hover:text-navy">{part}</a>
      )
    if (KEYWORDS.has(part)) return <span key={i} className="text-violet-600">{part}</span>
    return part
  })

  return (
    <aside key={id} aria-label="Formula" className="flex size-full flex-col gap-3 overflow-auto bg-card p-3">
      <div>
        <h4 className="font-mono text-sm font-semibold break-all">
          {node.name}{node.kind === "cell" ? `(${node.params.join(", ")})` : ""}
        </h4>
        <p className="text-xs text-muted-foreground">{node.summary}</p>
      </div>
      {node.doc && (
        <Documentation html={node.doc} open={showDoc} onOpenChange={setShowDoc} onFollow={onFollow} />
      )}
      {node.source && (
        <pre className="shrink-0 rounded-md border bg-muted/50 p-3 text-[14px] leading-relaxed break-words whitespace-pre-wrap">
          {code}
        </pre>
      )}
    </aside>
  )
}
