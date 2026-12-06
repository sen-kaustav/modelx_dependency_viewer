import type { Value } from "./types"

const locale = "en-GB"

const fixed = (v: number, digits: number) => {
  const tidy = Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v // never show "-0.00"
  return tidy.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** A single value shown on its own. */
export function format(v: Value | undefined): string {
  if (v === null || v === undefined) return "–"
  if (typeof v !== "number") return String(v)
  if (Number.isInteger(v)) return v.toLocaleString(locale)
  const size = Math.abs(v)
  if (size >= 100) return fixed(v, 2)
  if (size !== 0 && size < 1e-4) return v.toExponential(3)
  return v.toLocaleString(locale, { maximumFractionDigits: size >= 1 ? 4 : 6 })
}
