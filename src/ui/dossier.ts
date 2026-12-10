// A node, opened: a panel along the right edge (rising from the bottom on a
// phone) with its rates now, its load, its history and its facts. It lives at
// /node/{id}, so a refresh or a shared link opens the same node.
import { $, $$, esc, html, setBar, sizeCanvas, still } from "../lib/dom.ts"
import { cached, history as readHistory } from "../lib/history.ts"
import { ago, bytes, pad, pct, price, rate, rateH, uptime, windows } from "../lib/format.ts"
import { regionName } from "../lib/geo.ts"
import { T } from "../lib/i18n.ts"
import { concern, level, stateWord } from "../lib/nodes.ts"
import { S } from "../state.ts"
import type { History, Node } from "../types.ts"
import { plot } from "./chart.ts"

const dos = $(".dossier")
const D = { id: null as number | null, hours: 1, hist: null as (History & { hours: number; at: number }) | null, back: null as HTMLElement | null }
const PROBE_COLORS = ["#8fb8ff", "#8ec3c0", "#d9c7a4", "#b9a7cf", "#c79a8a", "#a9b8c9"]
const ROUTE = /^\/node\/(\d+)\/?$/

let siteTitle = () => S.site
export const isOpen = () => D.id != null

/** The tab's title: the open node's name before the site's. Again when the site's name arrives late. */
export function retitle() {
  const n = D.id != null ? S.byId.get(D.id) : null
  document.title = n ? `${n.name} · ${siteTitle()}` : siteTitle()
}

export function openNode(id: number, push = true) {
  const n = S.byId.get(id)
  if (!n) return
  const fresh = D.id == null
  if (D.id !== id) D.hist = null
  // Closing gives focus back to the card or point that opened it.
  if (fresh) D.back = document.activeElement as HTMLElement | null
  D.id = id
  if (push && location.pathname !== `/node/${id}`) history.pushState(null, "", `/node/${id}`)
  retitle()
  build(n)
  dos.hidden = false
  dos.classList.remove("in", "out", "swap")
  void dos.offsetWidth
  dos.classList.add(fresh ? "in" : "swap")
  if (fresh) dos.scrollTop = 0
  if (fresh || !dos.contains(document.activeElement)) dos.focus({ preventScroll: true })
  loadHistory()
}

export function closeNode(push = true) {
  if (D.id == null) return false
  D.id = null
  if (push && ROUTE.test(location.pathname)) history.pushState(null, "", "/")
  retitle()
  dos.classList.remove("in", "swap")
  dos.classList.add("out")
  if (still.matches) dos.hidden = true
  else dos.addEventListener("animationend", () => { if (D.id == null) dos.hidden = true }, { once: true })
  if (push && D.back?.isConnected) D.back.focus({ preventScroll: true })
  D.back = null
  return true
}

function step(dir: number) {
  const ns = S.nodes, i = ns.findIndex((n) => n.id === D.id)
  if (i >= 0) openNode(ns[(i + dir + ns.length) % ns.length].id)
}

function build(n: Node) {
  const place = [n.country && regionName(n.country), n.group, n.virt, n.arch].filter(Boolean).map(esc).join(" · ")
  const sec = (title: string, body: string, extra = "") => `<section class="d-sec"><h4>${title}${extra}</h4>${body}</section>`
  const hold = (k: string, label: string) => `<div><span><small data-d="${k}-l">${label}</small><b data-d="${k}"></b></span><span class="bar"><i data-d="${k}-bar"></i></span></div>`
  const chart = (k: string, label: string) => `<div class="chart" data-c="${k}"><div class="chart-h"><small>${label}</small><span></span></div><canvas></canvas>${k === "ping" ? '<div class="legend"></div>' : ""}</div>`
  const ws = windows(S.days)
  if (!ws.some(([h]) => h === D.hours)) D.hours = ws[0][0]
  const ranges = `<span class="ranges">${ws.map(([h, l]) => `<button type="button" data-h="${h}" aria-pressed="${h === D.hours}">${l}</button>`).join("")}</span>`
  dos.innerHTML = `
    <div class="d-top"><span class="d-state" data-d="state"></span><span class="d-index" data-d="index"></span>
      <div class="d-nav"><button type="button" data-act="prev" aria-label="${T.prevNode}">‹</button><button type="button" data-act="next" aria-label="${T.nextNode}">›</button><button type="button" data-act="close" aria-label="${T.close}">×</button></div></div>
    <div class="d-head"><h3>${esc(n.name)}</h3><p class="d-place">${place}</p>${n.public_remark ? `<p class="d-remark">${esc(n.public_remark)}</p>` : ""}</div>
    ${sec(T.now, `<div class="d-rates"><span><small>${T.upload}</small><b data-d="up"></b></span><span><small>${T.download}</small><b data-d="dn"></b></span></div><canvas class="d-spark"></canvas>`)}
    ${sec(T.load, `<div class="d-holds">${hold("cpu", T.cpu)}${hold("mem", T.memory)}${hold("swap", T.swap)}${hold("disk", T.disk)}</div>`)}
    ${sec(T.history, `${chart("cpu", T.cpu)}${chart("mem", T.memory)}${chart("net", T.network)}${chart("ping", T.latency)}`, ranges)}
    ${sec(T.traffic, `<div class="d-holds">${hold("tr", T.thisMonth)}</div><dl class="facts" style="margin-top:16px" data-d="traffic"></dl>`)}
    ${sec(T.system, '<dl class="facts" data-d="facts"></dl>')}
    <div class="d-end"></div>`
  updateDossier()
  if (D.hist) drawHistory()
}

