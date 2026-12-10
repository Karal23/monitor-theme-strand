// III. The record: for each node, its presence over the window as a row of
// marks, its uptime, and the mean latency and loss per probe; below (or beside,
// on a wide screen), a log of what happened. One history request per node,
// made when the chapter comes into view or the window changes, carries both
// presence and probes.
import { $, K, clamp, esc, html } from "../lib/dom.ts"
import { history as readHistory } from "../lib/history.ts"
import { dur, hhmm, mmdd } from "../lib/format.ts"
import { level } from "../lib/nodes.ts"
import { digest, group, median, type Digest, type Tick } from "../lib/record.ts"
import { S, hubNow } from "../state.ts"
import type { History, Node } from "../types.ts"
import { openNode } from "./dossier.ts"

const R = {
  rows: $(".rec-rows"), head: $(".rec-head"), trail: $(".trail"), tip: $(".rec-tip"), ranges: $(".rec-ranges"), table: $(".rec-table"),
  hours: 0,
  /** Follow the widest window as the fleet's record grows, until a narrower one is chosen. */
  follow: true,
  /** When the fleet's first node began reporting, as far as the record shows. */
  start: null as number | null,
  data: new Map<number, Digest>(),
  /** The marks drawn per node: the ticks, merged where the column is narrow. */
  shown: new Map<number, Tick[]>(),
  probes: [] as { id: string; name: string }[],
  loaded: false, busy: false, visible: false, sig: "", enabled: true,
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const label = (h: number) => (h < 48 ? `${h}H` : `${Math.round(h / 24)}D`)
const spanWords = (h: number) => (h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.round(h / 24)} days`)
/** Probe columns past this many become one Latency column; each is in the node's own panel. */
const MAX_PROBE_COLUMNS = 4

/**
 * A day, a week and a month, capped by what the hub keeps (and at 90 days,
 * past which sixty marks say little) and by how long the fleet has been
 * reporting: a hub set up this afternoon offers its afternoon, not thirty days
 * of which twenty-nine and a half are empty.
 */
function recWindows(): [number, string][] {
  const keep = Math.min(S.days, 90) * 24
  const age = R.start == null ? keep : Math.ceil(((hubNow() - R.start) / 3600) * 1.04 + 0.01)
  const whole = clamp(age, 1, keep)
  return [...[24, 168, 720].filter((h) => h * 1.25 <= whole), whole].map((h) => [h, label(h)])
}

export async function loadRecord(refine = 0) {
  if (!R.enabled || R.busy || !S.ready) return
  R.busy = true
  const ws = recWindows()
  if (R.follow || !ws.some(([h]) => h === R.hours)) R.hours = ws[ws.length - 1][0]
  const hours = R.hours, out = new Map<number, Digest>()
  const reads = new Map<number, History>()
  if (R.loaded) R.rows.classList.add("loading")
  // One read per node, at the lowest priority: an opened node goes first, and
  // the page never holds more of the hub's history slots than lib/history allows.
  await Promise.all(S.nodes.map((n) => readHistory(n.id, hours, 60, { fresh: true }).then((e) => { reads.set(n.id, e.data) }, () => { /* the row stays empty */ })))
  const names = new Map<string, string>()
  for (const n of S.nodes) {
    const d = reads.get(n.id)
    if (!d) continue
    out.set(n.id, digest(d, hours, hubNow(), !n.online ? n.last_seen : null))
    // probes in the order the hub lists their records: the panel's order
    for (const p of d.ping || []) if (!names.has(String(p.task_id))) names.set(String(p.task_id), d.probes?.[p.task_id] ?? `#${p.task_id}`)
  }
  R.busy = false
  if (hours !== R.hours) return loadRecord() // the window changed while loading
  const firsts = [...out.values()].map((d) => d.first).filter((t): t is number => t != null)
  if (firsts.length) R.start = Math.min(R.start ?? Infinity, ...firsts)
  // The window reached back past the fleet's first record: read again over the
  // time it has actually been reporting, at the finer step that allows.
  if (R.follow && refine < 2 && recWindows().at(-1)![0] < hours) return loadRecord(refine + 1)
  R.data = out
  R.probes = [...names].map(([id, name]) => ({ id, name }))
  R.loaded = true
  R.sig = ""
  R.rows.classList.remove("loading")
  renderRecord()
}

