// II. The manifest: a row per node, filtered by group, by state and by search,
// a screenful at a time. Rows are built once and updated in place, so meters
// ease between values and focus survives each push.
import { $, K, esc, html, setBar, still } from "../lib/dom.ts"
import { ago, bytes, pct, price, rate, rateH, uptime } from "../lib/format.ts"
import { regionName } from "../lib/geo.ts"
import { T } from "../lib/i18n.ts"
import { concern, expiryFirst, groupsOf, level, type Level } from "../lib/nodes.ts"
import { S } from "../state.ts"
import type { Node } from "../types.ts"
import { openNode } from "./dossier.ts"

const listEl = $(".rows"), bodyEl = $(".rows-body"), tabsEl = $(".tabs"), statusEl = $(".status"), findEl = $<HTMLInputElement>(".find")
const moreEl = $(".more"), moreBtn = $(".more-btn")
const rowEls = new Map<number, HTMLElement>()

// The group shown: every node, the ungrouped, or one group by name. Kept apart
// from the names themselves, which may be anything, "All" included.
type Tab = { kind: "all" } | { kind: "none" } | { kind: "group"; name: string }
let tab: Tab = { kind: "all" }
let status: "" | "attention" | "offline" | "idle" = ""
let query = ""
/** Rows shown past the first screenful, after "View more". */
let extra = 0
const WANT: Record<string, Level> = { attention: "warn", offline: "crit", idle: "idle" }

const inTab = (n: Node, t: Tab = tab) => t.kind === "all" || (t.kind === "none" ? !n.group : n.group === t.name)
function matches(n: Node) {
  if (!inTab(n)) return false
  if (status && level(n) !== WANT[status]) return false
  if (!query) return true
  return `${n.name} ${n.country} ${n.country && regionName(n.country)} ${n.group} ${n.public_remark}`.toLowerCase().includes(query)
}

/**
 * The first page: as many rows as fill what is left of a screen under the
 * chapter's heading and toolbar, never fewer than five. A row is about 62 px,
 * two lines on a phone about 104.
 */
const pageSize = () => Math.max(5, Math.floor((innerHeight - 330) / (innerWidth <= 720 ? 104 : 62)))

const ROW = () => `
  <div class="r-name"><i class="dia" data-f="dia"></i><div><b data-f="name"></b><span class="r-meta" data-f="meta"></span></div></div>
  <div class="c r-num c-up" data-f="up"></div>
  <div class="c r-num c-dn" data-f="dn"></div>
  <div class="c r-meter c-cpu"><b><i>${T.meter.cpu}</i><span data-f="cpu"></span></b><span class="bar"><i data-f="cpu-bar"></i></span></div>
  <div class="c r-meter c-mem"><b><i>${T.meter.mem}</i><span data-f="mem"></span></b><span class="bar"><i data-f="mem-bar"></i></span></div>
  <div class="c r-meter c-disk"><b><i>${T.meter.disk}</i><span data-f="disk"></span></b><span class="bar"><i data-f="disk-bar"></i></span></div>
  <div class="c r-meter c-tr" data-f="tr-cell"><b><i>${T.meter.month}</i><span data-f="tr"></span></b><span class="bar" data-f="tr-track"><i data-f="tr-bar"></i></span></div>
  <div class="c r-text c-exp" data-f="exp"></div>
  <div class="c r-text c-price" data-f="price"></div>
  <div class="r-gone"><i data-f="mark"></i><span data-f="gone"></span></div>`

function expiry(n: Node): [string, string] | null {
  const d = n.expires_in
  if (d == null) return null
  if (d < 0) return ["crit", T.expiredFor(-d)]
  if (d === 0) return ["warn", T.expiresToday]
  return [d <= 7 ? "warn" : "", d > 365 ? T.yearsLeft((d / 365).toFixed(1)) : T.daysLeft(d)]
}

