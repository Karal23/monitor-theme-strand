// What every view reads: the nodes as last received, the site, the settings.
import type { Config } from "./lib/config.ts"
import { defaults } from "./lib/config.ts"
import type { Node } from "./types.ts"

export const S = {
  nodes: [] as Node[],
  byId: new Map<number, Node>(),
  /** Throughput per node since the page opened, one sample per push; null marks a gap. */
  live: new Map<number, ({ rx: number; tx: number } | null)[]>(),
  last: 0,
  ready: false,
  error: "" as "" | "private" | "down",
  errorText: "",
  site: "Monitor",
  authed: false,
  days: 7,
  /** Seconds the hub's clock runs ahead of this browser's. */
  skew: 0,
  config: defaults as Config,
}

/**
 * The hub's clock. An online node's last_seen is when the hub took its last
 * report, so the newest of them estimates how far this browser's clock is off;
 * chart windows are measured with it, and a visitor whose clock is hours wrong
 * still sees history where it belongs.
 */
export const hubNow = () => Date.now() / 1000 + S.skew
