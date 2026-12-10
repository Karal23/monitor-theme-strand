// II. The manifest: a card per node, filtered by group, by state and by search.
// Cards are built once and updated in place, so meters ease between values and
// focus survives each push.
import { $, K, esc, html, setBar, still } from "../lib/dom.ts"
import { ago, bytes, pct, price, rate, rateH, uptime } from "../lib/format.ts"
import { regionName } from "../lib/geo.ts"
import { groupsOf, level, stateWord, type Level } from "../lib/nodes.ts"
import { S } from "../state.ts"
import type { Node } from "../types.ts"
import { openNode } from "./dossier.ts"

const cardsEl = $(".cards"), tabsEl = $(".tabs"), statusEl = $(".status"), findEl = $<HTMLInputElement>(".find")
const cardEls = new Map<number, HTMLElement>()

// The group shown: every node, the ungrouped, or one group by name. Kept apart
// from the names themselves, which may be anything, "All" included.
type Tab = { kind: "all" } | { kind: "none" } | { kind: "group"; name: string }
let tab: Tab = { kind: "all" }
let status: "" | "attention" | "offline" | "idle" = ""
let query = ""
const WANT: Record<string, Level> = { attention: "warn", offline: "crit", idle: "idle" }

const inTab = (n: Node, t: Tab = tab) => t.kind === "all" || (t.kind === "none" ? !n.group : n.group === t.name)
function matches(n: Node) {
  if (!inTab(n)) return false
  if (status && level(n) !== WANT[status]) return false
  if (!query) return true
  return `${n.name} ${n.country} ${n.country && regionName(n.country)} ${n.group} ${n.public_remark}`.toLowerCase().includes(query)
}

const CARD = `
  <div class="card-top"><i class="dia" data-f="dia"></i><small data-f="where"></small><small class="state" data-f="state"></small></div>
  <h3 data-f="name"></h3>
  <div class="rates" data-f="body"><span><small>Upload</small><b data-f="up"></b></span><span><small>Download</small><b data-f="dn"></b></span></div>
  <div class="holds" data-f="holds">
    <div class="hold"><small>CPU</small><span class="bar"><i data-f="cpu-bar"></i></span><b data-f="cpu"></b></div>
    <div class="hold"><small>Memory</small><span class="bar"><i data-f="mem-bar"></i></span><b data-f="mem"></b></div>
    <div class="hold"><small>Disk</small><span class="bar"><i data-f="disk-bar"></i></span><b data-f="disk"></b></div>
    <div class="hold"><small>Traffic</small><span class="bar"><i data-f="tr-bar"></i></span><b data-f="tr"></b></div>
  </div>
  <div class="gone" data-f="gone"><i class="tar" data-f="mark"></i><span data-f="gone-t"></span></div>
  <div class="card-foot" data-f="foot"></div>`

function fillCard(el: HTMLElement, n: Node) {
  const f = (k: string) => el.querySelector(`[data-f="${k}"]`) as HTMLElement
  const lv = level(n), m = n.metrics
  el.dataset.level = lv
  f("dia").dataset.level = lv
  f("where").textContent = [n.country, n.group, n.public === false ? "Private" : ""].filter(Boolean).join(" · ")
  f("state").textContent = stateWord(n)
  if (f("name").textContent !== n.name) {
    f("name").textContent = n.name
    f("name").title = n.name
  }
  f("body").hidden = f("holds").hidden = !m
  f("gone").hidden = !!m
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
    setBar(f("tr-bar"), n.traffic_limit > 0 ? pct(n.month_used, n.traffic_limit) : 0)
    f("tr").textContent = bytes(n.month_used, n.traffic_base)
  } else {
    f("mark").className = lv === "idle" ? "dia" : "tar"
    if (lv === "idle") f("mark").dataset.level = "idle"
    f("gone-t").textContent = n.online ? "Connected, awaiting its first report" : n.last_seen_ago != null ? `Signal lost ${ago(n.last_seen_ago)} ago` : "Added, no agent has connected yet"
  }
  const d = n.expires_in
  const ex = d == null ? null : d < 0 ? ["crit", `Expired ${-d}d`] : d === 0 ? ["warn", "Expires today"] : d <= 7 ? ["warn", `${d}d left`] : ["", d > 365 ? `${(d / 365).toFixed(1)}y left` : `${d}d left`]
  const p = S.config.show_price ? price(n.price, n.currency, n.billing_cycle) : ""
  html(f("foot"), [
    m ? `<span>Up ${uptime(m.uptime)}</span>` : "",
    ex ? `<span class="${ex[0]}">${ex[1]}</span>` : "",
    p ? `<span>${esc(p)}</span>` : "",
  ].join(""))
}

