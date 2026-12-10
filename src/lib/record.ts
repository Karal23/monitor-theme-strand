// The record chapter's arithmetic: a node's history read as presence (how much
// of each stretch it reported for), its outages, and the mean latency per probe.
// Pure, so record.test.ts runs it under plain Node.
import type { History } from "../types.ts"

export type Tick = { ts: number; step: number; expect: number; miss: number; level: "none" | "good" | "warn" | "crit" }
export type Outage = { from: number; to: number; miss: number }
export type Digest = { ticks: Tick[]; step: number; t1: number; up: number | null; outs: Outage[]; ping: Record<string, number>; loss: Record<string, number> }

/**
 * `minutes` is how many minutes of a bucket the hub holds reports for, against
 * the `step / 60` it spans. An agent reporting less often than once a minute
 * fills proportionally fewer, so a node is measured against its own best
 * complete bucket rather than against `step / 60`. The last bucket is still in
 * progress and expects only the minutes elapsed.
 *
 * `darkSince`: when the node is offline now, its last report; a node dark since
 * before the window opened has no rows at all, and every bucket is a gap rather
 * than "not yet on record".
 */
export function digest(d: History, hours: number, now: number, darkSince: number | null = null): Digest {
  const step = d.step || 60
  const full = step / 60
  const t0 = Math.floor((now - hours * 3600) / step) * step
  const rows = d.metrics || []
  const got = new Map(rows.map((r) => [r.ts, r.minutes ?? full]))
  let best = 0
  for (const r of rows) if (r.ts + step <= now) best = Math.max(best, (r.minutes ?? full) / full)
  best = Math.min(1, best || 1)
  let seen = darkSince != null && darkSince > 0 && darkSince < t0
  const ticks: Tick[] = []
  for (let ts = t0; ts < now; ts += step) {
    const have = got.get(ts) ?? 0
    // The bucket a node first reports in: it began somewhere inside it, and the
    // time before is not time it was missing. Only what it reported counts.
    const start = !seen && have > 0
    if (have) seen = true
    const expect = start ? have : Math.max(1, Math.min(full, Math.floor((now - ts) / 60))) * best
    const miss = seen ? Math.max(0, expect - have) : 0
    // A minute or two short is the edge of a bucket, not an outage.
    const level = !seen ? "none" : miss <= Math.max(2, expect * 0.005) ? "good" : miss <= expect * 0.1 ? "warn" : "crit"
    ticks.push({ ts, step, expect, miss, level })
  }
  let have = 0, want = 0
  const outs: Outage[] = []
  let run: Outage | null = null
  for (const k of ticks) {
    if (k.level !== "none") {
      want += k.expect
      have += k.expect - k.miss
    }
    if (k.level === "warn" || k.level === "crit") {
      if (!run) outs.push((run = { from: k.ts, to: 0, miss: 0 }))
      run.to = k.ts + k.step
      run.miss += k.miss
    } else run = null
  }
  const lat: Record<string, number[]> = {}
  for (const p of d.ping || []) if (p.latency != null) (lat[p.task_id] ??= []).push(p.latency)
  const ping: Record<string, number> = {}
  for (const [id, vs] of Object.entries(lat)) ping[id] = vs.reduce((a, b) => a + b, 0) / vs.length
  return { ticks, step, t1: now, up: want ? have / want : null, outs, ping, loss: d.loss || {} }
}

/** The middle value, ignoring nodes without one. */
export function median(vs: (number | null | undefined)[]): number | null {
  const a = vs.filter((v): v is number => v != null).sort((x, y) => x - y)
  return a.length ? a[Math.floor(a.length / 2)] : null
}