type LogEvent = { t: number; n: Node; kind: "lost" | "dark" | "expiry" | "expired"; what: string; approx?: boolean; stamp?: [string, string]; more: number }

/** What happened: nodes dark now, stretches without reports, plans running out. */
function events(): LogEvent[] {
  const ev: Omit<LogEvent, "more">[] = []
  const now = Date.now() / 1000
  for (const n of S.nodes) {
    const r = R.data.get(n.id)
    const lost = !n.online && n.last_seen > 0
    for (const o of r?.outs ?? []) {
      if (lost && o.to >= r!.t1) continue // still going: logged once below, at the exact moment
      ev.push({ t: o.from, approx: r!.step >= 3600, n, kind: "dark", what: `${dur(o.miss)} without reports` })
    }
    if (lost) ev.push({ t: now - (n.last_seen_ago ?? 0), n, kind: "lost", what: `Lost contact · dark for ${dur((n.last_seen_ago ?? 0) / 60)}` })
    // Expiry on the hub's calendar (expires_in), never this browser's: a visitor
    // in another time zone would otherwise see it a day off.
    const d = n.expires_in
    if (d != null && d <= 7 && d >= -Math.ceil(R.hours / 24)) {
      ev.push({
        t: now + d * 86400, n, kind: d < 0 ? "expired" : "expiry",
        stamp: [String(n.expires_at ?? "").slice(5) || "—", d === 0 ? "Today" : d < 0 ? `${-d}d ago` : `In ${d}d`],
        what: d < 0 ? "Plan expired" : d === 0 ? "Plan expires today" : `Plan expires in ${d} days`,
      })
    }
  }
  // The same thing at the same moment is one line: a provider's outage takes several nodes at once.
  const out: LogEvent[] = []
  for (const e of ev.sort((a, b) => b.t - a.t)) {
    const same = out.find((o) => o.kind === e.kind && o.what === e.what && Math.abs(o.t - e.t) < 120)
    if (same) same.more++
    else out.push({ ...e, more: 0 })
  }
  return out
}

const MARK = {
  lost: '<i class="mk tar"></i>',
  dark: '<i class="mk dia" data-level="warn"></i>',
  expiry: '<i class="mk dia" data-level="idle"></i>',
  expired: '<i class="mk dia" data-level="crit"></i>',
}
function trail() {
  const ev = events()
  if (!ev.length) return '<li class="quiet">Nothing to report. Every node kept in touch.</li>'
  const today = new Date().toDateString()
  return ev.slice(0, 12).map((e) => {
    const d = new Date(e.t * 1000)
    const [big, small] = e.stamp ?? [
      e.approx ? mmdd(e.t * 1000) : hhmm(e.t * 1000),
      d.toDateString() === today ? "Today" : e.approx ? DAYS[d.getDay()] : mmdd(e.t * 1000),
    ]
    return `<li data-id="${e.n.id}" data-kind="${e.kind}"><time><b>${big}</b><small>${small}</small></time>${MARK[e.kind]}`
      + `<div><b>${esc(e.n.name)}${e.more ? ` <em>+${e.more}</em>` : ""}</b><small>${esc(e.what)}</small></div></li>`
  }).join("")
}

const pctUp = (u: number | null | undefined) => (u == null ? "—" : u >= 0.99995 ? "100%" : `${(u * 100).toFixed(2)}%`)
const upLevel = (u: number | null | undefined) => (u == null ? "" : u < 0.99 ? "crit" : u < 0.999 ? "warn" : "")
const lossLevel = (l: number) => (l >= 10 ? "crit" : l >= 3 ? "warn" : "")
const mean = (vs: number[]) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null)

