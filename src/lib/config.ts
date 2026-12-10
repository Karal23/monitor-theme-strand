// Site-wide settings: declared once in theme.json, saved by the operator in the
// panel, read here. The hub stores only what was changed, so defaults come from
// the manifest; a saved value that no longer fits the declaration (left by an
// older version of this theme) counts as unsaved. Any failure renders defaults.
import manifest from "../../theme.json"
import { api } from "./api.ts"

type Field = { key: string; type: string; default: unknown; options?: { value: string }[]; min?: number; max?: number }

function fits(f: Field, v: unknown): boolean {
  switch (f.type) {
    case "boolean":
      return typeof v === "boolean"
    case "number":
      return typeof v === "number" && Number.isFinite(v) && v >= (f.min ?? -Infinity) && v <= (f.max ?? Infinity)
    case "select":
      return !!f.options?.some((o) => o.value === v)
    default:
      return typeof v === "string"
  }
}

export type Config = {
  notice: string
  weather: "auto" | "rain" | "clear"
  ambient: boolean
  show_map: boolean
  show_record: boolean
  show_price: boolean
}

const fields = (manifest.config as Field[]).filter((f) => f.type !== "title")
const pick = (saved: Record<string, unknown>) =>
  Object.fromEntries(fields.map((f) => [f.key, fits(f, saved[f.key]) ? saved[f.key] : f.default])) as Config

export const defaults: Config = pick({})

export function loadConfig(): Promise<Config> {
  return api<Record<string, unknown>>(`/themes/${manifest.short}/config`).then((saved) => pick(saved ?? {})).catch(() => defaults)
}
