import type { History } from "../types.ts"
import { digest, group, median } from "./record.ts"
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

// One-minute buckets (a one-hour window): a node dark for the last half hour is dark there.
{
  const step = 60
  const t0 = now - H
  const rows = []
  for (let ts = t0; ts < now - 30 * 60; ts += step) rows.push(row(ts, 1))
  const d = digest(hist(step, rows), 1, now, now - 30 * 60)
  eq(d.ticks.slice(0, 30).every((k) => k.level === "good"), true, "reporting minutes are good")
  eq(d.ticks.slice(30, 59).every((k) => k.level === "crit"), true, "a whole missing minute is an outage")
  eq(d.outs.length, 1, "one outage")
}

// Two minutes on record, then dark: its pace is a report a minute, not one in five.
{
  const step = 60
  const t0 = now - H
  const d = digest(hist(step, [row(t0 + 10 * 60, 1), row(t0 + 11 * 60, 1)]), 1, now, t0 + 11 * 60)
  eq(d.ticks.length, 60, "not grouped as if it reported slowly")
  eq(Math.round((d.up ?? 0) * 100), 4, "present two minutes of fifty")
}

// The minute still running may not be written yet: it is not counted missing.
{
  const step = 60
  const t = now + 30 // half a minute into the hour
  const rows = []
  for (let ts = now - H; ts < now; ts += step) rows.push(row(ts, 1)) // nothing yet for the running minute
  const d = digest(hist(step, rows), 1, t)
  eq(d.ticks[d.ticks.length - 1].level, "good", "the running minute is not an outage")
  eq(d.up, 1, "and not held against it")
}

// An agent reporting every five minutes, in one-minute buckets: judged over its own pace.
{
  const step = 60
  const t0 = now - H
  const rows = []
  for (let ts = t0; ts < now; ts += 300) rows.push(row(ts, 1))
  const d = digest(hist(step, rows), 1, now)
  eq(d.ticks.every((k) => k.level === "good"), true, "every five-minute stretch is present")
  eq(d.ticks.length, 12, "marked in stretches of its interval")
  eq(d.up, 1, "fully present")
}

// When a node began: from its first bucket's minutes, or the window's start if it was there already.
{
  const step = H
  const t0 = Math.floor((now - 6 * H) / step) * step
  eq(digest(hist(step, [row(t0 + 4 * H, 20), row(t0 + 5 * H, 60)]), 6, now).first, t0 + 5 * H - 20 * 60, "started 20 minutes before its first bucket ended")
  eq(digest(hist(step, [row(t0, 60), row(t0 + H, 60)]), 6, now).first, t0, "reporting since before the window")
  eq(digest(hist(step, []), 6, now, now - 10 * H).first, t0, "dark since before the window: older than it")
  eq(digest(hist(step, []), 6, now).first, null, "never reported")
  const live = now + 10 * 60 // ten minutes into the hour, reporting for the last seven
  eq(digest(hist(step, [row(now, 7)]), 3, live).first, live - 7 * 60, "started inside the bucket still in progress")
}

// Merged marks keep the worst state and add up their minutes.
{
  const k = (level: "none" | "good" | "warn" | "crit", miss = 0) => ({ ts: 0, step: 60, expect: level === "none" ? 0 : 60, miss, level })
  const g = group([k("none"), k("good"), k("good"), k("crit", 50), k("good"), k("good")], 3)
  eq(g.map((m) => m.level), ["good", "crit", "good"], "the worst state in each mark")
  eq(g[1].miss, 50, "its minutes")
  eq(g[0].expect, 60, "never-seen ticks add nothing")
  eq(group([k("good")], 5).length, 1, "never more marks than ticks")
}

eq(median([3, null, 1, 2, undefined]), 2, "median skips the missing")
eq(median([]), null, "median of nothing")

done("record")
