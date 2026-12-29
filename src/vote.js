import { arenaIds, arenaInfo, arenaTrack, LAP } from './track.js'
import { LAP_OPTIONS, VOTE_SECONDS } from './race.js'

// Fit each closed course to the same viewport without distorting its aspect.
export function mapProjection(id) {
  const points = Array.from({ length: LAP }, (_, i) => arenaTrack(id, i))
  const xs = points.map(p => -p.z), ys = points.map(p => p.x)
  const x0 = Math.min(...xs), y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0
  const scale = Math.min(204 / w, 112 / h)
  return d => {
    const { x, z } = arenaTrack(id, d)
    return [114 + (-z - x0 - w / 2) * scale, 68 + (x - y0 - h / 2) * scale]
  }
}

export function outline(id) {
  const project = mapProjection(id)
  const coords = Array.from({ length: LAP }, (_, i) => project(i).map(n => n.toFixed(1)))
  return `<svg viewBox="0 0 228 136" aria-label="Peta ${arenaInfo(id).name}" role="img">
    <path d="M${coords.join(' ')}Z" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="${coords[0][0]}" cy="${coords[0][1]}" r="5" fill="white" stroke="#141925" stroke-width="2"/>
  </svg>`
}

export function showVote(panel, race) {
  const stage = race.voteStage
  if (!stage) {
    panel.hidden = true
    return
  }
  const arena = stage === 'arena'
  const options = arena ? arenaIds : LAP_OPTIONS
  if (panel.dataset.stage !== stage) {
    panel.dataset.stage = stage
    panel.innerHTML = `
      <div class="vote-title"><strong>${arena ? 'Pilih arena' : 'Pilih jumlah lap'}</strong><b></b></div>
      <div class="vote-meter"><div></div></div>
      <div class="vote-cards">${options.map(key => {
        const color = arena ? arenaInfo(key).color : '#ffdf12'
        return `<div class="vote-card" style="--accent:${color}">
          ${arena ? `<div class="vote-map">${outline(key)}</div>
            <div class="vote-name"><b>${key}</b>${arenaInfo(key).name}</div>`
          : `<div class="vote-laps">${key} <span>LAP</span></div>
            <div class="vote-distance">${(key * LAP / 1000).toLocaleString('id-ID')} km</div>`}
          <div class="vote-count"></div>
        </div>`
      }).join('')}</div>
      <div class="vote-help">Ketik <b>${arena ? 'A atau B' : '3, 5 atau 10'}</b> di komentar</div>`
  }
  panel.hidden = false
  const counts = race.voteCounts(stage)
  const top = Math.max(...Object.values(counts))
  const timer = panel.querySelector('.vote-title b')
  const seconds = race.countdown + ' dtk'
  if (timer.textContent !== seconds) timer.textContent = seconds
  panel.querySelector('.vote-meter div').style.transform = 'scaleX(' + Math.max(0, 1 - race.elapsed / VOTE_SECONDS) + ')'
  panel.querySelectorAll('.vote-card').forEach((card, i) => {
    const count = counts[options[i]]
    card.classList.toggle('leading', top > 0 && count === top)
    const label = card.querySelector('.vote-count')
    if (label.textContent !== count + ' suara') label.textContent = count + ' suara'
  })
}
