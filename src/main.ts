// Strand: a status page for monitor (https://github.com/monitor-probe/monitor).
// The settings, the site and the nodes are asked for together; the page draws
// from whichever arrives, and redraws on every push.
import "./style.css"
import { ApiError, api, feed } from "./lib/api.ts"
import { loadConfig } from "./lib/config.ts"
import { K, $ } from "./lib/dom.ts"
import { T } from "./lib/i18n.ts"
import { normalize } from "./lib/nodes.ts"
import { S } from "./state.ts"
import type { Me } from "./types.ts"
import { closeNode, drawHistory, initDossier, relangDossier, retitle, route, updateDossier } from "./ui/dossier.ts"
import { initHud, initLang, layoutChapters } from "./ui/hud.ts"
import { closePick, drawMap, initMap, renderMap } from "./ui/map.ts"
import { initManifest, relangManifest, renderManifest } from "./ui/manifest.ts"
import { initRecord, recordReady, renderRecord } from "./ui/record.ts"
import { renderNotice, renderTitle } from "./ui/title.ts"
import { applyConfig, initWorld, resizeWorld, syncSky } from "./ui/world.ts"

let dirty = false

function render() {
  dirty = false
  renderTitle()
  if (S.config.show_map) renderMap()
  renderManifest()
  renderRecord()
  updateDossier()
  syncSky()
}

function receive(raw: unknown[]) {
  const now = Date.now()
  const nodes = raw.filter((n): n is Record<string, any> => !!n && typeof n === "object").map((n) => normalize(n, now / 1000))
  // A break in the pushes (a hidden page, a dropped socket) breaks the rate lines too.
  const gap = S.last && now - S.last > 6000
  S.nodes = nodes
  S.byId = new Map(nodes.map((n) => [n.id, n]))
  const seen = nodes.filter((n) => n.online && n.last_seen > 0).map((n) => n.last_seen)
  if (seen.length) S.skew = Math.max(...seen) - now / 1000
  for (const id of S.live.keys()) if (!S.byId.has(id)) S.live.delete(id)
  for (const n of nodes) {
    const a = S.live.get(n.id) ?? []
    if (gap) a.push(null)
    a.push(n.metrics ? { rx: n.metrics.net_rx, tx: n.metrics.net_tx } : null)
    while (a.length > 90) a.shift()
    S.live.set(n.id, a)
  }
  S.last = now
  S.error = ""
  const first = !S.ready
  S.ready = true
  if (document.hidden) dirty = true
  else render()
  if (first) {
    route()
    recordReady()
  }
}

function fail(e: ApiError) {
  S.error = e.status === 401 ? "private" : "down"
  S.errorText = e.message
  if (!S.nodes.length) renderTitle()
}

function setSite(name: string) {
  S.site = name || "Monitor"
  K("site").textContent = S.site
  K("where").textContent = S.site
  retitle()
}

/** Everything written so far, again in the language just chosen. */
function relang() {
  renderTitle()
  syncSky()
  if (!S.ready) return
  if (S.config.show_map) renderMap(true)
  relangManifest()
  renderRecord()
  relangDossier()
}

// Chapters the operator turned off are not built at all.
function applyChapters() {
  $("#network").hidden = !S.config.show_map
  $("#record").hidden = !S.config.show_record
  layoutChapters()
}

initLang(relang)
initWorld()
initHud()
initMap()
initManifest()
initDossier(() => S.site)
applyChapters()

// Settings, site and nodes are requested together. Until the settings arrive the
// defaults apply; the record waits for them, so a chapter turned off is never fetched for.
loadConfig().then((c) => {
  S.config = c
  applyChapters()
  renderNotice()
  applyConfig()
  initRecord(c.show_record)
  if (S.ready) render()
})
drawMap()
feed(receive, fail)
api<Me>("/me").then((me) => {
  S.days = me.history_days || 7 // hubs before 1.3.2 gave anonymous visitors a week
  S.authed = !!me.authed
  setSite(me.site_name)
  // A deep link may open before /me arrives; rebuild its history ranges now.
  if (S.ready) route()
  if (me.authed) K("admin").textContent = T.admin
  else if (me.public_page === false) fail(new ApiError(401, ""))
}).catch(fail)

document.addEventListener("visibilitychange", () => { if (!document.hidden && dirty) render() })
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !closePick()) closeNode()
})
let resizing = 0
window.addEventListener("resize", () => {
  clearTimeout(resizing)
  resizing = window.setTimeout(() => {
    resizeWorld()
    if (S.config.show_map) {
      drawMap()
      renderMap(true)
    }
    renderManifest() // a screenful is a different number of rows
    renderRecord()
    updateDossier()
    drawHistory()
  }, 150)
})
// Text on the canvases is laid out again once Jost has arrived.
document.fonts?.ready.then(() => {
  if (S.ready && S.config.show_map) renderMap(true)
  drawHistory()
})
