// I. The network: a dotted world, centred on the Pacific, a point per country
// with its nodes, and strands of light between them -- the shortest tree joining
// the connected countries, with a broken rust strand to any that went dark.
import world from "../data/world.json"
import { $, K, clamp, dprOf, esc, html, sizeCanvas, still } from "../lib/dom.ts"
import { rate } from "../lib/format.ts"
import { GEO, regionName } from "../lib/geo.ts"
import { level, stateWord, type Level } from "../lib/nodes.ts"
import { S } from "../state.ts"
import type { Node } from "../types.ts"
import { openNode } from "./dossier.ts"

const LAT0 = world.lat0, LAT1 = world.lat1, SPAN = LAT0 - LAT1
// Longitudes are measured from 40°W, so the Pacific sits in the middle: Europe
// on the left, Asia centre, the Americas on the right.
const uOf = (lon: number) => (((lon + 40) % 360) + 360) % 360

/** The part of the world on screen: from u0 across uSpan degrees, from lat0 down latSpan. */
type View = { u0: number; uSpan: number; lat0: number; latSpan: number }
const WORLD: View = { u0: 0, uSpan: 360, lat0: LAT0, latSpan: SPAN }
let view = WORLD
const projX = (lon: number) => (uOf(lon) - view.u0) / view.uSpan
const projY = (lat: number) => (view.lat0 - lat) / view.latSpan

