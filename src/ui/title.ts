// The title: the site's name, one sentence on the state of things, four figures.
// Each part of the sentence is a link that filters the manifest to those nodes.
import { bytesH, rateH } from "../lib/format.ts"
import { K, html } from "../lib/dom.ts"
import { T } from "../lib/i18n.ts"
import { level } from "../lib/nodes.ts"
import { S } from "../state.ts"

export function renderTitle() {
  const ns = S.nodes
  const on = ns.filter((n) => n.online)
  const lv = ns.map(level)
  const off = lv.filter((l) => l === "crit").length
  const idle = lv.filter((l) => l === "idle").length
  const warn = lv.filter((l) => l === "warn").length
  let up = 0, dn = 0, month = 0
  for (const n of ns) {
    if (n.metrics) {
      up += n.metrics.net_tx
      dn += n.metrics.net_rx
    }
    month += n.month_rx + n.month_tx // across nodes in 1024s: providers' units differ
  }
  html(K("online"), `${on.length}<small>/ ${ns.length}</small>`)
  html(K("up"), rateH(up))
  html(K("down"), rateH(dn))
  html(K("month"), bytesH(month))

  const link = (f: string, lv: string, text: string) => `<button type="button" class="vlink" data-filter="${f}"${lv ? ` data-level="${lv}"` : ""}>${text}</button>`
  const parts: string[] = []
  if (off) parts.push(link("offline", "crit", T.disconnected(off)))
  if (idle) parts.push(link("idle", "", T.awaitingN(idle)))
  if (warn) parts.push(link("attention", "warn", T.attentionN(warn)))
  const sentence = S.error && !ns.length
    ? S.error === "private" ? `${T.private} <i class="sep">·</i> <a href="/admin">${T.signIn}</a>` : T.waitingHub
    : !ns.length ? (S.ready ? T.noNodes : "") : parts.length
      ? parts.map((p, i) => (i < parts.length - 1 ? `<span class="vp">${p} <i class="sep">·</i></span>` : p)).join(" ")
      : T.allConnected(ns.length)
  html(K("verdict"), sentence)
  // Nothing to show (the page is private, the hub is unreachable): the title alone.
  document.body.toggleAttribute("data-empty", (S.ready || !!S.error) && !ns.length)
}

export function renderNotice() {
  const el = K("notice")
  el.textContent = S.config.notice.trim() // plain text, never markup
  el.hidden = !el.textContent
}
