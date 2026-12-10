// The world behind the page: a valley drawn from noise -- sky, four ranges of
// mountains with mist in the valleys, moss or wet rock, a river, boulders, grain
// -- with drifting fog and, in rain, three depths of falling drops. Nothing is a
// picture; it is painted once per size and weather.
//
// The weather follows the network unless set: clear while every node is
// connected, rain once one is lost, heavier the more are.
import { $, $$, K, dprOf, sizeCanvas, smooth, still, store } from "../lib/dom.ts"
import { level } from "../lib/nodes.ts"
import { S } from "../state.ts"

type Weather = "rain" | "clear"
type Sky = "auto" | Weather

function hash2(x: number, y: number, s: number) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function vnoise(x: number, y: number, s: number, period = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const w = (v: number) => (period ? ((v % period) + period) % period : v)
  const a = hash2(w(xi), yi, s), b = hash2(w(xi + 1), yi, s), c = hash2(w(xi), yi + 1, s), d = hash2(w(xi + 1), yi + 1, s)
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x: number, y: number, s: number, oct: number, period = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x * f, y * f, s + o * 17, period * f)
    norm += amp
    f *= 2
    amp *= 0.5
  }
  return sum / norm
}
function ridged(x: number, s: number, oct: number) {
  let sum = 0, amp = 0.5, f = 1, norm = 0
  for (let o = 0; o < oct; o++) {
    const v = 1 - Math.abs(vnoise(x * f, 0.5, s + o * 31) * 2 - 1)
    sum += amp * v * v
    norm += amp
    f *= 2.1
    amp *= 0.52
  }
  return sum / norm
}
type RGB = [number, number, number]
const rgba = ([r, g, b]: RGB, a: number) => `rgba(${r}, ${g}, ${b}, ${a})`

type Scene = {
  sky: string[]; cloud: RGB; cloudA: number; mist: RGB; layers: [string, string][]
  ground: [string, string]; river: RGB; riverA: number; rock: RGB; speck: RGB
}
const SCENES: Record<Weather, Scene> = {
  rain: {
    sky: ["#2b343e", "#47525e", "#6f7b87", "#83909b"], cloud: [22, 27, 34], cloudA: 0.6, mist: [128, 140, 154],
    layers: [["#5f6b78", "#7a8693"], ["#46515e", "#5f6a77"], ["#2f3843", "#424c57"], ["#1f262e", "#2b333c"]],
    ground: ["#1a2027", "#0f1317"], river: [112, 126, 142], riverA: 0.55, rock: [10, 12, 15], speck: [52, 60, 70],
  },
  clear: {
    sky: ["#7f898f", "#a9b2b5", "#d2d7d6", "#dfe3e1"], cloud: [92, 100, 106], cloudA: 0.42, mist: [205, 211, 210],
    layers: [["#8a979a", "#b2bcbc"], ["#5e6f5d", "#86957f"], ["#4a6440", "#62785a"], ["#3e5a33", "#4c6a3d"]],
    ground: ["#4f6f35", "#344c23"], river: [176, 188, 194], riverA: 0.75, rock: [26, 30, 28], speck: [98, 122, 66],
  },
}

let weather: Weather | null = null
let sky: Sky = "auto"