const DOTS = world.dots.map((row) => [...row].flatMap((h) => {
  const v = parseInt(h, 16)
  return [(v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1]
}))
const COAST = new Path2D(world.path)

type Cluster = { cc: string; name: string; ns: Node[]; x: number; y: number; level: Level }
const M = {
  el: $(".map"), cv: $<HTMLCanvasElement>(".map canvas"), svg: $(".map .strands"), pins: $(".map .pins"), pick: $(".map .pick"),
  sig: "", clusters: [] as Cluster[], picked: null as string | null,
}

const F = {
  frame: $(".map-frame"), scroll: $(".map-scroll"), left: $(".pan-l"), right: $(".pan-r"),
  panning: false, placed: "", raf: 0,
}

type Layout = { view: View; stripW: number; boxH: number | null }

/**
 * Wide screens keep the whole world in its own shape. A phone's map is as tall
 * as the screen leaves under the chapter's heading: nodes that fit that shape
 * are closed in on; a fleet spread wider than it fills the height and slides
 * sideways, opening on where most nodes are.
 */
function layout(points: [number, number][]): Layout {
  const W = F.frame.clientWidth
  if (W >= 720) return { view: WORLD, stripW: W, boxH: null }
  const head = $("#network .ch-h")
  const H = Math.round(clamp(innerHeight - head.offsetHeight - 36 - 96 - 80, Math.min(W * 0.95, innerHeight * 0.75), W * 1.6))
  if (!points.length) return { view: WORLD, stripW: Math.round((360 * H) / SPAN), boxH: H }
  const us = points.map(([, lon]) => uOf(lon)), lats = points.map(([lat]) => lat)
  // their extent, with room around it: more to the right, where labels go
  const a = Math.min(...us) - 14, b = Math.max(...us) + 24
  const lo = Math.min(...lats) - 10, hi = Math.max(...lats) + 12
  const place = (uSpan: number, latSpan: number): View => ({
    u0: clamp((a + b) / 2 - uSpan / 2, 0, 360 - uSpan), uSpan,
    lat0: clamp((lo + hi) / 2 + latSpan / 2, LAT1 + latSpan, LAT0), latSpan,
  })
  const fit = Math.min(W / Math.max(b - a, 30), H / Math.max(hi - lo, 24)) // pixels per degree
  if (H / fit <= SPAN) return { view: place(W / fit, H / fit), stripW: W, boxH: H }
  const latSpan = clamp(hi - lo + 20, 90, SPAN), ppd = H / latSpan
  const uSpan = Math.min(360, Math.max(b - a + 20, W / ppd))
  return { view: place(uSpan, latSpan), stripW: Math.round(uSpan * ppd), boxH: H }
}

function apply(l: Layout) {
  view = l.view
  F.panning = l.stripW > F.frame.clientWidth + 1
  F.frame.classList.toggle("panning", F.panning)
  M.el.style.width = l.boxH == null ? "" : `${l.stripW}px`
  M.el.style.height = l.boxH == null ? "" : `${l.boxH}px`
  M.el.style.aspectRatio = l.boxH == null ? "" : "auto"
}

/** The regions out of view, named at each edge; one touch brings the nearest in. */
function hints() {
  const W = M.el.clientWidth, x0 = F.scroll.scrollLeft, fw = F.frame.clientWidth
  const side = (btn: HTMLElement, cs: Cluster[]) => {
    btn.hidden = !F.panning || !cs.length
    if (btn.hidden) return
    ;(btn.querySelector("span") as HTMLElement).textContent = cs.length > 1 ? `${cs[0].name} · ${cs.length - 1} more` : cs[0].name
    btn.dataset.cc = cs[0].cc
  }
  side(F.left, M.clusters.filter((c) => c.x * W < x0 + 16).sort((p, q) => q.x - p.x))
  side(F.right, M.clusters.filter((c) => c.x * W > x0 + fw - 16).sort((p, q) => p.x - q.x))
}
function bringIn(cc: string | undefined, smooth = true) {
  const c = M.clusters.find((x) => x.cc === cc)
  if (c) F.scroll.scrollTo({ left: c.x * M.el.clientWidth - F.frame.clientWidth / 2, behavior: smooth && !still.matches ? "smooth" : "auto" })
}

function draw() {
  const { c, W, H } = sizeCanvas(M.cv)
  c.clearRect(0, 0, W, H)
  const ppd = W / view.uSpan // pixels per degree, the same both ways
  c.strokeStyle = "rgba(150, 185, 240, .08)"
  c.lineWidth = 1
  c.setLineDash([1, 6])
  for (let lon = -180; lon < 180; lon += 30) {
    const x = Math.round(projX(lon) * W) + 0.5
    if (x < 0 || x > W) continue
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke()
  }
  for (let lat = -30; lat <= 60; lat += 30) {
    const y = Math.round(projY(lat) * H) + 0.5
    c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke()
  }
  c.setLineDash([])
  // Land is drawn twice, in place and a full turn to the right; whatever falls
  // off the canvas is clipped. Rings crossing the antimeridian were unwrapped
  // when the data was made, so they stay whole either way.
  const dpr = dprOf()
  for (const turn of [0, 360]) {
    c.save()
    c.setTransform(dpr * ppd / 10, 0, 0, dpr * ppd / 10, dpr * (40 + turn - view.u0) * ppd, dpr * view.lat0 * ppd)
    c.fillStyle = "rgba(110, 145, 200, .05)"
    c.fill(COAST)
    c.lineWidth = 8 / ppd
    c.strokeStyle = "rgba(160, 190, 235, .3)"
    c.stroke(COAST)
    c.restore()
  }
  const step = world.step, r = Math.max(0.8, ppd * 0.24)
  c.fillStyle = "rgba(175, 200, 240, .34)"
  DOTS.forEach((row, ri) => {
    const y = projY(LAT0 - step * (ri + 0.5)) * H
    if (y < -2 || y > H + 2) return
    row.forEach((bit, ci) => {
      if (!bit) return
      const x = projX(-180 + step * (ci + 0.5)) * W
      if (x > -2 && x < W + 2) c.fillRect(x - r / 2, y - r / 2, r, r)
    })
  })
}

/** Countries with their nodes, projected; neighbours closer than a pin's width share one point. */
function clusters(): Cluster[] {
  const by = new Map<string, Node[]>()
  for (const n of S.nodes) {
    if (!GEO[n.country]) continue
    if (!by.has(n.country)) by.set(n.country, [])
    by.get(n.country)?.push(n)
  }
  const l = layout([...by.keys()].map((cc) => GEO[cc]))
  apply(l)
  const raw = [...by].map(([cc, ns]) => ({ ccs: [cc], ns, x: projX(GEO[cc][1]), y: projY(GEO[cc][0]) })).sort((a, b) => b.ns.length - a.ns.length)
  const w = l.stripW, h = l.boxH ?? w * (view.latSpan / view.uSpan)
  const out: typeof raw = []
  for (const c of raw) {
    const near = out.find((o) => Math.hypot((o.x - c.x) * w, (o.y - c.y) * h) < 30)
    if (near) {
      near.ccs.push(...c.ccs)
      near.ns.push(...c.ns)
    } else out.push(c)
  }
  return out.map((c) => {
    const lv = c.ns.map(level)
    const off = lv.filter((l) => l === "crit").length
    const lvl: Level = off === c.ns.length ? "crit" : off || lv.includes("warn") ? "warn" : lv.every((l) => l === "idle") ? "idle" : "ok"
    return { cc: c.ccs.join("-"), name: regionName(c.ccs[0]) + (c.ccs.length > 1 ? ` +${c.ccs.length - 1}` : ""), ns: c.ns, x: c.x, y: c.y, level: lvl }
  })
}

// Labels are placed by their real width: a Chinese name is far wider than its
// character count suggests.
const measure = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D
const textW = (t: string) => {
  measure.font = '400 10.5px Jost, "PingFang SC", "Microsoft YaHei", sans-serif'
  return measure.measureText(t.toUpperCase()).width + t.length * 2.1
}

function buildPins() {
  const W = M.el.clientWidth, H = M.el.clientHeight
  const rates = innerWidth > 1000 // as the stylesheet: no rates under 1000 px
  // The biggest first; right of the point, else left, else only when pointed at.
  const order = [...M.clusters].sort((a, b) => b.ns.length - a.ns.length)
  type Box = { x: number; y: number; w: number; h: number }
  const boxes: Box[] = M.clusters.map((c) => ({ x: c.x * W - 14, y: c.y * H - 14, w: 28, h: 28 }))
  const hit = (b: Box) => boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y)
  const side = new Map<string, string>()
  for (const c of order) {
    const label = c.ns.length > 1 ? c.name : c.ns[0].name
    const w = Math.max(textW(label), rates ? 140 : 0) + 8, x = c.x * W, y = c.y * H
    const right = { x: x + 16, y: y - 12, w, h: 30 }, left = { x: x - 16 - w, y: y - 12, w, h: 30 }
    const okR = right.x + w < W && !hit(right), okL = left.x > 0 && !hit(left)
    const s = okR && !(c.x > 0.8 && okL) ? "right" : okL ? "left" : "quiet"
    side.set(c.cc, s)
    if (s !== "quiet") boxes.push(s === "right" ? right : left)
  }
  M.pins.innerHTML = M.clusters.map((c) => {
    const many = c.ns.length > 1, s = side.get(c.cc)
    return `<button type="button" class="pin${many ? " many" : ""}${s === "left" ? " left" : ""}${s === "quiet" ? " quiet" : ""}" data-cc="${c.cc}"${many ? "" : ` data-id="${c.ns[0].id}"`} data-level="${c.level}" style="left:${(c.x * 100).toFixed(3)}%;top:${(c.y * 100).toFixed(3)}%" aria-pressed="${M.picked === c.cc}" aria-label="${esc(many ? c.name : c.ns[0].name)}">`
      + `<i class="ring"></i><i class="core"></i>${many ? `<span class="count">${c.ns.length}</span>` : ""}`
      + `<span class="lbl"><b>${esc(many ? c.name : c.ns[0].name)}</b><span></span></span></button>`
  }).join("")
}

