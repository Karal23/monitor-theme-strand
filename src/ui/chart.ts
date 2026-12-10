// One time series in the dossier: hairline grid, thin lines that glow, a fill
// that fades, gaps where the node was silent, a readout that follows the pointer.
import { clamp, sizeCanvas } from "../lib/dom.ts"
import { hhmm, mmdd } from "../lib/format.ts"
import { T } from "../lib/i18n.ts"

export type Series = { name: string; color: string; glow?: boolean; fill?: boolean; pts: [number, number | null][]; band?: [number, number, number | undefined][] }
export type Spec = {
  t0: number; t1: number; step: number; max?: number
  axis: (v: number) => string; fmt: (v: number) => string
  series: Series[]; lost?: number[]
}

export function plot(box: HTMLElement, spec: Spec) {
  const cv = box.querySelector("canvas") as HTMLCanvasElement
  const out = box.querySelector(".chart-h span") as HTMLElement
  const { c, W, H } = sizeCanvas(cv)
  const top = 6, bottom = H - 16, left = 0, right = W - 40
  let max = spec.max ?? 0
  if (!max) {
    let m = 0
    for (const s of spec.series) for (const [, v] of s.pts) if (v != null) m = Math.max(m, v)
    const e = Math.pow(10, Math.floor(Math.log10(m || 1)))
    max = [1, 2, 2.5, 5, 10].map((k) => k * e).find((v) => v >= m * 1.08) || m || 1
  }
  const X = (t: number) => left + ((t - spec.t0) / (spec.t1 - spec.t0)) * (right - left)
  const Y = (v: number) => bottom - (clamp(v, 0, max) / max) * (bottom - top)
  const long = spec.t1 - spec.t0 > 86400 * 2
  const tf = (s: number) => (long ? mmdd(s * 1000) : hhmm(s * 1000))
  // Runs of points without a gap; a gap is a missing value or a silence of more than two steps.
  const runs = (pts: [number, number | null][]) => {
    const all: [number, number][][] = []
    let cur: [number, number][] = []
    let prev: number | null = null
    for (const [t, v] of pts) {
      if (v == null || (prev != null && t - prev > spec.step * 2.5)) {
        if (cur.length) all.push(cur)
        cur = []
      }
      if (v != null) cur.push([X(t), Y(v)])
      prev = t
    }
    if (cur.length) all.push(cur)
    return all
  }
  const paths = spec.series.map((s) => ({ s, rs: runs(s.pts) }))
  const values = (s: Series) => s.pts.map(([, v]) => v).filter((v): v is number => v != null)
  const summary = () => {
    if (spec.series.length === 1) {
      const vs = values(spec.series[0])
      return vs.length ? T.avgPeak(spec.fmt(vs.reduce((a, b) => a + b, 0) / vs.length), spec.fmt(Math.max(...vs))) : T.noData
    }
    return spec.series.map((s) => {
      const last = [...s.pts].reverse().find(([, v]) => v != null)
      return `${s.name} ${last && last[1] != null ? spec.fmt(last[1]) : "—"}`
    }).join("  ")
  }

  const paint = (hx: number | null) => {
    c.clearRect(0, 0, W, H)
    c.font = "400 9px Jost, sans-serif"
    c.textBaseline = "middle"
    for (const f of [0, 0.5, 1]) {
      const y = Math.round(Y(max * f)) + 0.5
      c.strokeStyle = f ? "rgba(150, 185, 240, .08)" : "rgba(150, 185, 240, .22)"
      c.beginPath(); c.moveTo(left, y); c.lineTo(right, y); c.stroke()
      if (f) {
        c.fillStyle = "rgba(154, 170, 192, .85)"
        c.textAlign = "left"
        c.fillText(spec.axis(max * f), right + 6, y)
      }
    }
    c.textBaseline = "alphabetic"
    c.fillStyle = "rgba(111, 127, 151, .95)"
    for (const [t, a] of [[spec.t0, "left"], [(spec.t0 + spec.t1) / 2, "center"], [spec.t1, "right"]] as const) {
      c.textAlign = a
      c.fillText(tf(t), X(t), H - 2)
    }
    for (const { s, rs } of paths) {
      const hi = s.band?.filter((b): b is [number, number, number] => b[2] != null) ?? []
      if (hi.length > 1) { // the peaks inside each bucket, as a faint band above the mean
        c.fillStyle = "rgba(143, 184, 255, .08)"
        c.beginPath()
        hi.forEach(([t, , m], i) => (i ? c.lineTo(X(t), Y(m)) : c.moveTo(X(t), Y(m))))
        for (let i = hi.length - 1; i >= 0; i--) c.lineTo(X(hi[i][0]), Y(hi[i][1]))
        c.closePath()
        c.fill()
      }
      for (const r of rs) {
        if (s.fill && r.length > 1) {
          const g = c.createLinearGradient(0, top, 0, bottom)
          g.addColorStop(0, "rgba(58, 116, 220, .28)")
          g.addColorStop(1, "rgba(58, 116, 220, 0)")
          c.fillStyle = g
          c.beginPath()
          c.moveTo(r[0][0], bottom)
          for (const [x, y] of r) c.lineTo(x, y)
          c.lineTo(r[r.length - 1][0], bottom)
          c.closePath()
          c.fill()
        }
        c.beginPath()
        r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
        if (r.length === 1) c.rect(r[0][0] - 0.5, r[0][1] - 0.5, 1, 1)
        c.strokeStyle = s.color
        c.lineWidth = 1.15
        c.shadowColor = "rgba(80, 140, 255, .85)"
        c.shadowBlur = s.glow ? 6 : 0
        c.stroke()
        c.shadowBlur = 0
      }
    }
    if (spec.lost) { // a probe that got no answer: a rust tick on the axis
      c.fillStyle = "rgba(208, 87, 76, .8)"
      for (const t of spec.lost) c.fillRect(Math.round(X(t)), bottom - 4, 1, 4)
    }
    if (hx != null) {
      c.strokeStyle = "rgba(143, 184, 255, .5)"
      c.beginPath(); c.moveTo(Math.round(hx) + 0.5, top); c.lineTo(Math.round(hx) + 0.5, bottom); c.stroke()
    }
  }
  paint(null)
  out.textContent = summary()
  cv.onmousemove = (e) => {
    const x = e.clientX - cv.getBoundingClientRect().left
    if (x < left || x > right) return leave()
    const t = spec.t0 + ((x - left) / (right - left)) * (spec.t1 - spec.t0)
    paint(x)
    const near = spec.series.map((s) => {
      let best: [number, number | null] | null = null
      for (const p of s.pts) if (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p
      return [s, best && Math.abs(best[0] - t) <= spec.step * 1.5 ? best : null] as const
    })
    const when = near.find(([, p]) => p)?.[1]?.[0]
    out.textContent = `${when ? `${tf(when)}${long ? ` ${hhmm(when * 1000)}` : ""} · ` : ""}${near
      .map(([s, p]) => `${spec.series.length > 1 ? `${s.name} ` : ""}${p && p[1] != null ? spec.fmt(p[1]) : "—"}`).join("  ")}`
  }
  const leave = () => {
    paint(null)
    out.textContent = summary()
  }
  cv.onmouseleave = leave
}