/** Refreshes the open node from the latest push. */
export function updateDossier() {
  if (D.id == null) return
  const n = S.byId.get(D.id)
  if (!n) return void closeNode()
  const q = (k: string) => dos.querySelector(`[data-d="${k}"]`) as HTMLElement
  const m = n.metrics
  dos.dataset.level = level(n)
  q("state").textContent = !n.online ? stateWord(n) : !m ? T.awaitingFirst : concern(n) ?? T.connected
  q("index").textContent = `${pad(S.nodes.findIndex((x) => x.id === n.id) + 1)} / ${pad(S.nodes.length)}`
  html(q("up"), m ? rateH(m.net_tx) : "—")
  html(q("dn"), m ? rateH(m.net_rx) : "—")
  const holds: Record<string, [number, string, string?]> = m ? {
    cpu: [m.cpu, `${m.cpu.toFixed(1)}%`, T.cpuLoad(m.load.map((v) => v.toFixed(2)).join(" "))],
    mem: [pct(m.mem_used, m.mem_total), `${bytes(m.mem_used)} / ${bytes(m.mem_total)}`],
    swap: [pct(m.swap_used, m.swap_total), m.swap_total ? `${bytes(m.swap_used)} / ${bytes(m.swap_total)}` : T.none],
    disk: [pct(m.disk_used, m.disk_total), `${bytes(m.disk_used)} / ${bytes(m.disk_total)}`],
  } : { cpu: [0, "—"], mem: [0, "—"], swap: [0, "—"], disk: [0, "—"] }
  for (const [k, [p, t, l]] of Object.entries(holds)) {
    setBar(q(`${k}-bar`), p)
    q(k).textContent = t
    if (l) q(`${k}-l`).textContent = l
  }
  // A node's own traffic is written in its provider's units; everything else in 1024s.
  const base = n.traffic_base
  setBar(q("tr-bar"), n.traffic_limit > 0 ? pct(n.month_used, n.traffic_limit) : 0)
  q("tr").textContent = n.traffic_limit > 0 ? `${bytes(n.month_used, base)} / ${bytes(n.traffic_limit, base)}` : bytes(n.month_used, base)
  const fact = (k: string, v: string) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : "")
  html(q("traffic"), [
    fact(T.today, `↑ ${bytes(n.day_tx, base)} · ↓ ${bytes(n.day_rx, base)}`),
    fact(T.month, `↑ ${bytes(n.month_tx, base)} · ↓ ${bytes(n.month_rx, base)}`),
    fact(T.allTime, `↑ ${bytes(n.total_tx, base)} · ↓ ${bytes(n.total_rx, base)}`),
    fact(T.resets, n.traffic_reset_day ? T.resetDay(n.traffic_reset_day) : ""),
  ].join(""))
  const d = n.expires_in
  const ex = d == null ? "" : d < 0 ? `<span style="color:var(--crit)">${T.expiredAgo(-d)}</span>` : d === 0 ? `<span style="color:var(--warn)">${T.todayLower}</span>` : T.daysLeft(d)
  const plan = S.config.show_price ? price(n.price, n.currency, n.billing_cycle) : ""
  // Everything a node reports about itself came from an unverified machine: text only.
  html(q("facts"), [
    fact(T.system, esc(n.os)),
    fact(T.kernel, esc(n.kernel)),
    fact(T.processor, n.cpu_name ? `${esc(n.cpu_name.replace(/\s*\d+-Core Processor/i, "").replace(/\((R|TM)\)/g, ""))} × ${n.cpu_cores}` : ""),
    fact(T.uptime, m ? uptime(m.uptime) : ""),
    fact(T.sessions, m ? T.sessionsOf(m.tcp, m.udp, m.procs) : ""),
    fact(T.lastSeen, !n.online && n.last_seen_ago != null ? T.ago(ago(n.last_seen_ago)) : ""),
    fact(T.plan, esc(plan)),
    fact(T.expires, n.expires_at ? `${esc(n.expires_at)}${ex ? ` · ${ex}` : ""}` : ""),
    fact(T.remark, esc(n.remark ?? "")),
    fact(T.agent, esc(n.agent_version)),
  ].join(""))
  drawSpark(n)
}

