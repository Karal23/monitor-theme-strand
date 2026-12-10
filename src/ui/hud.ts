// The edges of the screen: the chapters down the right, and along the bottom the
// site, the time, whether the data is live, the weather and the way to sign in.
import { $, $$, K, html, still } from "../lib/dom.ts"
import { hhmm, pad } from "../lib/format.ts"
import { S } from "../state.ts"

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function tick() {
  const d = new Date()
  const o = -d.getTimezoneOffset()
  const zone = `UTC${o >= 0 ? "+" : "−"}${Math.floor(Math.abs(o) / 60)}${Math.abs(o) % 60 ? `:${pad(Math.abs(o) % 60)}` : ""}`
  K("clock").textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${zone}`
  K("date").textContent = `${DAYS[d.getDay()]} · ${pad(d.getDate())} ${MONS[d.getMonth()]} ${d.getFullYear()}`
  // Pushes come every two seconds; three missed and the figures are stale.
  const stale = !!S.last && !document.hidden && Date.now() - S.last > 7000
  K("live").classList.toggle("stale", stale)
  ;(K("live").querySelector("span") as HTMLElement).textContent = stale ? "Stale" : "Live"
  K("foot-sync").textContent = S.last ? `Updated ${hhmm(S.last)}:${pad(new Date(S.last).getSeconds())}` : ""
}

/** Numbers the chapters the operator left on, and lists them down the right edge. */
export function layoutChapters() {
  const shown = $$(".ch").filter((s) => !s.hidden)
  shown.filter((s) => !s.classList.contains("title")).forEach((s, i) => { $(".num", s).textContent = pad(i + 1) })
  html($(".chap-nav"), shown.map((s) => `<button type="button" data-go="${s.id}" aria-current="false"><i></i><span>${s.dataset.label}</span></button>`).join(""))
}

export function initHud() {
  const nav = $(".chap-nav")
  document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("[data-go]")
    if (!b) return
    const id = b.dataset.go === "next" ? $$(".ch").find((s) => !s.hidden && !s.classList.contains("title"))?.id : b.dataset.go
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" })
  })
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) for (const b of nav.children) b.setAttribute("aria-current", String((b as HTMLElement).dataset.go === e.target.id))
  }, { rootMargin: "-45% 0px -50% 0px" })
  $$(".ch").forEach((s) => io.observe(s))
  tick()
  setInterval(tick, 1000)
}
