// A node as the hub sends it, settled once: keys an older hub lacks get their
// defined fallbacks, and a malformed report loses its metrics rather than taking
// the page down. Then the three things every chapter asks of a node: how it is,
// why, and in a word.
import type { Metrics, Node } from "../types.ts"
import { ago, pct } from "./format.ts"
import { T } from "./i18n.ts"

const METRIC_KEYS = ["uptime", "cpu", "mem_total", "mem_used", "swap_total", "swap_used", "disk_total", "disk_used",
  "net_rx", "net_tx", "tcp", "udp", "procs"] as const
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0

function validMetrics(m: unknown): m is Metrics {
  if (!m || typeof m !== "object") return false
  const r = m as Record<string, unknown>
  return METRIC_KEYS.every((k) => num(r[k])) && Array.isArray(r.load) && r.load.length === 3 && r.load.every(num)
}

/** Whole days from today to a YYYY-MM-DD date on the browser's calendar: for hubs before expires_in. */
export function daysUntil(date: string | null | undefined, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "")
  if (!m) return null
  const end = Date.UTC(+m[1], +m[2] - 1, +m[3])
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((end - today) / 86400e3)
}

export function normalize(raw: Record<string, any>, nowSec = Date.now() / 1000): Node {
  const n = raw as Node & Record<string, any>
  const s = (v: unknown) => (typeof v === "string" ? v : "")
  const z = (v: unknown) => (num(v) ? (v as number) : 0)
  return {
    ...n,
    name: s(n.name) || `#${n.id}`,
    country: s(n.country).toUpperCase(),
    group: s(n.group),
    public_remark: s(n.public_remark),
    os: s(n.os), kernel: s(n.kernel), arch: s(n.arch), virt: s(n.virt), cpu_name: s(n.cpu_name), agent_version: s(n.agent_version),
    metrics: validMetrics(n.metrics) ? n.metrics : null,
    // null means never seen, a missing key means a hub before 1.3.3
    last_seen_ago: n.last_seen_ago !== undefined ? n.last_seen_ago : n.last_seen > 0 ? Math.max(0, nowSec - n.last_seen) : null,
    // null means no date, a missing key means a hub before 1.2.1
    expires_in: n.expires_in !== undefined ? n.expires_in : daysUntil(n.expires_at),
    traffic_base: n.traffic_base === 1000 ? 1000 : 1024,
    traffic_limit: z(n.traffic_limit),
    month_rx: z(n.month_rx), month_tx: z(n.month_tx), day_rx: z(n.day_rx), day_tx: z(n.day_tx), total_rx: z(n.total_rx), total_tx: z(n.total_tx),
    month_used: num(n.month_used) ? n.month_used : z(n.month_rx) + z(n.month_tx),
  }
}

export type Level = "ok" | "warn" | "crit" | "idle"

/** Why an online node needs a look, the most pressing first; null when it does not. */
export function concern(n: Node): string | null {
  const m = n.metrics
  if (!n.online || !m) return null
  const d = n.expires_in
  if (d != null && d <= 3) return d < 0 ? T.expired : d === 0 ? T.expiresToday : T.expiresIn(d)
  if (n.traffic_limit > 0 && n.month_used / n.traffic_limit >= 0.9) return T.trafficPct(Math.round(pct(n.month_used, n.traffic_limit)))
  if (m.cpu >= 90) return T.cpuPct(Math.round(m.cpu))
  const mp = pct(m.mem_used, m.mem_total)
  if (mp >= 90) return T.memPct(Math.round(mp))
  const dp = pct(m.disk_used, m.disk_total)
  if (dp >= 92) return T.diskPct(Math.round(dp))
  return null
}

/** Whether `concern` names the node's plan running out (it comes before anything else). */
export const expiryFirst = (n: Node) => n.online && !!n.metrics && n.expires_in != null && n.expires_in <= 3

/**
 * crit: lost, having reported before. idle: not reporting yet -- connected and
 * awaiting its first report, or added in the panel with no agent installed; a
 * node that was never up is not an outage. warn: something in `concern`.
 */
export function level(n: Node): Level {
  if (!n.online) return n.last_seen_ago == null ? "idle" : "crit"
  if (!n.metrics) return "idle"
  return concern(n) ? "warn" : "ok"
}

/** The state in a word or two, for the corner of a card. */
export function stateWord(n: Node): string {
  if (!n.online) return n.last_seen_ago != null ? T.offlineFor(ago(n.last_seen_ago)) : T.notConnected
  return n.metrics ? concern(n) ?? T.online : T.awaiting
}

/** Groups in the order of the first node carrying each: the operator's node order decides. */
export const groupsOf = (nodes: Node[]) => [...new Set(nodes.map((n) => n.group).filter(Boolean))]