function drawSpark(n: Node) {
  const cv = dos.querySelector<HTMLCanvasElement>(".d-spark")
  if (!cv) return
  const { c, W, H } = sizeCanvas(cv)
  c.clearRect(0, 0, W, H)
  const a = S.live.get(n.id) ?? []
  // A line of one or two points reads as a glitch; wait a few pushes.
  if (a.filter(Boolean).length < 8) return
  let max = 1
  for (const s of a) if (s) max = Math.max(max, s.rx, s.tx)
  const X = (i: number) => (i / 89) * W + (W - ((a.length - 1) / 89) * W) // the newest on the right
  const Y = (v: number) => H - 3 - (v / max) * (H - 8)
  for (const [k, col, glow] of [["rx", "rgba(207, 224, 245, .55)", false], ["tx", "#8fb8ff", true]] as const) {
    c.beginPath()
    let pen = false
    a.forEach((s, i) => {
      if (!s) return void (pen = false)
      if (pen) c.lineTo(X(i), Y(s[k]))
      else c.moveTo(X(i), Y(s[k]))
      pen = true
    })
    c.strokeStyle = col
    c.lineWidth = 1.2
    c.shadowColor = "rgba(80, 140, 255, .9)"
    c.shadowBlur = glow ? 6 : 0
    c.stroke()
  }
}

// One resolution for every node and window, so a read made ahead of a click
// (on hover, or for the neighbours) is the very one the panel asks for. About
// the charts' width; the hub sends fewer where the window holds fewer.
const POINTS = 420

/** The time the answer describes up to, on the hub's clock. */
const ending = (at: number) => at / 1000 + S.skew

function showLoading(on: boolean, text = T.readingShort) {
  for (const box of $$(".chart", dos)) {
    box.classList.toggle("loading", on)
    if (on) (box.querySelector(".chart-h span") as HTMLElement).textContent = text
  }
}

/**
 * Draws what is kept for this node and window at once, if anything, and asks
 * for a fresh one when it is older than a minute (or always, for `fresh`).
 * The charts show they are reading only when there is nothing to show yet.
 */
async function loadHistory(fresh = false) {
  const id = D.id, hours = D.hours
  if (id == null) return
  const kept = cached(id, hours, POINTS)
  if (kept) {
    D.hist = { ...kept.data, hours, at: ending(kept.at) }
    drawHistory()
  }
  if (kept && !fresh && Date.now() - kept.at < 60_000) return void neighbours()
  if (!kept) showLoading(true)
  try {
    const got = await readHistory(id, hours, POINTS, { high: true, fresh })
    if (D.id !== id || D.hours !== hours) return
    D.hist = { ...got.data, hours, at: ending(got.at) }
    showLoading(false)
    drawHistory()
    neighbours()
  } catch (e) {
    if (D.id !== id || D.hours !== hours || kept) return
    showLoading(true, (e as Error).message)
    for (const box of $$(".chart", dos)) box.classList.remove("loading")
  }
}

/** Reads a node's history ahead of its opening, at the lowest priority. */
export function prefetchNode(id: number) {
  if (S.byId.has(id)) readHistory(id, D.hours, POINTS).catch(() => {})
}
// The nodes before and after the open one, for the arrows.
function neighbours() {
  const i = S.nodes.findIndex((n) => n.id === D.id)
  if (i < 0 || S.nodes.length < 2) return
  for (const j of [i + 1, i - 1]) prefetchNode(S.nodes[(j + S.nodes.length) % S.nodes.length].id)
}

