// The record chapter's arithmetic: a node's history read as presence (how much
// of each stretch it reported for), its outages, and the mean latency per probe.
// Pure, so record.test.ts runs it under plain Node.
import type { History } from "../types.ts"

export type Tick = { ts: number; step: number; expect: number; miss: number; level: "none" | "good" | "warn" | "crit" }
export type Outage = { from: number; to: number; miss: number }
export type Digest = {
  ticks: Tick[]; step: number; t1: number; up: number | null; outs: Outage[]; ping: Record<string, number>; loss: Record<string, number>
  /** When the node began reporting, estimated; the window's start when it was already reporting then. */
  first: number | null
}

const RANK = { none: 0, good: 1, warn: 2, crit: 3 } as const
/**
 * A minute or two short of a long bucket is its edge, not an outage; in short
 * buckets a whole missing minute is one.
 */
const classify = (expect: number, miss: number): Tick["level"] =>
  miss <= Math.max(expect * 0.005, Math.min(2, expect * 0.1)) ? "good" : miss <= expect * 0.1 ? "warn" : "crit"

/**
 * `minutes` is how many minutes of a bucket the hub holds reports for, against
 * the `step / 60` it spans. An agent reporting less often than once a minute
 * fills proportionally fewer, so a node is measured against its own pace: the
 * best coverage it reached over any stretch of ten minutes or more. Where that
 * pace is slower than the buckets (an agent reporting every five minutes, in
 * one-minute buckets), buckets are judged in groups as long as its interval.
 *
 * The bucket still in progress expects only the minutes already over, less the
 * one running, which the hub may not have written yet.
 *
 * `darkSince`: when the node is offline now, its last report. A node dark since
 * before the window opened has no rows at all, and every bucket is a gap rather
 * than "not yet on record".
 */
export function digest(d: History, hours: number, now: number, darkSince: number | null = null): Digest {
  const step = d.step || 60
  const full = step / 60
  const t0 = Math.floor((now - hours * 3600) / step) * step
  const rows = d.metrics || []
  const got = new Map(rows.map((r) => [r.ts, r.minutes ?? full]))
  const buckets: number[] = []
  for (let ts = t0; ts < now; ts += step) buckets.push(ts)

  // Its pace: the best coverage over any run of complete buckets spanning ten
  // minutes, between its first and last report -- time after it went dark says
  // nothing about how often it reports.
  const run = Math.max(1, Math.ceil(600 / step))
  const reported = rows.filter((r) => (r.minutes ?? full) > 0).map((r) => r.ts)
  const lo = Math.min(...reported), hi = Math.max(...reported)
  const done = buckets.filter((ts) => ts + step <= now && ts >= lo && ts <= hi)
  let best = 0
  for (let i = 0; i + run <= done.length; i++) {
    let have = 0
    for (let j = i; j < i + run; j++) have += got.get(done[j]) ?? 0
    best = Math.max(best, have / (run * full))
  }
  if (!best) for (const ts of done) best = Math.max(best, (got.get(ts) ?? 0) / full) // under ten minutes on record
  best = Math.min(1, best || 1)

  // per bucket: what it reported, and what it would have at that pace
  let seen = darkSince != null && darkSince > 0 && darkSince < t0
  let first: number | null = seen ? t0 : null
  const raw = buckets.map((ts) => {
    const have = got.get(ts) ?? 0
    const start = !seen && have > 0
    // It reported from somewhere inside this bucket to its end, at its own pace;
    // in the window's first bucket it may well be older.
    if (start) first = ts === t0 ? t0 : Math.max(ts, Math.min(ts + step, now) - (have / best) * 60)
    if (have) seen = true
    const minutes = ts + step > now ? Math.max(0, Math.min(full, Math.floor((now - ts) / 60)) - 1) : full
    return { ts, have, seen, start, minutes }
  })

  // grouped to the agent's own interval where it reports less often than a bucket
  const per = best < 0.95 ? Math.min(raw.length || 1, Math.ceil(1 / best)) : 1
  const ticks: Tick[] = []
  for (let i = 0; i < raw.length; i += per) {
    const part = raw.slice(i, i + per)
    const reported = part.reduce((s, b) => s + b.have, 0)
    // where it began, only what it reported counts; elsewhere, its pace over the buckets since
    const expect = part.some((b) => b.start) ? reported : part.reduce((s, b) => s + (b.seen ? b.minutes * best : 0), 0)
    const miss = Math.max(0, expect - reported)
    const anySeen = part.some((b) => b.seen)
    const prev = ticks[ticks.length - 1]?.level
    // nothing due yet (a bucket just begun): it reads as the one before
    const level = !anySeen ? "none" : expect <= 0 ? (prev && prev !== "none" ? prev : "good") : classify(expect, miss)
    ticks.push({ ts: part[0].ts, step: step * part.length, expect, miss, level })
  }

  let have = 0, want = 0
  const outs: Outage[] = []
  let gap: Outage | null = null
  for (const k of ticks) {
    if (k.level !== "none") {
      want += k.expect
      have += k.expect - k.miss
    }
    if (k.level === "warn" || k.level === "crit") {
      if (!gap) outs.push((gap = { from: k.ts, to: 0, miss: 0 }))
      gap.to = k.ts + k.step
      gap.miss += k.miss
    } else gap = null
  }
  const lat: Record<string, number[]> = {}
  for (const p of d.ping || []) if (p.latency != null) (lat[p.task_id] ??= []).push(p.latency)
  const ping: Record<string, number> = {}
  for (const [id, vs] of Object.entries(lat)) ping[id] = vs.reduce((a, b) => a + b, 0) / vs.length
  return { ticks, step, t1: now, up: want ? have / want : null, outs, ping, loss: d.loss || {}, first }
}

/**
 * Ticks merged into at most `n` marks, for a column too narrow to show each one.
 * A mark takes the worst state among its ticks, so a short outage is never
 * averaged away; its minutes add up for the tooltip.
 */
export function group(ticks: Tick[], n: number): Tick[] {
  if (n >= ticks.length) return ticks
  const out: Tick[] = []
  for (let g = 0; g < n; g++) {
    const part = ticks.slice(Math.floor((g * ticks.length) / n), Math.floor(((g + 1) * ticks.length) / n))
    if (!part.length) continue
    const seen = part.filter((k) => k.level !== "none")
    const level = part.reduce<Tick["level"]>((w, k) => (RANK[k.level] > RANK[w] ? k.level : w), "none")
    out.push({
      ts: part[0].ts, step: part.reduce((s, k) => s + k.step, 0), level,
      expect: seen.reduce((s, k) => s + k.expect, 0), miss: seen.reduce((s, k) => s + k.miss, 0),
    })
  }
  return out
}

/** The middle value, ignoring nodes without one. */
export function median(vs: (number | null | undefined)[]): number | null {
  const a = vs.filter((v): v is number => v != null).sort((x, y) => x - y)
  return a.length ? a[Math.floor(a.length / 2)] : null
}
