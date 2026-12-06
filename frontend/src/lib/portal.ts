import { createContext } from "react"

/** Element that popovers are rendered into, so that they keep the widget's styles. */
export const PortalContainer = createContext<HTMLElement | null>(null)