export function drawHistory() {
  if (D.id == null) return
  const n = S.byId.get(D.id), d = D.hist
  if (!n || !d) return
  const t1 = d.at, t0 = t1 - d.hours * 3600, step = d.step || 60
  const rows = d.metrics || []
  const box = (k: string) => dos.querySelector(`.chart[data-c="${k}"]`) as HTMLElement
  const pctF = (v: number) => `${v.toFixed(1)}%`
  plot(box("cpu"), {
    t0, t1, step, max: 100, axis: (v) => `${v}%`, fmt: pctF,
    series: [{ name: "CPU", color: "#8fb8ff", glow: true, fill: true, pts: rows.map((r) => [r.ts, r.cpu]), band: rows.map((r) => [r.ts, r.cpu, r.cpu_max]) }],
  })
  plot(box("mem"), {
    t0, t1, step, max: 100, axis: (v) => `${v}%`, fmt: pctF,
    series: [{ name: "Memory", color: "#8ec3c0", fill: true, pts: rows.map((r) => [r.ts, pct(r.mem_used, n.mem_total)]) }],
  })
  plot(box("net"), {
    t0, t1, step, axis: (v) => rate(v).replace(/\.\d+/, ""), fmt: rate,
    series: [
      { name: "↓", color: "rgba(207, 224, 245, .7)", pts: rows.map((r) => [r.ts, r.net_rx]) },
      { name: "↑", color: "#8fb8ff", glow: true, pts: rows.map((r) => [r.ts, r.net_tx]) },
    ],
  })
  // One line per probe, in the order the operator arranged them in the panel.
  const by = new Map<number, [number, number | null][]>()
  for (const p of d.ping || []) {
    if (!by.has(p.task_id)) by.set(p.task_id, [])
    by.get(p.task_id)?.push([p.ts, p.latency])
  }
  const probes = [...by].map(([id, pts], i) => ({ id, name: d.probes?.[id] ?? `#${id}`, color: PROBE_COLORS[i % PROBE_COLORS.length], pts }))
  const pb = box("ping")
  pb.hidden = !probes.length
  if (!probes.length) return
  plot(pb, {
    t0, t1, step, axis: (v) => `${Math.round(v)}ms`, fmt: (v) => `${Math.round(v)} ms`, series: probes,
    lost: (d.ping || []).filter((p) => p.latency == null).map((p) => p.ts),
  })
  // The window's loss is the hub's own figure: averaging the rows' percentages
  // would be wrong, their denominators are gone.
  html(pb.querySelector(".legend") as HTMLElement, probes.map((p) => {
    const vs = p.pts.map(([, v]) => v).filter((v): v is number => v != null)
    const avg = vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : null
    const loss = d.loss?.[p.id]
    return `<span><i style="background:${p.color}"></i>${esc(p.name)} ${avg == null ? "—" : `${avg.toFixed(0)} ms`}${loss ? ` <span class="loss">· ${T.loss(loss.toFixed(1))}</span>` : ""}</span>`
  }).join(""))
}

/** The language changed: the open node's panel is built again in it. */
export function relangDossier() {
  const n = D.id != null ? S.byId.get(D.id) : null
  if (n) build(n)
}

/** Opens or closes to match the address: on load, and on back and forward. */
export function route() {
  const m = ROUTE.exec(location.pathname)
  if (m && S.byId.has(Number(m[1]))) openNode(Number(m[1]), false)
  else closeNode(false)
}

export function initDossier(title: () => string) {
  siteTitle = title
  dos.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b) return
    if (b.dataset.act === "close") closeNode()
    else if (b.dataset.act === "prev") step(-1)
    else if (b.dataset.act === "next") step(1)
    else if (b.dataset.h) {
      D.hours = Number(b.dataset.h)
      for (const x of $$(".ranges button", dos)) x.setAttribute("aria-pressed", String(x === b))
      loadHistory()
    }
  })
  window.addEventListener("popstate", route)
  document.addEventListener("keydown", (e) => {
    if (D.id == null || (e.target as Element).closest("input, textarea, select")) return
    if (e.key === "ArrowLeft") step(-1)
    if (e.key === "ArrowRight") step(1)
  })
  setInterval(() => { if (D.id != null && !document.hidden) loadHistory(true) }, 60_000)
  // Intent to open: a pointer resting on a node for a moment, a press, or focus.
  // The read starts then rather than on the click.
  const target = (e: Event) => (e.target as Element).closest<HTMLElement>(".rows-body .row, .rec-row, .trail li, .pick button, .pin[data-id]")
  let dwell = 0
  document.addEventListener("pointerover", (e) => {
    const t = target(e)
    clearTimeout(dwell)
    if (t?.dataset.id) dwell = window.setTimeout(() => prefetchNode(Number(t.dataset.id)), 120)
  })
  for (const type of ["pointerdown", "focusin"]) {
    document.addEventListener(type, (e) => {
      const t = target(e)
      if (t?.dataset.id) prefetchNode(Number(t.dataset.id))
    })
  }
}