function fillRow(el: HTMLElement, n: Node) {
  const f = (k: string) => el.querySelector(`[data-f="${k}"]`) as HTMLElement
  const lv = level(n), m = n.metrics
  el.dataset.level = lv
  f("dia").dataset.level = lv
  if (f("name").textContent !== n.name) {
    f("name").textContent = n.name
    f("name").title = n.name
  }
  const ex = expiry(n)
  const plan = S.config.show_price ? price(n.price, n.currency, n.billing_cycle) : ""
  // The line under the name: where, which group, and how it is -- the reason
  // when it needs a look; then what narrower screens fold out of their columns.
  const state = !n.online ? (n.last_seen_ago != null ? T.offlineFor(ago(n.last_seen_ago)) : T.notConnected)
    : !m ? T.awaiting : concern(n) ?? T.upFor(uptime(m.uptime))
  html(f("meta"), [
    n.country && `<span>${esc(n.country)}</span>`,
    n.group && `<span>${esc(n.group)}</span>`,
    n.public === false && `<span>${T.hidden}</span>`,
    `<span data-level="${lv === "ok" ? "" : lv}">${esc(state)}</span>`,
    // not twice: an expiry already the state, or already in an offline node's sentence
    m && ex && !expiryFirst(n) && `<span class="m-exp" data-level="${ex[0]}">${ex[1]}</span>`,
    plan && `<span class="m-price">${esc(plan)}</span>`,
  ].filter(Boolean).join(""))

  el.toggleAttribute("data-gone", !m)
  if (m) {
    html(f("up"), rateH(m.net_tx))
    html(f("dn"), rateH(m.net_rx))
    const mp = pct(m.mem_used, m.mem_total), dp = pct(m.disk_used, m.disk_total)
    setBar(f("cpu-bar"), m.cpu)
    f("cpu").textContent = `${m.cpu.toFixed(0)}%`
    setBar(f("mem-bar"), mp)
    f("mem").textContent = `${mp.toFixed(0)}%`
    setBar(f("disk-bar"), dp)
    f("disk").textContent = `${dp.toFixed(0)}%`
    // A node's own traffic in its provider's units; the meter only when there is a limit to measure against.
    f("tr").textContent = bytes(n.month_used, n.traffic_base)
    f("tr-track").hidden = !(n.traffic_limit > 0)
    if (n.traffic_limit > 0) setBar(f("tr-bar"), pct(n.month_used, n.traffic_limit))
    f("tr-cell").title = n.traffic_limit > 0 ? T.trafficOf(bytes(n.month_used, n.traffic_base), bytes(n.traffic_limit, n.traffic_base)) : T.thisMonth
  } else {
    f("mark").className = lv === "idle" ? "dia" : "tar"
    f("mark").dataset.level = lv === "idle" ? "idle" : ""
    f("gone").textContent = (n.online ? T.goneAwaiting
      : n.last_seen_ago != null ? T.goneLost(ago(n.last_seen_ago)) : T.goneNever) + (ex && ex[0] ? ` · ${ex[1]}` : "")
  }
  f("exp").className = `c r-text c-exp ${ex?.[0] ?? ""}`
  f("exp").textContent = ex ? ex[1] : "—"
  f("price").textContent = plan || "—"
}

