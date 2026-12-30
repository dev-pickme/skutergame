import { arenaTrack, arenaLap, arenaIds, arenaInfo } from './track.js'
import { LAP_OPTIONS, VOTE_SECONDS } from './race.js'

// Fit the closed course to the viewport without distorting its aspect.
export function mapProjection(id) {
  const lap = arenaLap(id)
  const points = Array.from({ length: lap }, (_, i) => arenaTrack(id, i))
  const xs = points.map((p) => -p.z),
    ys = points.map((p) => p.x)
  const x0 = Math.min(...xs),
    y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0,
    h = Math.max(...ys) - y0
  const scale = Math.min(204 / w, 112 / h)
  return (d) => {
    const { x, z } = arenaTrack(id, d)
    return [114 + (-z - x0 - w / 2) * scale, 68 + (x - y0 - h / 2) * scale]
  }
}

function trackMiniSvg(id) {
  const lap = arenaLap(id)
  const project = mapProjection(id)
  const step = Math.max(2, Math.round(lap / 140))
  const pts = []
  for (let d = 0; d < lap; d += step) {
    const [x, y] = project(d)
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`)
  }
  const color = arenaInfo(id).color
  return `<svg viewBox="0 0 228 136" aria-hidden="true"><polygon points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="8" stroke-linejoin="round"/></svg>`
}

export function showVote(panel, race) {
  const stage = race.voteStage
  if (!stage) {
    panel.hidden = true
    return
  }
  const isArena = stage === 'arena'
  const options = isArena ? arenaIds : LAP_OPTIONS
  const markupKey = isArena ? 'arena' : 'lap:' + race.arena
  if (panel.dataset.stage !== stage || panel.dataset.key !== markupKey) {
    panel.dataset.stage = stage
    panel.dataset.key = markupKey
    if (isArena) {
      panel.innerHTML = `
        <div class="vote-title"><strong>Pilih arena</strong><b></b></div>
        <div class="vote-meter"><div></div></div>
        <div class="vote-cards">${arenaIds
          .map((id) => {
            const info = arenaInfo(id)
            return `<div class="vote-card" style="--accent:${info.color}">
              <div class="vote-map">${trackMiniSvg(id)}</div>
              <div class="vote-name"><b>${id}</b><span>${info.short}</span></div>
              <div class="vote-distance">${info.length} m · ${id === 'B' ? 'Malam' : 'Pelabuhan'}</div>
              <div class="vote-count"></div>
            </div>`
          })
          .join('')}</div>
        <div class="vote-help">Ketik <b>A atau B</b> di komentar</div>`
    } else {
      const info = arenaInfo(race.arena)
      panel.innerHTML = `
        <div class="vote-title"><strong>Pilih jumlah lap</strong><span class="vote-badge" style="--accent:${info.color}">${info.short} · ${info.length} m</span><b></b></div>
        <div class="vote-meter"><div></div></div>
        <div class="vote-cards">${LAP_OPTIONS.map(
          (key) => `<div class="vote-card" style="--accent:#37BD6B">
            <div class="vote-laps">${key} <span>LAP</span></div>
            <div class="vote-distance">${((key * info.length) / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km</div>
            <div class="vote-count"></div>
          </div>`,
        ).join('')}</div>
        <div class="vote-help">Ketik <b>3, 5 atau 10</b> di komentar</div>`
    }
  }
  panel.hidden = false
  const counts = race.voteCounts(stage)
  const top = Math.max(...options.map((k) => counts[k] || 0))
  const timer = panel.querySelector('.vote-title b')
  const seconds = race.countdown + ' dtk'
  if (timer.textContent !== seconds) timer.textContent = seconds
  panel.querySelector('.vote-meter div').style.transform = 'scaleX(' + Math.max(0, 1 - race.elapsed / VOTE_SECONDS) + ')'
  panel.querySelectorAll('.vote-card').forEach((card, i) => {
    const count = counts[options[i]] || 0
    card.classList.toggle('leading', top > 0 && count === top)
    const label = card.querySelector('.vote-count')
    if (label.textContent !== count + ' suara') label.textContent = count + ' suara'
  })
}
