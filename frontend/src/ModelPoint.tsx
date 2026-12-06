import { format } from "@/lib/format"
import type { Response } from "@/lib/types"

/** The attributes of the selected model point, as a compact list of fields. */
export function ModelPoint({ title, spec }: { title: string; spec: Response["spec"] }) {
  if (!spec?.length) return null
  return (
    <section aria-label="Model point" className="flex items-stretch overflow-hidden rounded-lg border bg-card">
      <div className="flex shrink-0 items-center border-r bg-muted px-3 text-xs font-semibold">{title}</div>
      <dl className="flex flex-1 flex-wrap gap-x-7 gap-y-2 px-4 py-2">
        {spec.map((field) => (
          <div key={field.name} className="flex flex-col">
            <dt className="text-[11px] leading-tight text-muted-foreground first-letter:uppercase">
              {field.name.replaceAll("_", " ")}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{format(field.value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