function drawStrands() {
  const W = M.el.clientWidth, H = M.el.clientHeight
  M.svg.setAttribute("viewBox", `0 0 ${W} ${H}`)
  const P = M.clusters.map((c) => ({ x: c.x * W, y: c.y * H, level: c.level }))
  const dist = (i: number, j: number) => Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y)
  const idx = P.map((_, i) => i)
  const up = idx.filter((i) => P[i].level !== "crit"), down = idx.filter((i) => P[i].level === "crit")
  const inTree = new Set(up.slice(0, 1))
  const edges: [number, number, number][] = []
  while (inTree.size < up.length) {
    let best: [number, number, number] | null = null
    for (const i of inTree) for (const j of up) {
      if (inTree.has(j)) continue
      const d = dist(i, j)
      if (!best || d < best[2]) best = [i, j, d]
    }
    if (!best) break
    inTree.add(best[1])
    edges.push(best)
  }
  for (const j of down) {
    const i = up.reduce<number | null>((b, k) => (b == null || dist(k, j) < dist(b, j) ? k : b), null)
    if (i != null) edges.push([i, j, dist(i, j)])
  }
  M.svg.innerHTML = edges.map(([i, j, d], k) => {
    const a = P[i], b = P[j]
    const dark = a.level === "crit" || b.level === "crit"
    const path = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2 - d * 0.2).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
    return `<path class="strand${dark ? " crit" : ""}" d="${path}"/>${dark ? "" : `<path class="pulse" pathLength="100" d="${path}" style="animation-delay:${(-k * 0.83).toFixed(2)}s"/>`}`
  }).join("")
}

/** The world before any node has arrived. */
export function drawMap() {
  apply(layout([]))
  draw()
}

