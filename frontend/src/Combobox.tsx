import { useMemo, useState } from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const LIMIT = 200

export interface Option { value: string; label: string; group?: string; hint?: string; dot?: string }

/** A drop-down list that can be searched by typing. */
export function Combobox({ options, value, onChange, label, placeholder, className, width = "w-80" }: {
  options: Option[]
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
  className?: string
  width?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const current = options.find((o) => o.value === value)

  const { groups, hidden } = useMemo(() => {
    const term = search.trim().toLowerCase()
    // Exact names first, then names that start with the term, contain it, or describe it
    const rank = (o: Option) => {
      if (!term) return 0
      const name = o.label.toLowerCase()
      if (name === term || name.split("(")[0] === term) return 0
      if (name.startsWith(term)) return 1
      if (name.includes(term)) return 2
      return o.hint?.toLowerCase().includes(term) ? 3 : -1
    }
    const found = options.map((o) => [rank(o), o] as const).filter(([r]) => r >= 0)
      .sort((a, b) => a[0] - b[0]).map(([, o]) => o)
    const groups = new Map<string, Option[]>()
    for (const o of found.slice(0, LIMIT)) {
      const key = o.group ?? ""
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(o)
    }
    return { groups, hidden: Math.max(found.length - LIMIT, 0) }
  }, [options, search])

  const change = (next: boolean) => { setOpen(next); setSearch("") }

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" role="combobox" aria-expanded={open} aria-label={label}
          className={cn("justify-between gap-2 font-normal", className)}>
          <span className="truncate">{current?.label ?? placeholder}</span>
          <ChevronsUpDown className="size-3.5 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={cn("p-0", width)} align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={placeholder} value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>Nothing found</CommandEmpty>
            {[...groups].map(([group, items]) => (
              <CommandGroup key={group} heading={group || undefined}>
                {items.map((o) => (
                  <CommandItem key={o.value} value={o.value} onSelect={() => { change(false); onChange(o.value) }}>
                    {o.dot && <span className={cn("size-2 shrink-0 rounded-full", o.dot)} />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-mono text-xs">{o.label}</span>
                      {o.hint && <span className="truncate text-xs text-muted-foreground">{o.hint}</span>}
                    </span>
                    <Check className={cn("size-3.5", o.value === value ? "opacity-100" : "opacity-0")} />
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {hidden > 0 && <p className="px-3 py-2 text-xs text-muted-foreground">{hidden} more: keep typing</p>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
