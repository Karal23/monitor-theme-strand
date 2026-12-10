// III. The record: for each node, its presence over the window as a row of
// ticks, its uptime, and the mean latency and loss per probe; beside it, a log
// of what happened. One history request per node, made when the chapter comes
// into view or the window changes, carries both presence and probes.
import { $, K, clamp, esc, html } from "../lib/dom.ts"
import { api } from "../lib/api.ts"
import { dur, hhmm, mmdd, windows } from "../lib/format.ts"
import { level } from "../lib/nodes.ts"
import { digest, median, type Digest } from "../lib/record.ts"
import { S, hubNow } from "../state.ts"
import type { History, Node } from "../types.ts"
import { openNode } from "./dossier.ts"

const R = {
  rows: $(".rec-rows"), head: $(".rec-head"), trail: $(".trail"), tip: $(".rec-tip"), ranges: $(".rec-ranges"), table: $(".rec-table"),
  hours: 0, data: new Map<number, Digest>(), probes: [] as { id: string; name: string }[],
  loaded: false, busy: false, visible: false, sig: "", enabled: true,
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const spanWords = (h: number) => (h < 72 ? `${h} hours` : `${Math.round(h / 24)} days`)
// A day, a week and a month, capped by what the hub keeps (and at 90 days, past
// which sixty ticks say little).
const recWindows = () => windows(Math.min(S.days, 90), [24, 168, 720])

export async function loadRecord() {
  if (!R.enabled || R.busy || !S.ready) return
  R.busy = true
  const ws = recWindows()
  if (!ws.some(([h]) => h === R.hours)) R.hours = ws[ws.length - 1][0]
  const hours = R.hours, queue = S.nodes.map((n) => n.id), out = new Map<number, Digest>()
  const names = new Map<string, string>()
  R.rows.classList.add("loading")
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const id = queue.shift() as number
      try {
        const d = await api<History>(`/nodes/${id}/metrics?hours=${hours}&points=60`)
        const n = S.byId.get(id)
        out.set(id, digest(d, hours, hubNow(), n && !n.online ? n.last_seen : null))
        // probes in the order the hub lists their records: the panel's order
        for (const p of d.ping || []) if (!names.has(String(p.task_id))) names.set(String(p.task_id), d.probes?.[p.task_id] ?? `#${p.task_id}`)
      } catch { /* the row stays empty */ }
    }
  }))
  R.busy = false
  if (hours !== R.hours) return loadRecord() // the window changed while loading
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

export function renderRecord() {
  if (!R.enabled) return
  html(R.ranges, recWindows().map(([h, l]) => `<button type="button" class="word" data-h="${h}" aria-pressed="${h === R.hours}">${l}</button>`).join(""))
  html(R.trail, trail())
  if (!R.loaded) return
  const P = R.probes
  R.table.style.setProperty("--np", String(Math.max(1, P.length)))
  R.table.style.setProperty("--lats", `${P.length * 66}px`)
  // Rows are rebuilt when the nodes or probes change; between, only each row's state.
  const sig = `${R.hours}|${S.nodes.map((n) => n.id).join()}|${P.map((p) => p.name).join()}|${R.data.size}`
  if (sig === R.sig) {
    for (const row of R.rows.children) {
      const n = S.byId.get(Number((row as HTMLElement).dataset.id))
      const dia = row.querySelector<HTMLElement>(".dia")
      if (n && dia) dia.dataset.level = level(n)
    }
    return
  }
  R.sig = sig
  const first = (hubNow() - R.hours * 3600) * 1000
  R.head.innerHTML = `<span>Node</span><span class="rec-span"><span>${R.hours < 72 ? hhmm(first) : mmdd(first)}</span><span>Now</span></span><span>Uptime</span>`
    + `<span class="lats">${P.map((p) => `<span>${esc(p.name)}</span>`).join("")}</span>`
  R.rows.innerHTML = S.nodes.map((n) => {
    const r = R.data.get(n.id)
    const marks = r ? r.ticks.map((k, i) => `<i data-i="${i}" data-level="${k.level}"></i>`).join("") : ""
    const lats = P.map((p) => {
      const v = r?.ping[p.id], l = r?.loss[p.id] ?? 0
      return `<span class="lat"><i class="lat-n">${esc(p.name)}</i>${v == null ? "<b>—</b>" : `<b>${Math.round(v)}<em>ms</em></b>`}`
        + `${l >= 0.5 ? `<small data-level="${lossLevel(l)}">${l.toFixed(1)}% loss</small>` : ""}</span>`
    }).join("")
    return `<div class="rec-row" data-id="${n.id}" tabindex="0"><span class="rec-name"><i class="dia" data-level="${level(n)}"></i><b>${esc(n.name)}</b></span>`
      + `<span class="marks">${marks}</span><span class="rec-up" data-level="${upLevel(r?.up)}">${pctUp(r?.up)}</span><span class="lats">${lats}</span></div>`
  }).join("")
  // The fleet: overall presence, how many stretches went dark, each probe's median node.
  let have = 0, want = 0, outs = 0
  for (const r of R.data.values()) {
    for (const k of r.ticks) if (k.level !== "none") { want += k.expect; have += k.expect - k.miss }
    outs += r.outs.length
  }
  const figs: [string, string][] = [
    ["Availability", want ? `${pctUp(have / want).replace("%", "")}<small>%</small>` : "—"],
    ["Incidents", String(outs)],
    ...P.map((p): [string, string] => {
      const m = median([...R.data.values()].map((r) => r.ping[p.id]))
      return [p.name, m == null ? "—" : `${Math.round(m)}<small>ms</small>`]
    }),
  ]
  K("rec-figs").innerHTML = figs.map(([t, v]) => `<div><dt>${esc(t)}</dt><dd>${v}</dd></div>`).join("")
  K("rec-line").textContent = want ? `Nodes reported for ${pctUp(have / want)} of the last ${spanWords(R.hours)}.` : "No record yet."
}

export function initRecord(enabled: boolean) {
  R.enabled = enabled
  R.ranges.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b || Number(b.dataset.h) === R.hours) return
    R.hours = Number(b.dataset.h)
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
  // Pointing at a tick: that stretch of time, and how much of it was reported.
  R.rows.addEventListener("mouseover", (e) => {
    const i = (e.target as Element).closest<HTMLElement>(".marks i")
    if (!i) return void (R.tip.hidden = true)
    const id = Number(i.closest<HTMLElement>(".rec-row")?.dataset.id)
    const k = R.data.get(id)?.ticks[Number(i.dataset.i)]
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
