// The edges of the screen: the chapters down the right, and along the bottom the
// site, the time, whether the data is live, the language, the weather and the
// way to sign in.
import { $, $$, K, html, still, store } from "../lib/dom.ts"
import { hhmm, pad } from "../lib/format.ts"
import { LANGS, T, guessLang, lang, setLang, type Lang } from "../lib/i18n.ts"
import { S } from "../state.ts"

export function tick() {
  const d = new Date()
  const o = -d.getTimezoneOffset()
  const zone = `UTC${o >= 0 ? "+" : "−"}${Math.floor(Math.abs(o) / 60)}${Math.abs(o) % 60 ? `:${pad(Math.abs(o) % 60)}` : ""}`
  K("clock").textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${zone}`
  K("date").textContent = T.date(d)
  // Pushes come every two seconds; three missed and the figures are stale.
  const stale = !!S.last && !document.hidden && Date.now() - S.last > 7000
  K("live").classList.toggle("stale", stale)
  ;(K("live").querySelector("span") as HTMLElement).textContent = stale ? T.stale : T.live
  K("foot-sync").textContent = S.last ? T.updated(`${hhmm(S.last)}:${pad(new Date(S.last).getSeconds())}`) : ""
}

/** Numbers the chapters the operator left on, and lists them down the right edge. */
export function layoutChapters() {
  const shown = $$(".ch").filter((s) => !s.hidden)
  shown.filter((s) => !s.classList.contains("title")).forEach((s, i) => { $(".num", s).textContent = pad(i + 1) })
  html($(".chap-nav"), shown.map((s) => `<button type="button" data-go="${s.id}" aria-current="${s.id === current}"><i></i><span>${s.dataset.label}</span></button>`).join(""))
}
/** The chapter in view, kept across a rebuild of the list. */
let current = "top"

/**
 * The words index.html carries, by key: data-i18n for the text, and
 * data-i18n-{attribute} for a placeholder, an aria-label or a chapter's label.
 */
function applyStatic() {
  const words = T as unknown as Record<string, string>
  document.documentElement.lang = lang() === "zh" ? "zh-CN" : "en"
  for (const el of $$("[data-i18n]")) el.textContent = words[el.dataset.i18n as string]
  for (const attr of ["placeholder", "aria-label", "data-label"]) {
    for (const el of $$(`[data-i18n-${attr}]`)) el.setAttribute(attr, words[el.getAttribute(`data-i18n-${attr}`) as string])
  }
  K("admin").textContent = S.authed ? T.admin : T.signIn
  K("lang").textContent = T.langName
}

/** The visitor's language, else the browser's; the page's fixed words in it. */
export function initLang(onChange: () => void) {
  const own = store.get("strand-lang") as Lang | null
  setLang(own && LANGS.includes(own) ? own : guessLang(navigator.languages?.length ? navigator.languages : [navigator.language]))
  applyStatic()
  K("lang").addEventListener("click", () => {
    setLang(LANGS[(LANGS.indexOf(lang()) + 1) % LANGS.length])
    store.set("strand-lang", lang())
    applyStatic()
    layoutChapters()
    tick()
    onChange()
  })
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
    for (const e of es) {
      if (!e.isIntersecting) continue
      current = e.target.id
      for (const b of nav.children) b.setAttribute("aria-current", String((b as HTMLElement).dataset.go === current))
    }
  }, { rootMargin: "-45% 0px -50% 0px" })
  $$(".ch").forEach((s) => io.observe(s))
  tick()
  setInterval(tick, 1000)
}