/** The latency columns: one per probe, or a single one when there are many. */
function columns() {
  const P = R.probes
  if (P.length <= MAX_PROBE_COLUMNS) {
    return P.map((p) => ({ name: p.name, of: (r?: Digest) => ({ ms: r?.ping[p.id], loss: r?.loss[p.id] ?? 0 }) }))
  }
  return [{
    name: "Latency",
    of: (r?: Digest) => ({
      ms: mean(P.map((p) => r?.ping[p.id]).filter((v): v is number => v != null)) ?? undefined,
      loss: Math.max(0, ...P.map((p) => r?.loss[p.id] ?? 0)),
    }),
  }]
}

function rowsHTML(marks: number) {
  const cols = columns()
  R.shown.clear()
  return S.nodes.map((n) => {
    const r = R.data.get(n.id)
    const ticks = r ? group(r.ticks, marks) : []
    R.shown.set(n.id, ticks)
    const lats = cols.map((c) => {
      const { ms, loss } = c.of(r)
      return `<span class="lat"><i class="lat-n">${esc(c.name)}</i>${ms == null ? "<b>—</b>" : `<b>${Math.round(ms)}<em>ms</em></b>`}`
        + `${loss >= 0.5 ? `<small data-level="${lossLevel(loss)}">${loss.toFixed(1)}% loss</small>` : ""}</span>`
    }).join("")
    return `<div class="rec-row" data-id="${n.id}" tabindex="0"><span class="rec-name"><i class="dia" data-level="${level(n)}"></i><b title="${esc(n.name)}">${esc(n.name)}</b></span>`
      + `<span class="marks">${ticks.map((k, i) => `<i data-i="${i}" data-level="${k.level}"></i>`).join("")}</span>`
      + `<span class="rec-up" data-level="${upLevel(r?.up)}">${pctUp(r?.up)}</span><span class="lats">${lats}</span></div>`
  }).join("")
}

export function renderRecord() {
  if (!R.enabled) return
  html(R.ranges, recWindows().map(([h, l]) => `<button type="button" class="word" data-h="${h}" aria-pressed="${h === R.hours}">${l}</button>`).join(""))
  html(R.trail, trail())
  if (!R.loaded) return
  const cols = columns()
  R.table.style.setProperty("--np", String(Math.max(1, cols.length)))
  R.table.style.setProperty("--lats", `${cols.length * 72}px`)
  // Rows are rebuilt when the nodes, the probes or the width change; between, only each row's state.
  const sig = `${R.hours}|${S.nodes.map((n) => n.id).join()}|${cols.map((c) => c.name).join()}|${R.data.size}|${R.rows.clientWidth}`
  if (sig === R.sig) {
    for (const row of R.rows.children) {
      const n = S.byId.get(Number((row as HTMLElement).dataset.id))
      const dia = row.querySelector<HTMLElement>(".dia")
      if (n && dia) dia.dataset.level = level(n)
    }
    return
  }
  R.sig = sig
  const from = ([...R.data.values()].find((r) => r.ticks.length)?.ticks[0].ts ?? hubNow() - R.hours * 3600) * 1000
  R.head.innerHTML = `<span>Node</span><span class="rec-span"><span>${R.hours < 48 ? hhmm(from) : mmdd(from)}</span><span>Now</span></span><span>Uptime</span>`
    + `<span class="lats">${cols.map((c) => `<span title="${esc(c.name)}">${esc(c.name)}</span>`).join("")}</span>`
  // Laid out with every tick first; where that leaves under 6 px a tick, merged into fewer marks.
  R.rows.innerHTML = rowsHTML(Infinity)
  const w = R.rows.querySelector<HTMLElement>(".marks")?.clientWidth ?? 0
  const most = Math.max(0, ...[...R.data.values()].map((r) => r.ticks.length))
  const fits = Math.max(12, Math.floor(w / 6))
  if (w && fits < most) R.rows.innerHTML = rowsHTML(fits)

  // The fleet in three figures: presence, how many stretches went dark, latency.
  let have = 0, want = 0, outs = 0
  for (const r of R.data.values()) {
    for (const k of r.ticks) if (k.level !== "none") { want += k.expect; have += k.expect - k.miss }
    outs += r.outs.length
  }
  const per = R.probes.map((p) => ({ name: p.name, ms: median([...R.data.values()].map((r) => r.ping[p.id])) }))
  const all = median([...R.data.values()].map((r) => mean(Object.values(r.ping))))
  const figs: [string, string, string?][] = [
    ["Availability", want ? `${pctUp(have / want).replace("%", "")}<small>%</small>` : "—"],
    ["Incidents", String(outs)],
  ]
  if (R.probes.length) {
    figs.push(["Latency · median", all == null ? "—" : `${Math.round(all)}<small>ms</small>`,
      per.map((p) => `<span>${esc(p.name)} <b>${p.ms == null ? "—" : Math.round(p.ms)}</b></span>`).join("")])
  }
  K("rec-figs").innerHTML = figs.map(([t, v, sub]) => `<div><dt>${esc(t)}</dt><dd>${v}${sub ? `<span class="rec-probes">${sub}</span>` : ""}</dd></div>`).join("")
  K("rec-line").textContent = want ? `Nodes reported for ${pctUp(have / want)} of the last ${spanWords(R.hours)}.` : "No record yet."
}