/** Every push: labels refresh; the map itself is redrawn only when its countries, their states or its size change. */
export function renderMap(force = false) {
  M.clusters = clusters()
  const cs = M.clusters
  const W = M.el.clientWidth
  const sig = `${W}x${M.el.clientHeight}|${cs.map((c) => `${c.cc}:${c.ns.length}:${c.level}`).join()}`
  if (force || sig !== M.sig) {
    M.sig = sig
    draw()
    buildPins()
    drawStrands()
    // A new shape opens on the stretch of map holding the most nodes; a push
    // keeps wherever the visitor slid to.
    const shape = `${view.u0.toFixed(2)}|${view.uSpan.toFixed(2)}|${W}`
    if (F.panning && shape !== F.placed) {
      const half = F.frame.clientWidth / 2 - 24
      const held = (c: Cluster) => cs.filter((o) => Math.abs(o.x - c.x) * W <= half).reduce((n, o) => n + o.ns.length, 0)
      bringIn(cs.reduce<Cluster | null>((best, c) => (!best || held(c) > held(best) ? c : best), null)?.cc, false)
    }
    F.placed = shape
  }
  hints()
  for (const c of cs) {
    const el = M.pins.querySelector(`[data-cc="${c.cc}"] .lbl span`)
    if (!el) continue
    let up = 0, dn = 0
    for (const n of c.ns) if (n.metrics) { up += n.metrics.net_tx; dn += n.metrics.net_rx }
    html(el, c.level === "crit" ? "<i>Lost</i>" : `<i class="up">↑ ${rate(up)}</i><i class="dn">↓ ${rate(dn)}</i>`)
  }
  const lost = S.nodes.filter((n) => !GEO[n.country])
  const nw = $(".nowhere")
  nw.hidden = !lost.length
  if (lost.length) html(nw, `<small>Unplaced</small> ${lost.map((n) => esc(n.name)).join(" · ")}`)
  if (M.picked) fillPick()
  const regions = new Set(S.nodes.map((n) => n.country).filter(Boolean)).size
  K("net-line").textContent = `${S.nodes.filter((n) => n.online).length} of ${S.nodes.length} nodes connected across ${regions} ${regions === 1 ? "region" : "regions"}.`
}

function openPick(cc: string) {
  const c = M.clusters.find((x) => x.cc === cc)
  if (!c) return
  if (c.ns.length === 1) {
    closePick()
    openNode(c.ns[0].id)
    return
  }
  M.picked = cc
  for (const p of M.pins.children) p.setAttribute("aria-pressed", String((p as HTMLElement).dataset.cc === cc))
  const W = M.el.clientWidth, H = M.el.clientHeight, x = c.x * W, y = c.y * H
  M.pick.style.left = `${clamp(x > W - 330 ? x - 316 : x + 26, 0, Math.max(0, W - 290))}px`
  M.pick.style.top = `${clamp(y - 24, 0, Math.max(0, H - 60))}px`
  M.pick.hidden = false
  fillPick()
}
function fillPick() {
  const c = M.clusters.find((x) => x.cc === M.picked)
  if (!c) return closePick()
  html(M.pick, `<h4>${esc(c.cc.split("-").map(regionName).join(" · "))}</h4>` + c.ns.map((n) => {
    const r = n.metrics ? `↑ ${rate(n.metrics.net_tx)}` : stateWord(n)
    return `<button type="button" data-id="${n.id}"><i class="dia" data-level="${level(n)}"></i><span>${esc(n.name)}</span><span>${esc(r)}</span></button>`
  }).join(""))
}
export function closePick() {
  if (!M.picked) return false
  M.picked = null
  M.pick.hidden = true
  for (const p of M.pins.children) p.setAttribute("aria-pressed", "false")
  return true
}

export function initMap() {
  F.scroll.addEventListener("scroll", () => {
    if (!F.raf) F.raf = requestAnimationFrame(() => { F.raf = 0; hints() })
  }, { passive: true })
  for (const b of [F.left, F.right]) b.addEventListener("click", () => bringIn(b.dataset.cc))
  M.pins.addEventListener("click", (e) => {
    const p = (e.target as Element).closest<HTMLElement>(".pin")
    if (!p?.dataset.cc) return
    e.stopPropagation()
    if (M.picked === p.dataset.cc) closePick()
    else openPick(p.dataset.cc)
  })
  M.pick.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button[data-id]")
    if (b) openNode(Number(b.dataset.id))
  })
  document.addEventListener("click", (e) => { if (M.picked && !(e.target as Element).closest(".pick, .pin")) closePick() })
}
