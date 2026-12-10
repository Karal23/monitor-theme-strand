// The page's words, in English (the design's own) and Simplified Chinese. A
// visitor's choice is kept; until there is one, the browser's language decides.
// Pure at import, so format.ts and nodes.ts -- and their tests under Node -- read it.

export type Lang = "en" | "zh"
export const LANGS: Lang[] = ["en", "zh"]

let cur: Lang = "en"
export const lang = () => cur
export const setLang = (l: Lang) => { cur = l }
/** The language a visitor gets before choosing: Chinese for a browser set to any Chinese. */
export const guessLang = (prefs: readonly string[]): Lang => (/^zh\b/i.test(prefs[0] ?? "") ? "zh" : "en")

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const EN = {
  langName: "EN",
  // the page's fixed labels, by data-i18n key
  status: "Status", network: "Network", manifest: "Manifest", record: "Record",
  nodes: "Nodes", upload: "Upload", download: "Download", thisMonth: "This month", begin: "Begin",
  groups: "Groups", search: "Search", searchNodes: "Search nodes",
  node: "Node", cpu: "CPU", memory: "Memory", disk: "Disk", traffic: "Traffic", expires: "Expires", plan: "Plan",
  noMatch: "No nodes match", reading: "Reading the record", readingLine: "Reading the record.",
  presence: "Presence · Signal", log: "Log",
  chapters: "Chapters", weather: "Weather", language: "Language", signIn: "Sign in", admin: "Admin",
  live: "Live", stale: "Stale",
  sky: { auto: "Auto", rain: "Rain", clear: "Clear" },

  // the foot of the screen
  date: (d: Date) => `${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()]} · ${String(d.getDate()).padStart(2, "0")} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getFullYear()}`,
  updated: (t: string) => `Updated ${t}`,

  // the title's sentence
  disconnected: (n: number) => `${n} disconnected`,
  awaitingN: (n: number) => `${n} awaiting`,
  attentionN: (n: number) => `${n} need${n > 1 ? "" : "s"} attention`,
  private: "This status page is private",
  waitingHub: "Waiting for the hub",
  noNodes: "No nodes yet",
  allConnected: (n: number) => `All ${n} nodes connected`,

  // a node's state
  online: "Online", connected: "Connected", offlineFor: (ago: string) => `Offline · ${ago}`, notConnected: "Not connected",
  awaiting: "Awaiting", awaitingFirst: "Awaiting first report", upFor: (u: string) => `Up ${u}`, hidden: "Private",
  expired: "Expired", expiresToday: "Expires today", expiresIn: (d: number) => `Expires in ${d}d`,
  trafficPct: (p: number) => `Traffic ${p}%`, cpuPct: (p: number) => `CPU ${p}%`,
  memPct: (p: number) => `Memory ${p}%`, diskPct: (p: number) => `Disk ${p}%`,

  // the manifest
  expiredFor: (d: number) => `Expired ${d}d`, yearsLeft: (y: string) => `${y}y left`, daysLeft: (d: number) => `${d}d left`,
  meter: { cpu: "CPU", mem: "MEM", disk: "DISK", month: "MONTH" },
  trafficOf: (used: string, limit: string) => `${used} of ${limit} this month`,
  goneAwaiting: "Connected, awaiting its first report",
  goneLost: (ago: string) => `Signal lost ${ago} ago`,
  goneNever: "Added, no agent has connected yet",
  all: "All", ungrouped: "Ungrouped",
  filter: { attention: "Attention", offline: "Offline", idle: "Awaiting" },
  viewMore: "View more", nMore: (n: number) => `${n} more`, showLess: "Show less", nNodes: (n: number) => `${n} nodes`,
  onlineOf: (on: number, all: number) => `${on} of ${all} online`,
  expiringWeek: (n: number) => `${n} expiring within a week`,

  // the map
  andMore: (name: string, n: number) => `${name} · ${n} more`,
  lost: "Lost", unplaced: "Unplaced",
  netLine: (on: number, all: number, regions: number) => `${on} of ${all} nodes connected across ${plural(regions, "region", "regions")}.`,

  // an opened node
  prevNode: "Previous node", nextNode: "Next node", close: "Close",
  now: "Now", load: "Load", history: "History", system: "System", swap: "Swap", latency: "Latency",
  cpuLoad: (l: string) => `CPU · load ${l}`, none: "None",
  today: "Today", month: "Month", allTime: "All time", resets: "Resets", resetDay: (d: number) => `Day ${d} of each month`,
  expiredAgo: (d: number) => `expired ${d}d ago`, todayLower: "today",
  kernel: "Kernel", processor: "Processor", uptime: "Uptime", sessions: "Sessions",
  sessionsOf: (tcp: number, udp: number, procs: number) => `${tcp} TCP · ${udp} UDP · ${procs} processes`,
  lastSeen: "Last seen", ago: (a: string) => `${a} ago`, remark: "Remark", agent: "Agent",
  readingShort: "Reading", loss: (p: string) => `${p}% loss`,
  avgPeak: (avg: string, peak: string) => `avg ${avg} · peak ${peak}`, noData: "No data",

  // the record
  wday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  span: (h: number) => (h < 48 ? plural(h, "hour", "hours") : `${Math.round(h / 24)} days`),
  withoutReports: (d: string) => `${d} without reports`,
  lostContact: (d: string) => `Lost contact · dark for ${d}`,
  daysAgo: (d: number) => `${d}d ago`, inDays: (d: number) => `In ${d}d`,
  planExpired: "Plan expired", planToday: "Plan expires today", planIn: (d: number) => `Plan expires in ${d} days`,
  quiet: "Nothing to report. Every node kept in touch.",
  recNow: "Now", recUptime: "Uptime", availability: "Availability", incidents: "Incidents", latencyMedian: "Latency · median",
  recLine: (p: string, span: string) => `Nodes reported for ${p} of the last ${span}.`,
  noRecord: "No record yet", noRecordLine: "No record yet.",
  reported: (p: string) => `${p}% reported`, missing: (d: string) => `${d} missing`,

  // the hub's answers, when there is none
  unreachable: (s: number) => `The hub can't be reached (HTTP ${s})`,
  blocked: (s: number) => `Request blocked (HTTP ${s})`,
  notStatus: "The hub answered with something other than status data",
  offline: "The network is unreachable",
}

