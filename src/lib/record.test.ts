import type { History } from "../types.ts"
import { digest, median } from "./record.ts"
import { done, eq } from "./test.ts"

const H = 3600
const now = 16_667 * 3600 // on the hour, so a window of N hours is N buckets
const row = (ts: number, minutes: number) => ({ ts, minutes, cpu: 0, mem_used: 0, net_rx: 0, net_tx: 0 })
function hist(step: number, rows: ReturnType<typeof row>[], ping: History["ping"] = [], loss = {}): History {
  return { step, metrics: rows, ping, probes: {}, loss }
}

// A day in hour buckets, every minute reported: all good, 100%.
{
  const step = H
  const t0 = Math.floor((now - 24 * H) / step) * step
  const rows = []
  for (let ts = t0; ts < now; ts += step) rows.push(row(ts, Math.min(60, Math.floor((now - ts) / 60))))
  const d = digest(hist(step, rows), 24, now)
  eq(d.ticks.length, 24, "a tick per bucket")
  eq(d.ticks.every((k) => k.level === "good"), true, "every bucket full")
  eq(d.up, 1, "full presence")
  eq(d.outs, [], "no outages")
}

// The bucket in progress expects only the minutes elapsed: 20 of 20 is full.
{
  const step = H
  const t = now + 20 * 60 // twenty minutes into the hour
  const t0 = Math.floor((t - 2 * H) / step) * step
  const rows = [row(t0, 60), row(t0 + H, 60), row(t0 + 2 * H, 20)]
  const d = digest(hist(step, rows), 2, t)
  eq(d.ticks[d.ticks.length - 1].level, "good", "a partial last bucket is not an outage")
}

// An agent reporting every five minutes fills a fifth of each bucket; that is its full.
{
  const step = H
  const t0 = Math.floor((now - 6 * H) / step) * step
  const rows = []
  for (let ts = t0; ts < now; ts += step) rows.push(row(ts, Math.min(12, Math.floor((now - ts) / 300))))
  const d = digest(hist(step, rows), 6, now)
  eq(d.ticks.every((k) => k.level === "good"), true, "slow reporting is not missing")
  eq(d.up, 1, "and counts as present")
}

// Half of one hour missing: a crit tick, one outage of 30 minutes, uptime below 1.
{
  const step = H
  const t0 = Math.floor((now - 6 * H) / step) * step
  const rows = []
  for (let ts = t0; ts < now; ts += step) rows.push(row(ts, ts === t0 + 2 * H ? 30 : 60))
  const d = digest(hist(step, rows), 6, now)
  eq(d.ticks.map((k) => k.level), ["good", "good", "crit", "good", "good", "good"], "the gap is marked")
  eq(d.outs.map((o) => [o.from - t0, o.miss]), [[2 * H, 30]], "one outage, 30 minutes")
  eq(Math.round((d.up ?? 0) * 1e4) / 1e4, Math.round((1 - 30 / 360) * 1e4) / 1e4, "uptime counts the minutes")
}

// Two minutes short of an hour is the edge of a bucket, not an outage.
{
  const step = H
  const t0 = Math.floor((now - 2 * H) / step) * step
  const d = digest(hist(step, [row(t0, 58), row(t0 + H, 60)]), 2, now)
  eq(d.ticks.map((k) => k.level), ["good", "good"], "small shortfalls are tolerated")
}

// Adjacent short buckets are one outage.
{
  const step = H
  const t0 = Math.floor((now - 4 * H) / step) * step
  const d = digest(hist(step, [row(t0, 60), row(t0 + H, 10), row(t0 + 2 * H, 20), row(t0 + 3 * H, 60)]), 4, now)
  eq(d.outs.length, 1, "a run of gaps is one outage")
  eq(d.outs[0].miss, 90, "its minutes add up")
}

// A node created partway through: the time before it existed is not an outage.
{
  const step = H
  const t0 = Math.floor((now - 4 * H) / step) * step
  const d = digest(hist(step, [row(t0 + 2 * H, 60), row(t0 + 3 * H, 60)]), 4, now)
  eq(d.ticks.map((k) => k.level), ["none", "none", "good", "good"], "before its first report: no record")
  eq(d.up, 1, "and not counted against it")
}

// Added three minutes before the end of a long bucket: present for all of its short life.
{
  const step = 12 * H
  const t = now + 150 * 60 // two and a half hours into a twelve-hour bucket
  const t0 = Math.floor((t - 24 * H) / step) * step
  const d = digest(hist(step, [row(t0 + 2 * step, 3)]), 24, t)
  eq(d.ticks.map((k) => k.level), ["none", "none", "good"], "a new node's first bucket is not an outage")
  eq(d.up, 1, "and it is fully present")
  eq(d.outs, [], "no outage logged")
}

// Offline since before the window: no rows, and every bucket is a gap.
{
  const step = H
  const d = digest(hist(step, []), 3, now, now - 10 * H)
  eq(d.ticks.every((k) => k.level === "crit"), true, "dark throughout")
  eq(d.up, 0, "no presence")
}

// A node never seen: nothing on record, no uptime.
eq(digest(hist(H, []), 3, now).up, null, "never reported")

// Latency is averaged per probe over answered rows only; the hub's loss passes through.
{
  const step = H
  const t0 = Math.floor((now - 2 * H) / step) * step
  const d = digest(hist(step, [row(t0, 60), row(t0 + H, 60)], [
    { ts: t0, task_id: 1, latency: 40 }, { ts: t0 + H, task_id: 1, latency: 60 },
    { ts: t0, task_id: 2, latency: null, loss: 100 }, { ts: t0 + H, task_id: 2, latency: 80 },
  ], { 2: 50 }), 2, now)
  eq(d.ping, { 1: 50, 2: 80 }, "mean per probe, unanswered skipped")
  eq(d.loss, { 2: 50 }, "window loss as the hub gives it")
}

eq(median([3, null, 1, 2, undefined]), 2, "median skips the missing")
eq(median([]), null, "median of nothing")

done("record")
