// Every history read the page makes goes through here.
//
// The hub serves four history reads at a time for all its visitors together,
// and refuses a fifth outright (503) rather than queueing it. So this page
// takes two slots at most, leaving the rest to others; an opened node goes ahead
// of the record chapter's batch; a refusal is retried after a short, growing
// wait; and an answer is kept for a minute, so a node opened again, or a window
// switched back to, draws at once.
import type { History } from "../types.ts"
import { ApiError, api } from "./api.ts"

const SLOTS = 2
const FRESH = 60_000
const KEEP = 80 // answers kept, the oldest dropped first

type Entry = { at: number; data: History }
type Job = { key: string; high: boolean; run: () => void }

const cache = new Map<string, Entry>()
const inflight = new Map<string, Promise<Entry>>()
const queue: Job[] = []
let active = 0

const keyOf = (id: number, hours: number, points: number, series = "") => `${id}|${hours}|${points}|${series}`

function pump() {
  while (active < SLOTS && queue.length) {
    const i = queue.findIndex((j) => j.high)
    const job = queue.splice(i >= 0 ? i : 0, 1)[0]
    active++
    job.run()
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** A refusal means the hub is busy for a moment: 0.25 s, 0.5, 1, 2, 4, then give up. */
async function fetchRetrying(path: string): Promise<History> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api<History>(path)
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 503 || attempt >= 5) throw e
      await wait(250 * 2 ** attempt + Math.random() * 150)
    }
  }
}

/** What is kept for this read, however old: something to draw while a fresh one comes. */
export function cached(id: number, hours: number, points: number, series?: string): Entry | undefined {
  return cache.get(keyOf(id, hours, points, series))
}

/**
 * A node's history over `hours`, at most `points` points. Kept answers under a
 * minute old are returned at once unless `fresh` is asked for; a read already
 * on its way is shared, and moved ahead if it is now wanted urgently.
 */
export function history(id: number, hours: number, points: number, opts: { high?: boolean; fresh?: boolean; series?: string } = {}): Promise<Entry> {
  const key = keyOf(id, hours, points, opts.series)
  const kept = cache.get(key)
  if (kept && !opts.fresh && Date.now() - kept.at < FRESH) return Promise.resolve(kept)
  const pending = inflight.get(key)
  if (pending) {
    if (opts.high) for (const j of queue) if (j.key === key) j.high = true
    return pending
  }
  const path = `/nodes/${id}/metrics?hours=${hours}&points=${points}${opts.series ? `&series=${opts.series}` : ""}`
  const p = new Promise<Entry>((resolve, reject) => {
    // The slot and the in-flight mark are released before the answer is handed
    // out: whoever awaits it may at once ask afresh, and must not be given this read back.
    const release = () => {
      inflight.delete(key)
      active--
      pump()
    }
    queue.push({
      key, high: !!opts.high,
      run: () => fetchRetrying(path).then((data) => {
        const entry = { at: Date.now(), data }
        cache.delete(key)
        cache.set(key, entry)
        if (cache.size > KEEP) cache.delete(cache.keys().next().value as string)
        release()
        resolve(entry)
      }, (e) => {
        release()
        reject(e)
      }),
    })
    pump()
  })
  inflight.set(key, p)
  return p
}
