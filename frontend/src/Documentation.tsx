import type { MouseEvent } from "react"
import { ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

const LINK = "#modelx-dependency-viewer:" // as written by docs.py

/** A collapsible box holding a variable's documentation, formatted by docs.py. */
export function Documentation({ html, open, onOpenChange, onFollow }: {
  html: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onFollow: (id: string) => void
}) {
  /** Cross-references focus their variable instead of moving the page. */
  const follow = (e: MouseEvent) => {
    const href = (e.target as Element).closest("a")?.getAttribute("href")
    if (!href?.startsWith(LINK)) return
    e.preventDefault()
    onFollow(href.slice(LINK.length))
  }

  return (
    <section className="shrink-0 rounded-md border">
      <button type="button" aria-expanded={open} onClick={() => onOpenChange(!open)}
        className="flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-3 py-2 text-left text-xs font-semibold">
        <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} />
        Documentation
      </button>
      {open && (
        // The model's own text: loading a model already trusts it to run code
        <div className="mx-doc border-t px-3 py-2" onClick={follow} dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </section>
  )
}