// Each change of weather paints a new canvas over the old one and fades it in.
function paintLand(fade: boolean) {
  if (!weather) return
  const sc = SCENES[weather]
  const old = $$<HTMLCanvasElement>(".world .land")
  const cv = document.createElement("canvas")
  cv.className = "land"
  if (fade) cv.style.opacity = "0"
  old[old.length - 1].after(cv)
  const { c, W, H } = sizeCanvas(cv, 1)
  let seed = 99
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  // sky
  const g = c.createLinearGradient(0, 0, 0, H * 0.72)
  sc.sky.forEach((col, i) => g.addColorStop([0, 0.45, 0.85, 1][i], col))
  c.fillStyle = g
  c.fillRect(0, 0, W, H)
  // clouds: noise at a sixth of the size, softened by the upscale
  const cw = Math.ceil(W / 6), ch = Math.ceil((H * 0.66) / 6)
  const off = document.createElement("canvas")
  off.width = cw
  off.height = ch
  const oc = off.getContext("2d") as CanvasRenderingContext2D
  const img = oc.createImageData(cw, ch)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const a = smooth(0.42, 0.78, fbm((x / cw) * 5, (y / ch) * 2.4, 5, 5)) * sc.cloudA * (1 - (y / ch) * 0.75)
    const i = (y * cw + x) * 4
    img.data[i] = sc.cloud[0]
    img.data[i + 1] = sc.cloud[1]
    img.data[i + 2] = sc.cloud[2]
    img.data[i + 3] = a * 255
  }
  oc.putImageData(img, 0, 0)
  c.imageSmoothingQuality = "high"
  c.drawImage(off, 0, 0, W, H * 0.66)
  // mountains, far to near, a valley left open in the middle and one spire in it
  const ranges = [
    { base: 0.6, amp: 0.24, f: 2.4, s: 11, oct: 7, spire: 0.575 },
    { base: 0.655, amp: 0.2, f: 3.2, s: 23, oct: 6, spire: 0 },
    { base: 0.725, amp: 0.14, f: 4.4, s: 37, oct: 6, spire: 0 },
    { base: 0.8, amp: 0.085, f: 5.6, s: 41, oct: 5, spire: 0 },
  ]
  ranges.forEach((L, li) => {
    const [top, low] = sc.layers[li]
    const crest = new Path2D(), hill = new Path2D()
    hill.moveTo(-2, H)
    for (let x = -2; x <= W + 4; x += 3) {
      const u = x / W
      const env = 0.22 + 0.78 * smooth(0.04, 0.62, Math.abs(u - 0.52) * 2)
      let h = L.amp * H * env * ridged(u * L.f + L.s, L.s, L.oct)
      if (L.spire) h += L.amp * H * 0.55 * Math.exp(-(((u - L.spire) / 0.022) ** 2)) * (0.7 + 0.3 * ridged(u * 40, 3, 3))
      hill.lineTo(x, L.base * H - h)
      if (x < 0) crest.moveTo(x, L.base * H - h)
      else crest.lineTo(x, L.base * H - h)
    }
    hill.lineTo(W + 4, H)
    hill.closePath()
    const lg = c.createLinearGradient(0, (L.base - L.amp) * H, 0, L.base * H + H * 0.08)
    lg.addColorStop(0, top)
    lg.addColorStop(1, low)
    c.fillStyle = lg
    c.fill(hill)
    c.strokeStyle = rgba(sc.mist, li ? 0.12 : 0.2) // a line of light along the crest
    c.lineWidth = 1
    c.stroke(crest)
    const fog = c.createLinearGradient(0, L.base * H - L.amp * H * 0.45, 0, L.base * H + H * 0.03)
    fog.addColorStop(0, rgba(sc.mist, 0))
    fog.addColorStop(1, rgba(sc.mist, li < 2 ? 0.5 : 0.28))
    c.fillStyle = fog
    c.fillRect(0, L.base * H - L.amp * H * 0.45, W, L.amp * H * 0.45 + H * 0.03)
  })
  // the near ground: moss, or wet rock
  const g0 = H * 0.79
  c.beginPath()
  c.moveTo(0, H)
  for (let x = 0; x <= W + 4; x += 4) c.lineTo(x, g0 + H * 0.025 * fbm(x / 260, 3.3, 71, 4) - H * 0.012 * Math.sin((x / W) * Math.PI))
  c.lineTo(W, H)
  c.closePath()
  const gg = c.createLinearGradient(0, g0, 0, H)
  gg.addColorStop(0, sc.ground[0])
  gg.addColorStop(1, sc.ground[1])
  c.fillStyle = gg
  c.fill()
  for (let i = 0; i < 900; i++) {
    const y = g0 + Math.pow(rnd(), 1.4) * (H - g0), x = rnd() * W, k = (y - g0) / (H - g0)
    c.fillStyle = rgba(rnd() < 0.5 ? sc.speck : sc.rock, 0.12 + 0.1 * rnd())
    c.beginPath()
    c.ellipse(x, y, 3 + 26 * k * rnd(), 1 + 5 * k * rnd(), 0, 0, Math.PI * 2)
    c.fill()
  }
  // a river out of the valley, wider as it nears, holding the sky
  const Lb: [number, number][] = [], Rb: [number, number][] = []
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, y = H * 0.66 + H * 0.38 * Math.pow(t, 1.25)
    const x = W * (0.52 + 0.1 * Math.sin(t * 5.2 + 0.6) * t - 0.18 * t * t)
    const w = 1.5 + W * 0.09 * t * t
    Lb.push([x - w, y])
    Rb.push([x + w, y])
  }
  c.beginPath()
  Lb.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  for (let i = Rb.length - 1; i >= 0; i--) c.lineTo(Rb[i][0], Rb[i][1])
  c.closePath()
  const rg = c.createLinearGradient(0, H * 0.66, 0, H)
  rg.addColorStop(0, rgba(sc.river, sc.riverA * 0.6))
  rg.addColorStop(1, rgba(sc.river, sc.riverA))
  c.fillStyle = rg
  c.fill()
  c.save()
  c.clip()
  for (let i = 0; i < 140; i++) {
    const y = H * 0.7 + rnd() * H * 0.3, x = rnd() * W
    c.fillStyle = `rgba(230, 238, 245, ${0.05 + 0.08 * rnd()})`
    c.fillRect(x, y, 10 + 60 * rnd() * (y / H - 0.6), 1)
  }
  c.restore()
  // boulders
  for (let i = 0; i < 46; i++) {
    const k = Math.pow(rnd(), 1.8), y = H * 0.76 + k * H * 0.28, x = rnd() * W
    const r = 1.5 + 24 * k * (0.35 + rnd())
    c.beginPath()
    for (let a = 0; a <= 16; a++) {
      const th = (a / 16) * Math.PI * 2, rr = r * (0.6 + 0.6 * vnoise(a * 0.9, i, 5))
      c.lineTo(x + Math.cos(th) * rr * 1.3, y + Math.min(0, Math.sin(th)) * rr * 0.75 + Math.max(0, Math.sin(th)) * rr * 0.18)
    }
    c.closePath()
    const bg = c.createLinearGradient(0, y - r * 0.8, 0, y)
    bg.addColorStop(0, rgba(sc.speck, 0.45))
    bg.addColorStop(0.5, rgba(sc.rock, 0.7))
    bg.addColorStop(1, rgba(sc.rock, 0.85))
    c.fillStyle = bg
    c.fill()
  }
  // grain
  const im = c.getImageData(0, 0, W, H), d = im.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 14
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  c.putImageData(im, 0, 0)
  const retire = () => old.forEach((o) => o.remove())
  if (!fade || still.matches) {
    cv.style.opacity = ""
    retire()
    return
  }
  requestAnimationFrame(() => requestAnimationFrame(() => { cv.style.opacity = "1" }))
  cv.addEventListener("transitionend", retire, { once: true })
  setTimeout(retire, 2000)
}