export function renderManifest() {
  const groups = groupsOf(S.nodes)
  // Some nodes grouped and some not: the rest need a tab of their own.
  const loose = groups.length > 0 && S.nodes.some((n) => !n.group)
  if (tab.kind === "group" && !groups.includes(tab.name)) tab = { kind: "all" }
  if (tab.kind === "none" && !loose) tab = { kind: "all" }
  const tabs: [Tab, string][] = [[{ kind: "all" }, "All"], ...groups.map((g): [Tab, string] => [{ kind: "group", name: g }, g]), ...(loose ? [[{ kind: "none" }, "Ungrouped"] as [Tab, string]] : [])]
  tabsEl.hidden = !groups.length
  html(tabsEl, tabs.map(([t, label], i) => {
    const on = t.kind === tab.kind && (t.kind !== "group" || (tab.kind === "group" && tab.name === t.name))
    return `<button type="button" role="tab" data-i="${i}" aria-selected="${on}">${esc(label)}<sup>${S.nodes.filter((n) => inTab(n, t)).length}</sup></button>`
  }).join(""))
  tabsEl.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b) return
    tab = tabs[Number(b.dataset.i)][0]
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
    .map((k) => `<button type="button" class="word" data-status="${k}" aria-pressed="${status === k}">${{ attention: "Attention", offline: "Offline", idle: "Awaiting" }[k]}<sup>${count[k]}</sup></button>`).join(""))

  const shown = S.nodes.filter(matches)
  $(".empty").hidden = shown.length > 0 || !S.nodes.length
  for (const [id, el] of cardEls) {
    if (!S.byId.has(id)) {
      el.remove()
      cardEls.delete(id)
    }
  }
  const keep = new Set(shown.map((n) => n.id))
  for (const [id, el] of cardEls) if (!keep.has(id)) el.remove()
  shown.forEach((n, i) => {
    let el = cardEls.get(n.id)
    if (!el) {
      el = document.createElement("article")
      el.className = "card"
      el.tabIndex = 0
      el.dataset.id = String(n.id)
      el.innerHTML = CARD
      el.style.animationDelay = `${Math.min(i, 16) * 30}ms`
      cardEls.set(n.id, el)
    }
    if (cardsEl.children[i] !== el) cardsEl.insertBefore(el, cardsEl.children[i] ?? null)
    fillCard(el, n)
  })

  // The line under the heading follows the group shown, as the figures should.
  const inGroup = S.nodes.filter((n) => inTab(n))
  let up = 0, dn = 0
  for (const n of inGroup) if (n.metrics) { up += n.metrics.net_tx; dn += n.metrics.net_rx }
  const soon = inGroup.filter((n) => n.expires_in != null && n.expires_in >= 0 && n.expires_in <= 7).length
  K("man-line").textContent = [
    `${inGroup.filter((n) => n.online).length} of ${inGroup.length} online`,
    `↑ ${rate(up)} ↓ ${rate(dn)}`,
    soon && `${soon} expiring within a week`,
  ].filter(Boolean).join(" · ")
}

/** Shows the nodes behind one part of the title's sentence. */
export function showOnly(f: string) {
  tab = { kind: "all" }
  status = f as typeof status
  query = findEl.value = ""
  renderManifest()
  $("#nodes").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" })
}

export function initManifest() {
  statusEl.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button")
    if (!b) return
    status = status === b.dataset.status ? "" : (b.dataset.status as typeof status)
    renderManifest()
  })
  findEl.addEventListener("input", () => {
    query = findEl.value.trim().toLowerCase()
    renderManifest()
  })
  cardsEl.addEventListener("click", (e) => {
    const c = (e.target as Element).closest<HTMLElement>(".card")
    if (c) openNode(Number(c.dataset.id))
  })
  cardsEl.addEventListener("keydown", (e) => {
    const c = (e.target as Element).closest<HTMLElement>(".card")
    if (c && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault()
      openNode(Number(c.dataset.id))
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
      renderManifest()
    }
  }, true)
}
