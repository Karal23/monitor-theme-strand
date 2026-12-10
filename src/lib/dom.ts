// Small helpers the views share.

export function $<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel)
  if (!el) throw new Error(`missing ${sel}`)
  return el
}
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)]

/** An element by its data-k name, the hooks index.html leaves for text. */
export const K = (k: string) => $(`[data-k="${k}"]`)

/** Text for innerHTML. Everything a node reports or an operator types goes through it. */
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string)

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export const still = matchMedia("(prefers-reduced-motion: reduce)")

/** Per-visitor preferences. Storage can be absent or refuse (private windows). */
export const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k) } catch { return null }
  },
  set(k: string, v: string) {
    try { localStorage.setItem(k, v) } catch { /* not remembered, which is fine */ }
  },
}

export const dprOf = () => Math.min(window.devicePixelRatio || 1, 2)

/** Sizes a canvas to its box at the device's density, reallocating only when the size changed. */
export function sizeCanvas(cv: HTMLCanvasElement, dpr = dprOf()) {
  const W = cv.clientWidth, H = cv.clientHeight
  const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(H * dpr))
  if (cv.width !== w || cv.height !== h) {
    cv.width = w
    cv.height = h
  }
  const c = cv.getContext("2d") as CanvasRenderingContext2D
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { c, W, H }
}

/** Sets a meter's fill; past 75% it turns amber, past 90% rust. */
export function setBar(el: HTMLElement, p: number) {
  el.style.width = `${clamp(p, 0, 100).toFixed(1)}%`
  const l = p >= 90 ? "crit" : p >= 75 ? "warn" : ""
  if (l) el.dataset.level = l
  else delete el.dataset.level
}

/** Replaces markup only when it changed, so hover and focus inside survive a refresh. */
export function html(el: Element, markup: string) {
  if (el.innerHTML !== markup) el.innerHTML = markup
}
