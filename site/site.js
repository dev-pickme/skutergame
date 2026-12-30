const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

if (!reducedMotion) {
  document.documentElement.classList.add('motion-ready')
}

/* 1. Passive rAF Scroll Telemetry (Topbar Lap Progress + Subtle Hero Parallax) */
const topbar = document.querySelector('[data-topbar]')
const lapFill = document.querySelector('[data-lap-fill]')
const heroBg = document.querySelector('[data-parallax]')
let rafId = 0

function syncScroll() {
  rafId = 0
  const y = window.scrollY
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
  const progress = Math.min(1, Math.max(0, y / max))
  if (topbar) topbar.classList.toggle('is-scrolled', y > 24)
  if (lapFill) lapFill.style.transform = `scaleX(${progress.toFixed(4)})`
  if (heroBg && !reducedMotion && y < window.innerHeight * 1.2) {
    const shift = Math.min(54, y * 0.14)
    heroBg.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0) scale(1.03)`
  }
}

window.addEventListener(
  'scroll',
  () => {
    if (!rafId) rafId = requestAnimationFrame(syncScroll)
  },
  { passive: true },
)
syncScroll()

/* 2. One-Shot IntersectionObserver Reveals + Stat Counter Settle */
const revealEls = [...document.querySelectorAll('[data-reveal]')]
if (!reducedMotion && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target
        el.classList.add('is-in')
        observer.unobserve(el)
        const counter = el.querySelector('[data-count]')
        if (counter) animateCount(counter)
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
  )
  for (const el of revealEls) observer.observe(el)
} else {
  for (const el of revealEls) el.classList.add('is-in')
}

function animateCount(el) {
  const target = Number(el.dataset.count)
  if (!Number.isFinite(target) || reducedMotion) return
  const start = performance.now()
  const duration = 520
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    el.textContent = String(Math.round(target * eased))
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/* 3. Copy !akubang Command Chip */
const copyBtn = document.querySelector('[data-copy]')
if (copyBtn) {
  const statusEl = copyBtn.querySelector('[data-copy-status]')
  let resetTimer = 0
  copyBtn.addEventListener('click', async () => {
    const text = copyBtn.dataset.copy || '!akubang'
    try {
      await navigator.clipboard.writeText(text)
      if (statusEl) statusEl.textContent = 'Disalin!'
    } catch {
      if (statusEl) statusEl.textContent = text
    }
    clearTimeout(resetTimer)
    resetTimer = window.setTimeout(() => {
      if (statusEl) statusEl.textContent = 'Salin'
    }, 1800)
  })
}

/* 4. Interactive 6-Channel Broadcast Camera Deck */
const deck = document.querySelector('[data-camera-deck]')
if (deck) {
  const btns = [...deck.querySelectorAll('[data-cam-btn]')]
  const img = deck.querySelector('[data-cam-img]')
  const frame = img?.closest('.deck-frame')
  const shutter = deck.querySelector('[data-cam-shutter]')
  const badge = deck.querySelector('[data-cam-badge]')
  const metric = deck.querySelector('[data-cam-metric]')
  const title = deck.querySelector('[data-cam-title]')
  const caption = deck.querySelector('[data-cam-caption]')
  const prevBtn = deck.querySelector('[data-cam-prev]')
  const nextBtn = deck.querySelector('[data-cam-next]')
  let index = 0
  let switchTimer = 0

  function selectCamera(nextIndex, userInitiated = true) {
    index = (nextIndex + btns.length) % btns.length
    const btn = btns[index]
    btns.forEach((b, i) => {
      const active = i === index
      b.classList.toggle('is-active', active)
      b.setAttribute('aria-selected', String(active))
    })

    const applyContent = () => {
      if (img) {
        img.src = btn.dataset.src
        img.alt = btn.dataset.alt || ''
      }
      if (badge) badge.textContent = btn.dataset.badge || ''
      if (metric) metric.textContent = btn.dataset.metric || ''
      if (title) title.textContent = btn.dataset.title || ''
      if (caption) caption.textContent = btn.dataset.caption || ''
    }

    if (reducedMotion || !userInitiated) {
      applyContent()
      return
    }

    clearTimeout(switchTimer)
    frame?.classList.add('is-switching')
    if (shutter) {
      shutter.classList.remove('is-sweep')
      void shutter.offsetWidth
      shutter.classList.add('is-sweep')
    }
    switchTimer = window.setTimeout(() => {
      applyContent()
      frame?.classList.remove('is-switching')
    }, 115)
  }

  btns.forEach((btn, i) => {
    btn.addEventListener('click', () => selectCamera(i, true))
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault()
        selectCamera(index + 1, true)
        btns[index].focus()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault()
        selectCamera(index - 1, true)
        btns[index].focus()
      }
    })
  })
  prevBtn?.addEventListener('click', () => selectCamera(index - 1, true))
  nextBtn?.addEventListener('click', () => selectCamera(index + 1, true))
}

/* 5. Interactive NOS & Gift Speedometer Lab */
const nosLab = document.querySelector('[data-nos-lab]')
if (nosLab) {
  const tierBtns = [...nosLab.querySelectorAll('[data-tier]')]
  const panel = nosLab.querySelector('[data-nos-panel]')
  const arc = nosLab.querySelector('[data-nos-arc]')
  const label = nosLab.querySelector('[data-nos-label]')
  const speedEl = nosLab.querySelector('[data-nos-speed]')
  const durationEl = nosLab.querySelector('[data-nos-duration]')
  const torqueEl = nosLab.querySelector('[data-nos-torque]')
  const descEl = nosLab.querySelector('[data-nos-desc]')
  const arcLength = arc ? Math.round(arc.getTotalLength()) : 460

  if (arc) {
    arc.style.strokeDasharray = String(arcLength)
  }

  function applyTier(btn) {
    const speed = Number(btn.dataset.speed || 100)
    const torque = Number(btn.dataset.torque || 50)
    const color = btn.dataset.color || '#37BD6B'
    const name = btn.querySelector('.tier-name')?.textContent || 'NOS'
    const ratio = Math.min(1, Math.max(0.15, (speed - 60) / 100))

    tierBtns.forEach((b) => {
      const active = b === btn
      b.classList.toggle('is-active', active)
      b.setAttribute('aria-selected', String(active))
      b.style.setProperty('--tier-color', b.dataset.color || '#37BD6B')
    })

    if (panel) panel.style.setProperty('--tier-color', color)
    if (arc) arc.style.strokeDashoffset = String(Math.round(arcLength * (1 - ratio)))
    if (label) label.textContent = btn.dataset.tier === 'base' ? 'KECEPATAN DASAR' : `${name.toUpperCase()} NOS`
    if (speedEl) speedEl.textContent = String(speed)
    if (durationEl) durationEl.textContent = btn.dataset.duration || '—'
    if (torqueEl) torqueEl.style.width = `${torque}%`
    if (descEl) descEl.textContent = btn.dataset.desc || ''
  }

  tierBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyTier(btn))
  })

  const initial = nosLab.querySelector('.tier-btn.is-active') || tierBtns[0]
  if (initial) applyTier(initial)
}
