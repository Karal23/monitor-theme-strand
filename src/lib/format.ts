// Every figure on the page passes through here. Pure functions only, so that
// format.test.ts can run them under plain Node. Spans of time and billing
// periods are written in the page's language.
import { lang } from "./i18n.ts"

const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"]

/** A size as [figure, unit]: at most three digits before the point, more places for smaller figures. */
export function size(n: number, base: number = 1024): [string, string] {
  if (!Number.isFinite(n) || n < 0) return ["—", ""]
  let i = 0
  while (n >= 1000 && i < UNITS.length - 1) {
    n /= base
    i++
  }
  return [n.toFixed(i === 0 || n >= 100 ? 0 : n >= 10 ? 1 : 2), UNITS[i]]
}

export const bytes = (n: number, base?: number) => size(n, base).join(" ").trim()
export const rate = (n: number) => {
  const [v, u] = size(n)
  return u ? `${v} ${u}/s` : v
}
/** The figure in full and the unit small: for the thin display numerals. */
export const bytesH = (n: number, base?: number) => {
  const [v, u] = size(n, base)
  return u ? `${v}<em>${u}</em>` : v
}
export const rateH = (n: number) => {
  const [v, u] = size(n)
  return u ? `${v}<em>${u}/s</em>` : v
}

export const pct = (used: number, total: number) => (total > 0 ? (100 * used) / total : 0)

// Units of time: tight in English (5h), spaced in Chinese (5 小时), as each is set.
const UNIT = {
  en: { s: "s", m: "m", mAgo: "m", min: " min", h: "h", d: "d" },
  zh: { s: " 秒", m: " 分", mAgo: " 分钟", min: " 分钟", h: " 小时", d: " 天" },
}

/** How long ago, in the largest unit that reads naturally: 40s, 12m, 5h, 3d. */
export function ago(s: number | null): string {
  if (s == null) return "—"
  const u = UNIT[lang()]
  if (s < 90) return `${Math.round(s)}${u.s}`
  if (s < 5400) return `${Math.round(s / 60)}${u.mAgo}`
  if (s < 172800) return `${Math.round(s / 3600)}${u.h}`
  return `${Math.round(s / 86400)}${u.d}`
}

/** A span of minutes: 40 min, 2h 10m, 3d 4h. */
export function dur(min: number): string {
  const u = UNIT[lang()]
  min = Math.round(min)
  if (min < 60) return `${min}${u.min}`
  if (min < 1440) return `${Math.floor(min / 60)}${u.h}${min % 60 ? ` ${min % 60}${u.m}` : ""}`
  return `${Math.floor(min / 1440)}${u.d} ${Math.floor((min % 1440) / 60)}${u.h}`
}

export function uptime(s: number): string {
  const u = UNIT[lang()]
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return d ? `${d}${u.d} ${h}${u.h}` : h ? `${h}${u.h} ${m}${u.m}` : `${m}${u.m}`
}

// The locale is fixed so the figure does not vary with the visitor's language,
// and so US$, HK$ and JP¥ never read as the yuan's bare ¥. Fractions stop at two
// places, the precision a price is entered in. One formatter per currency.
const MONEY = new Map<string, Intl.NumberFormat>()
export function money(amount: number, currency: string): string {
  try {
    let f = MONEY.get(currency)
    if (!f) {
      f = new Intl.NumberFormat("zh-CN", { style: "currency", currency, maximumFractionDigits: 2 })
      MONEY.set(currency, f)
    }
    return f.format(amount)
  } catch {
    // Hubs before 1.3.1 stored the code unchecked.
    return `${currency} ${amount.toFixed(2)}`.trim()
  }
}

const NAMED: Record<string, number> = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12, biennial: 24, triennial: 36 }

/** Months in a billing cycle: 0 for once, NaN for anything unknown. */
export function months(cycle: string): number {
  if (cycle === "once") return 0
  return NAMED[cycle] ?? Number(/^(\d+)m$/.exec(cycle)?.[1])
}

const PER = {
  en: { once: " once", mo: "/mo", yr: "/yr", mos: (m: number) => `/${m}mo`, yrs: (y: number) => `/${y}yr` },
  zh: { once: " 一次性", mo: "/月", yr: "/年", mos: (m: number) => `/${m} 个月`, yrs: (y: number) => `/${y} 年` },
}

/** The price as a plan reads: ¥29.90/mo, US$49.99/yr, US$120.00 once; empty when unpriced. */
export function price(amount: number, currency: string, cycle: string): string {
  if (!(amount > 0)) return ""
  const m = months(cycle), p = PER[lang()]
  const per = m === 0 ? p.once : !m ? "" : m === 1 ? p.mo : m === 12 ? p.yr : m % 12 ? p.mos(m) : p.yrs(m / 12)
  return `${money(amount, currency)}${per}`
}

export const pad = (v: number) => String(v).padStart(2, "0")
export const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const mmdd = (ms: number) => {
  const d = new Date(ms)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * The window buttons for a hub keeping `days` of history: whole steps below the
 * retention, then the retention itself. A step within a quarter of it is dropped,
 * so 90 and 92 days never stand side by side.
 */
export function windows(days: number, steps: number[] = [1, 6, 24, 168, 720, 2160]): [number, string][] {
  const whole = Math.max(1, Math.floor(days)) * 24
  return [...steps.filter((h) => h * 1.25 <= whole), whole].map((h) => [h, h < 48 ? `${h}H` : `${Math.round(h / 24)}D`])
}