export function initRecord(enabled: boolean) {
  R.enabled = enabled
  R.ranges.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b || Number(b.dataset.h) === R.hours) return
    const ws = recWindows()
    R.hours = Number(b.dataset.h)
    R.follow = R.hours === ws[ws.length - 1][0]
    renderRecord()
    loadRecord()
  })
  const openRow = (e: MouseEvent | KeyboardEvent) => {
    const r = (e.target as Element).closest<HTMLElement>("[data-id]")
    if (r) openNode(Number(r.dataset.id))
  }
  R.rows.addEventListener("click", openRow)
  R.trail.addEventListener("click", openRow)
  R.rows.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openRow(e)
    }
  })
  // Pointing at a mark: that stretch of time, and how much of it was reported.
  R.rows.addEventListener("mouseover", (e) => {
    const i = (e.target as Element).closest<HTMLElement>(".marks i")
    if (!i) return void (R.tip.hidden = true)
    const id = Number(i.closest<HTMLElement>(".rec-row")?.dataset.id)
    const k = R.shown.get(id)?.[Number(i.dataset.i)]
    if (!k) return
    const a = k.ts * 1000, b = Math.min(k.ts + k.step, hubNow()) * 1000
    const sameDay = new Date(a).toDateString() === new Date(b - 1).toDateString()
    const when = `${mmdd(a)} ${hhmm(a)} – ${sameDay ? "" : `${mmdd(b)} `}${hhmm(b)}`
    const what = k.level === "none" ? "No record yet" : `${(100 * (1 - k.miss / k.expect)).toFixed(k.miss ? 1 : 0)}% reported${k.miss >= 1 ? ` · ${dur(k.miss)} missing` : ""}`
    R.tip.innerHTML = `${esc(S.byId.get(id)?.name)}<small>${when}</small><small>${what}</small>`
    R.tip.hidden = false
    const box = R.table.getBoundingClientRect(), r = i.getBoundingClientRect(), tw = R.tip.offsetWidth
    R.tip.style.left = `${clamp(r.left - box.left - tw / 2, 0, box.width - tw)}px`
    R.tip.style.top = `${r.top - box.top - R.tip.offsetHeight - 10}px`
  })
  R.rows.addEventListener("mouseleave", () => { R.tip.hidden = true })
  new IntersectionObserver((es) => {
    R.visible = es[0].isIntersecting
    if (R.visible && !R.loaded) loadRecord()
  }, { rootMargin: "300px 0px" }).observe($("#record"))
  // Kept fresh every ten minutes while in view; between, the pushes update states and the log.
  setInterval(() => { if (R.visible && R.loaded && !document.hidden) loadRecord() }, 600_000)
  let hiddenAt = 0
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (R.loaded && Date.now() - hiddenAt > 180_000) loadRecord()
  })
}

/** The first push arrived: load at once if the chapter is already in view (a page opened at its foot). */
export function recordReady() {
  if (R.visible && !R.loaded) loadRecord()
}
