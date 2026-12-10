// Reading the hub: one request helper, and the live feed of nodes over the
// WebSocket with polling beneath it.

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * Every error the hub answers is one line of plain text written for the reader.
 * Anything else came from something in front of it -- a proxy's error page, a
 * CDN's challenge, an empty 502 -- and is described by its status instead.
 */
async function failure(res: Response): Promise<ApiError> {
  const text = res.headers.get("content-type")?.startsWith("text/plain") ? (await res.text()).trim() : ""
  return new ApiError(res.status, text || (res.status >= 500 ? `The hub can't be reached (HTTP ${res.status})` : `Request blocked (HTTP ${res.status})`))
}

// A request over a connection that died without closing (a phone's NAT forgot
// it) hangs until TCP gives up. Twenty seconds is far beyond a healthy answer;
// every request here is a GET, so a timed-out one is simply sent again.
const TIMEOUT = 20_000
const RETRIES = 4

export async function api<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`/api${path}`, { signal: AbortSignal.timeout(TIMEOUT) })
      if (!res.ok) throw await failure(res)
      // A 200 carrying HTML is a proxy's page, not the hub's JSON.
      return (await res.json().catch((e) => {
        throw e instanceof SyntaxError ? new ApiError(res.status, "The hub answered with something other than status data") : e
      })) as T
    } catch (e) {
      if (e instanceof ApiError) throw e
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")
      if (!timedOut || attempt === RETRIES) throw new ApiError(0, "The network is unreachable")
    }
  }
}

/** A pushed frame as text: a gzipped one arrives as a Blob. */
const frameText = (data: string | Blob) =>
  typeof data === "string" ? data : new Response(data.stream().pipeThrough(new DecompressionStream("gzip"))).text()

const POLL = 5_000 // while the socket is down, as the official theme polls
const RETRY = 15_000 // before trying the socket again, a full hub answers 503
const SILENT = 10_000 // a socket that has pushed nothing for this long is dead

/**
 * Live nodes. The hub pushes a snapshot every two seconds over /api/ws, gzipped
 * where the browser can unpack it; when the socket cannot open (a full hub
 * refuses anonymous sockets past a thousand) or goes quiet, /api/nodes is polled
 * and the socket retried. A hidden page drops both -- phones suspend it and cut
 * its connections silently -- and discards anything it had in flight; coming
 * back fetches at once and reconnects.
 */
export function feed(onNodes: (raw: unknown[]) => void, onError: (e: ApiError) => void) {
  let socket: WebSocket | null = null
  let poll = 0, retry = 0, silent = 0
  let epoch = 0

  const fetchOnce = () => {
    const started = epoch
    api<{ nodes: unknown[] }>("/nodes")
      .then((d) => { if (started === epoch) onNodes(d.nodes) })
      .catch((e: ApiError) => { if (started === epoch) onError(e) })
  }
  const startPoll = () => { if (!poll) poll = window.setInterval(fetchOnce, POLL) }
  const stopPoll = () => { clearInterval(poll); poll = 0 }

  const connect = () => {
    clearTimeout(retry)
    const gzip = typeof DecompressionStream === "function" ? "?gzip" : ""
    const s = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws${gzip}`)
    socket = s
    // Unpacking is asynchronous and a later frame may finish first, so frames
    // are handled one after another.
    let decoded = Promise.resolve()
    const quiet = () => { clearTimeout(silent); silent = window.setTimeout(() => s.close(), SILENT) }
    s.onopen = quiet
    s.onmessage = (event) => {
      decoded = decoded
        .then(async () => {
          const text = await frameText(event.data)
          if (socket !== s || s.readyState !== WebSocket.OPEN) return // closed while unpacking
          const d = JSON.parse(text) as { nodes?: unknown[] }
          if (!Array.isArray(d.nodes)) return
          onNodes(d.nodes)
          stopPoll()
          quiet() // only a frame that unpacks counts as the socket being alive
        })
        .catch((e) => console.warn(e))
    }
    s.onclose = () => {
      if (socket !== s) return
      socket = null
      clearTimeout(silent)
      startPoll()
      retry = window.setTimeout(connect, RETRY)
    }
  }

  const stop = () => {
    epoch++
    stopPoll()
    clearTimeout(retry)
    clearTimeout(silent)
    const s = socket
    socket = null
    s?.close()
  }
  const start = () => {
    fetchOnce()
    connect()
  }

  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()))
  if (!document.hidden) start()
}
