import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { App } from "@/App"
import { PortalContainer } from "@/lib/portal"
import type { WidgetModel } from "@/lib/types"

function Widget({ model }: { model: WidgetModel }) {
  const [portal, setPortal] = useState<HTMLDivElement | null>(null)
  return (
    <PortalContainer.Provider value={portal}>
      <App model={model} />
      <div ref={setPortal} />
    </PortalContainer.Provider>
  )
}

function render({ model, el }: { model: WidgetModel; el: HTMLElement }) {
  const host = document.createElement("div")
  host.className = "mx-root"
  el.append(host)
  const root = createRoot(host)
  root.render(<StrictMode><Widget model={model} /></StrictMode>)
  return () => { root.unmount(); host.remove() }
}

export default { render }
