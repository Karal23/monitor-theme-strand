// The hub's public shapes, as a theme receives them. Field definitions live in the
// hub's src/api.rs; every key is treated as possibly absent on an older hub, which
// `normalize` (lib/nodes.ts) settles once, so the rest of the theme reads these.

export type Metrics = {
  uptime: number
  cpu: number
  load: [number, number, number]
  mem_total: number
  mem_used: number
  swap_total: number
  swap_used: number
  disk_total: number
  disk_used: number
  net_rx: number
  net_tx: number
  tcp: number
  udp: number
  procs: number
}

export type Node = {
  id: number
  name: string
  public: boolean
  online: boolean
  country: string
  group: string
  public_remark: string
  /** The operator's private note: only in the frame a signed-in operator receives. */
  remark?: string
  last_seen: number
  /** Seconds since the last report on the hub's clock; null when never seen. */
  last_seen_ago: number | null
  metrics: Metrics | null
  os: string
  kernel: string
  arch: string
  virt: string
  cpu_name: string
  cpu_cores: number
  mem_total: number
  agent_version: string
  price: number
  currency: string
  billing_cycle: string
  expires_at: string | null
  /** Days left on the provider's calendar; negative once past, null without a date. */
  expires_in: number | null
  traffic_limit: number
  /** How this node's provider counts a GB. */
  traffic_base: 1000 | 1024
  traffic_mode: string
  traffic_reset_day: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  month_used: number
  day_rx: number
  day_tx: number
}

export type Me = {
  authed: boolean
  public_page: boolean
  site_name: string
  history_days: number
}

export type MetricRow = {
  ts: number
  minutes?: number
  cpu: number
  cpu_max?: number
  mem_used: number
  net_rx: number
  net_tx: number
}

export type PingRow = { ts: number; task_id: number; latency: number | null; loss?: number }

export type History = {
  metrics: MetricRow[]
  ping: PingRow[]
  probes: Record<string, string>
  loss: Record<string, number>
  step: number
}