type Dict = typeof EN

const ZH: Dict = {
  langName: "中文",
  status: "状态", network: "网络", manifest: "清单", record: "记录",
  nodes: "节点", upload: "上传", download: "下载", thisMonth: "本月流量", begin: "开始",
  groups: "分组", search: "搜索", searchNodes: "搜索节点",
  node: "节点", cpu: "CPU", memory: "内存", disk: "硬盘", traffic: "流量", expires: "到期", plan: "套餐",
  noMatch: "没有符合条件的节点", reading: "正在读取记录", readingLine: "正在读取记录。",
  presence: "在线 · 信号", log: "日志",
  chapters: "章节", weather: "天气", language: "语言", signIn: "登录", admin: "管理",
  live: "实时", stale: "停滞",
  sky: { auto: "自动", rain: "雨天", clear: "晴天" },

  date: (d: Date) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 星期${"日一二三四五六"[d.getDay()]}`,
  updated: (t: string) => `更新于 ${t}`,

  disconnected: (n: number) => `${n} 个掉线`,
  awaitingN: (n: number) => `${n} 个待接入`,
  attentionN: (n: number) => `${n} 个需要留意`,
  private: "此状态页未公开",
  waitingHub: "正在等待 hub",
  noNodes: "还没有节点",
  allConnected: (n: number) => `${n} 个节点全部在线`,

  online: "在线", connected: "已连接", offlineFor: (ago: string) => `离线 · ${ago}`, notConnected: "未接入",
  awaiting: "等待上报", awaitingFirst: "等待第一次上报", upFor: (u: string) => `已运行 ${u}`, hidden: "未公开",
  expired: "已过期", expiresToday: "今天到期", expiresIn: (d: number) => `${d} 天后到期`,
  trafficPct: (p: number) => `流量 ${p}%`, cpuPct: (p: number) => `CPU ${p}%`,
  memPct: (p: number) => `内存 ${p}%`, diskPct: (p: number) => `硬盘 ${p}%`,

  expiredFor: (d: number) => `已过期 ${d} 天`, yearsLeft: (y: string) => `剩 ${y} 年`, daysLeft: (d: number) => `剩 ${d} 天`,
  meter: { cpu: "CPU", mem: "内存", disk: "硬盘", month: "本月" },
  trafficOf: (used: string, limit: string) => `本月 ${used} / ${limit}`,
  goneAwaiting: "已连接，等待第一次上报",
  goneLost: (ago: string) => `${ago}前失去信号`,
  goneNever: "已添加，还没有探针接入",
  all: "全部", ungrouped: "未分组",
  filter: { attention: "需留意", offline: "离线", idle: "待接入" },
  viewMore: "查看更多", nMore: (n: number) => `还有 ${n} 个`, showLess: "收起", nNodes: (n: number) => `共 ${n} 个`,
  onlineOf: (on: number, all: number) => `${all} 个中 ${on} 个在线`,
  expiringWeek: (n: number) => `${n} 个一周内到期`,

  andMore: (name: string, n: number) => `${name} · 另 ${n} 处`,
  lost: "失联", unplaced: "未定位",
  netLine: (on: number, all: number, regions: number) => `${all} 个节点中 ${on} 个在线，分布在 ${regions} 个地区。`,

  prevNode: "上一个节点", nextNode: "下一个节点", close: "关闭",
  now: "实时", load: "负载", history: "历史", system: "系统", swap: "交换", latency: "延迟",
  cpuLoad: (l: string) => `CPU · 负载 ${l}`, none: "无",
  today: "今天", month: "本月", allTime: "累计", resets: "重置", resetDay: (d: number) => `每月 ${d} 日`,
  expiredAgo: (d: number) => `已过期 ${d} 天`, todayLower: "今天",
  kernel: "内核", processor: "处理器", uptime: "运行时间", sessions: "连接",
  sessionsOf: (tcp: number, udp: number, procs: number) => `${tcp} TCP · ${udp} UDP · ${procs} 个进程`,
  lastSeen: "最后上报", ago: (a: string) => `${a}前`, remark: "备注", agent: "探针版本",
  readingShort: "读取中", loss: (p: string) => `丢包 ${p}%`,
  avgPeak: (avg: string, peak: string) => `平均 ${avg} · 峰值 ${peak}`, noData: "没有数据",

  wday: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
  span: (h: number) => (h < 48 ? `${h} 小时` : `${Math.round(h / 24)} 天`),
  withoutReports: (d: string) => `${d}没有上报`,
  lostContact: (d: string) => `失去联系 · 已中断 ${d}`,
  daysAgo: (d: number) => `${d} 天前`, inDays: (d: number) => `${d} 天后`,
  planExpired: "套餐已过期", planToday: "套餐今天到期", planIn: (d: number) => `套餐 ${d} 天后到期`,
  quiet: "没有可记的事。每个节点都保持着联系。",
  recNow: "现在", recUptime: "在线率", availability: "可用率", incidents: "中断", latencyMedian: "延迟 · 中位数",
  recLine: (p: string, span: string) => `过去 ${span}里，节点有 ${p} 的时间在上报。`,
  noRecord: "还没有记录", noRecordLine: "还没有记录。",
  reported: (p: string) => `上报 ${p}%`, missing: (d: string) => `缺 ${d}`,

  unreachable: (s: number) => `连不上 hub（HTTP ${s}）`,
  blocked: (s: number) => `请求被拦截（HTTP ${s}）`,
  notStatus: "hub 返回的不是状态数据",
  offline: "网络不通",
}

/** The words in the current language: `T.nodes`, `T.disconnected(3)`. */
export const T = new Proxy(EN, { get: (_, k) => (cur === "zh" ? ZH : EN)[k as keyof Dict] }) as Readonly<Dict>