// A strip of mist, seamless across 2048 px, that the stylesheet slides sideways.
function paintFog() {
  if (!weather) return
  const sc = SCENES[weather]
  const cv = document.createElement("canvas")
  const w = 512, h = 128
  cv.width = w
  cv.height = h
  const c = cv.getContext("2d") as CanvasRenderingContext2D
  const img = c.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = smooth(0.45, 0.8, fbm((x / w) * 4, (y / h) * 1.6, 9, 5, 4)) * Math.sin((y / h) * Math.PI) * 0.75
    const i = (y * w + x) * 4
    img.data[i] = sc.mist[0]
    img.data[i + 1] = sc.mist[1]
    img.data[i + 2] = sc.mist[2]
    img.data[i + 3] = a * 255
  }
  c.putImageData(img, 0, 0)
  $(".world .fog").style.backgroundImage = `url(${cv.toDataURL()})`
}

// Rain in three depths: far drops short, thin, slow and faint; near ones long,
// wide, fast and few; all leaning with a wind that gusts.
type Drop = { x: number; y: number; len: number; v: number }
type Layer = { per: number; len: [number, number]; v: [number, number]; w: number; a: number }
const LAYERS: Layer[] = [
  { per: 1 / 2600, len: [8, 15], v: [430, 560], w: 1, a: 0.2 },
  { per: 1 / 7000, len: [24, 40], v: [800, 980], w: 1.3, a: 0.26 },
  { per: 1 / 40000, len: [80, 130], v: [1400, 1750], w: 2.2, a: 0.17 },
]
const rain = { drops: [] as Drop[][], raf: 0, last: 0, W: 0, H: 0, c: null as CanvasRenderingContext2D | null, amount: 1 }
const rainCanvas = () => $<HTMLCanvasElement>(".world .rain")

