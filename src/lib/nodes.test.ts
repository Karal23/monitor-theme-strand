import { setLang } from "./i18n.ts"
import { concern, daysUntil, expiryFirst, groupsOf, level, normalize, stateWord } from "./nodes.ts"
import { done, eq } from "./test.ts"

const metrics = {
  uptime: 100, cpu: 10, load: [0.1, 0.1, 0.1], mem_total: 100, mem_used: 10, swap_total: 0, swap_used: 0,
  disk_total: 100, disk_used: 10, net_rx: 1, net_tx: 1, tcp: 1, udp: 1, procs: 1,
}
const base = {
  id: 1, name: "a", public: true, online: true, country: "jp", group: "", last_seen: 1000, last_seen_ago: 0, metrics,
  expires_in: null, expires_at: null, traffic_limit: 0, traffic_base: 1024, month_rx: 0, month_tx: 0, month_used: 0,
}
const node = (over: Record<string, unknown> = {}) => normalize({ ...base, ...over }, 2000)

// the three states every theme must handle
eq(level(node()), "ok", "online and reporting")
eq(level(node({ online: false, metrics: null })), "crit", "offline")
eq(level(node({ metrics: null })), "idle", "connected, not yet reported")
eq(level(node({ metrics: { ...metrics, cpu: "x" } })), "idle", "a malformed report loses its metrics, not the page")
eq(level(node({ metrics: { ...metrics, load: [1, 2] } })), "idle", "a short load array is malformed")

// why a node needs a look, the most pressing first
eq(concern(node({ expires_in: 0, metrics: { ...metrics, cpu: 99 } })), "Expires today", "expiry before load")
eq(concern(node({ expires_in: -2 })), "Expired", "expired")
eq(concern(node({ traffic_limit: 100, month_used: 95 })), "Traffic 95%", "traffic near its limit")
eq(concern(node({ metrics: { ...metrics, mem_used: 95 } })), "Memory 95%", "memory")
eq(concern(node({ metrics: { ...metrics, disk_used: 91 } })), null, "disk under 92% is fine")
eq(concern(node({ online: false, metrics: null, expires_in: 0 })), null, "an offline node's concern is being offline")
eq(stateWord(node({ online: false, metrics: null, last_seen_ago: 5 * 3600 })), "Offline · 5h", "offline for")
eq(stateWord(node({ online: false, metrics: null, last_seen_ago: null })), "Not connected", "never seen")
eq(level(node({ online: false, metrics: null, last_seen_ago: null })), "idle", "a node never up is not an outage")
eq(stateWord(node({ metrics: null })), "Awaiting", "awaiting")
eq(expiryFirst(node({ expires_in: 2, metrics: { ...metrics, cpu: 99 } })), true, "an expiry is named first")
eq(expiryFirst(node({ expires_in: 5 })), false, "a week out is not a concern yet")

// the same states in Chinese
setLang("zh")
eq(concern(node({ expires_in: 2 })), "2 天后到期", "expiry, in Chinese")
eq(concern(node({ traffic_limit: 100, month_used: 95 })), "流量 95%", "traffic, in Chinese")
eq(stateWord(node({ online: false, metrics: null, last_seen_ago: 5 * 3600 })), "离线 · 5 小时", "offline for, in Chinese")
eq(stateWord(node()), "在线", "online, in Chinese")
setLang("en")

// older hubs: missing keys get their defined fallbacks
{
  const { last_seen_ago: _a, expires_in: _e, traffic_base: _t, month_used: _m, group: _g, ...old } = base
  const n = normalize({ ...old, month_rx: 3, month_tx: 4 }, 2000)
  eq(n.last_seen_ago, 1000, "last_seen_ago from last_seen")
  eq(n.expires_in, null, "no date, no days")
  eq(n.traffic_base, 1024, "traffic in 1024s")
  eq(n.month_used, 7, "month used from in and out")
  eq(n.group, "", "ungrouped")
  eq(n.country, "JP", "country upper-cased")
}
eq(normalize({ ...base, last_seen_ago: null }, 2000).last_seen_ago, null, "null stays never-seen, unlike a missing key")
eq(normalize({ ...base, traffic_base: 1000 }).traffic_base, 1000, "a provider counting in 1000s")

eq(daysUntil("2026-12-12", new Date(2026, 11, 9, 23, 30)), 3, "days to a date")
eq(daysUntil("2026-12-08", new Date(2026, 11, 9)), -1, "a day past")
eq(daysUntil(null), null, "no date")

eq(groupsOf([node({ group: "b" }), node({ group: "" }), node({ group: "a" }), node({ group: "b" })]), ["b", "a"], "groups in node order")

done("nodes")