export function renderManifest() {
  const groups = groupsOf(S.nodes)
  // Some nodes grouped and some not: the rest need a tab of their own.
  const loose = groups.length > 0 && S.nodes.some((n) => !n.group)
  if (tab.kind === "group" && !groups.includes(tab.name)) tab = { kind: "all" }
  if (tab.kind === "none" && !loose) tab = { kind: "all" }
  const tabs: [Tab, string][] = [[{ kind: "all" }, T.all], ...groups.map((g): [Tab, string] => [{ kind: "group", name: g }, g]), ...(loose ? [[{ kind: "none" }, T.ungrouped] as [Tab, string]] : [])]
  tabsEl.hidden = !groups.length
  html(tabsEl, tabs.map(([t, label], i) => {
    const on = t.kind === tab.kind && (t.kind !== "group" || (tab.kind === "group" && tab.name === t.name))
    return `<button type="button" role="tab" data-i="${i}" aria-selected="${on}">${esc(label)}<sup>${S.nodes.filter((n) => inTab(n, t)).length}</sup></button>`
  }).join(""))
  tabsEl.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b) return
    tab = tabs[Number(b.dataset.i)][0]
    extra = 0
    renderManifest()
  }

  const count = { attention: 0, offline: 0, idle: 0 }
  for (const n of S.nodes) {
    if (!inTab(n)) continue
    const l = level(n)
    for (const k of Object.keys(count) as (keyof typeof count)[]) if (WANT[k] === l) count[k]++
  }
  if (status && !count[status]) status = ""
  html(statusEl, (["attention", "offline", "idle"] as const).filter((k) => count[k])
    .map((k) => `<button type="button" class="word" data-status="${k}" aria-pressed="${status === k}">${T.filter[k]}<sup>${count[k]}</sup></button>`).join(""))

  listEl.classList.toggle("no-price", !S.config.show_price)
  const matched = S.nodes.filter(matches)
  // a few rows past a screenful are simply shown: a button for one more row is not worth a click
  const page = matched.length <= pageSize() + Math.max(2, Math.round(pageSize() / 3)) ? matched.length : pageSize()
  const shown = matched.slice(0, page + extra)
  $(".empty").hidden = matched.length > 0 || !S.nodes.length
  listEl.hidden = !matched.length

  for (const [id, el] of rowEls) {
    if (!S.byId.has(id)) {
      el.remove()
      rowEls.delete(id)
    }
  }
  const keep = new Set(shown.map((n) => n.id))
  for (const [id, el] of rowEls) if (!keep.has(id)) el.remove()
  shown.forEach((n, i) => {
    let el = rowEls.get(n.id)
    if (!el) {
      el = document.createElement("article")
      el.className = "row"
      el.tabIndex = 0
      el.dataset.id = String(n.id)
      el.innerHTML = ROW()
      rowEls.set(n.id, el)
    }
    if (bodyEl.children[i] !== el) {
      el.style.animationDelay = `${Math.min(i % page, 12) * 25}ms`
      bodyEl.insertBefore(el, bodyEl.children[i] ?? null)
    }
    fillRow(el, n)
  })

  // More below: another two screenfuls each time; all shown, a way back to the first.
  const rest = matched.length - shown.length
  moreEl.hidden = matched.length <= page
  html(moreBtn, rest > 0 ? `<span>${T.viewMore}</span><small>${T.nMore(rest)}</small><i></i>` : `<span>${T.showLess}</span><small>${T.nNodes(matched.length)}</small>`)
  moreBtn.dataset.rest = String(rest)

  // The line under the heading follows the group shown, as the figures should.
  const inGroup = S.nodes.filter((n) => inTab(n))
  let up = 0, dn = 0
  for (const n of inGroup) if (n.metrics) { up += n.metrics.net_tx; dn += n.metrics.net_rx }
  const soon = inGroup.filter((n) => n.expires_in != null && n.expires_in >= 0 && n.expires_in <= 7).length
  K("man-line").textContent = [
    T.onlineOf(inGroup.filter((n) => n.online).length, inGroup.length),
    `↑ ${rate(up)} ↓ ${rate(dn)}`,
    soon && T.expiringWeek(soon),
  ].filter(Boolean).join(" · ")
}

/** The language changed: rows are built again, their fixed labels with them. */
export function relangManifest() {
  for (const el of rowEls.values()) el.remove()
  rowEls.clear()
  renderManifest()
}

/** Shows the nodes behind one part of the title's sentence. */
export function showOnly(f: string) {
  tab = { kind: "all" }
  status = f as typeof status
  query = findEl.value = ""
  extra = 0
  renderManifest()
  $("#nodes").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" })
}

export function initManifest() {
  statusEl.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b) return
    status = status === b.dataset.status ? "" : (b.dataset.status as typeof status)
    extra = 0
    renderManifest()
  })
  findEl.addEventListener("input", () => {
    query = findEl.value.trim().toLowerCase()
    extra = 0
    renderManifest()
  })
  moreBtn.addEventListener("click", () => {
    if (Number(moreBtn.dataset.rest) > 0) {
      extra += pageSize() * 2
      renderManifest()
      return
    }
    extra = 0
    renderManifest()
    $("#nodes").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" })
  })
  bodyEl.addEventListener("click", (e) => {
    const r = (e.target as Element).closest<HTMLElement>(".row")
    if (r) openNode(Number(r.dataset.id))
  })
  bodyEl.addEventListener("keydown", (e) => {
    const r = (e.target as Element).closest<HTMLElement>(".row")
    if (r && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault()
      openNode(Number(r.dataset.id))
    }
  })
  document.addEventListener("click", (e) => {
    const v = (e.target as Element).closest<HTMLElement>(".vlink")
    if (v?.dataset.filter) showOnly(v.dataset.filter)
  })
  // "/" to search, Escape to clear it
  document.addEventListener("keydown", (e) => {
    const t = e.target as Element
    if (e.key === "/" && !t.closest("input, textarea, select")) {
      e.preventDefault()
      findEl.focus()
    }
    if (e.key === "Escape" && t === findEl && findEl.value) {
      e.stopPropagation()
      findEl.value = query = ""
      extra = 0
      renderManifest()
    }
  }, true)
}