function drop(L: Layer, anywhere: boolean): Drop {
  const r = Math.random
  return { x: r() * (rain.W + 300) - 150, y: anywhere ? r() * rain.H : -r() * 200, len: L.len[0] + r() * (L.len[1] - L.len[0]), v: L.v[0] + r() * (L.v[1] - L.v[0]) }
}
function rainSize() {
  const { c, W, H } = sizeCanvas(rainCanvas(), Math.min(dprOf(), 1.5))
  Object.assign(rain, { c, W, H })
  rain.drops = LAYERS.map((L) => Array.from({ length: Math.round(W * H * L.per * rain.amount) }, () => drop(L, true)))
}
function drawRain(ms: number, dt: number) {
  const { c, W, H } = rain
  if (!c) return
  const wind = 0.13 + 0.06 * Math.sin(ms / 5200)
  c.clearRect(0, 0, W, H)
  LAYERS.forEach((L, li) => {
    c.beginPath()
    for (const d of rain.drops[li]) {
      d.y += d.v * dt
      d.x += d.v * dt * wind
      if (d.y - d.len > H) Object.assign(d, drop(L, false))
      c.moveTo(d.x, d.y)
      c.lineTo(d.x - wind * d.len, d.y - d.len)
    }
    c.strokeStyle = `rgba(205, 218, 235, ${L.a})`
    c.lineWidth = L.w
    c.stroke()
  })
}
function frame(ms: number) {
  rain.raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, rain.last ? (ms - rain.last) / 1000 : 0.016)
  rain.last = ms
  drawRain(ms, dt)
}
/** Rain stands still under reduced motion, on a hidden page, or with motion off in the settings. */
function rainSync() {
  const on = weather === "rain"
  const moving = on && !document.hidden && !still.matches && S.config.ambient
  if (moving && !rain.raf) {
    rain.last = 0
    rain.raf = requestAnimationFrame(frame)
  }
  if (!moving && rain.raf) {
    cancelAnimationFrame(rain.raf)
    rain.raf = 0
  }
  if (!on) rain.c?.clearRect(0, 0, rain.W, rain.H)
  else if (!moving) drawRain(0, 0)
}

function setWeather(w: Weather, fade = true) {
  if (w === weather) return
  weather = w
  store.set("strand-weather", w)
  document.documentElement.dataset.weather = w
  paintLand(fade)
  paintFog()
  rainSync()
}

const SKIES: Sky[] = ["auto", "rain", "clear"]

/** Re-reads the network: called after every push. */
export function syncSky() {
  const off = S.nodes.filter((n) => level(n) === "crit").length // lost, not merely never set up
  const w: Weather = sky !== "auto" ? sky : !S.nodes.length ? weather ?? "rain" : off ? "rain" : "clear"
  const amount = sky === "rain" || !S.nodes.length ? 1 : 0.35 + 0.65 * Math.min(1, (off / S.nodes.length) * 4)
  if (Math.abs(amount - rain.amount) > 0.02) {
    rain.amount = amount
    rainSize()
    rainSync()
  }
  setWeather(w)
  K("weather").textContent = sky[0].toUpperCase() + sky.slice(1)
}

export function initWorld() {
  // The visitor's own choice, then the operator's setting; the first paint uses
  // the weather last seen here, so a page that opens on rain does not flash clear.
  const own = store.get("strand-sky") as Sky | null
  sky = own && SKIES.includes(own) ? own : S.config.weather
  document.documentElement.dataset.ambient = S.config.ambient ? "on" : "off"
  rainSize()
  const last = store.get("strand-weather")
  setWeather(sky !== "auto" ? sky : last === "clear" ? "clear" : "rain", false)
  K("weather").textContent = sky[0].toUpperCase() + sky.slice(1)
  K("weather").addEventListener("click", () => {
    sky = SKIES[(SKIES.indexOf(sky) + 1) % SKIES.length]
    store.set("strand-sky", sky)
    syncSky()
  })
  document.addEventListener("visibilitychange", rainSync)
  still.addEventListener("change", rainSync)
}

export function resizeWorld() {
  paintLand(false)
  rainSize()
  rainSync()
}

/** The settings arrived after the first paint. */
export function applyConfig() {
  document.documentElement.dataset.ambient = S.config.ambient ? "on" : "off"
  if (!store.get("strand-sky")) sky = S.config.weather
  rainSync()
  syncSky()
}
