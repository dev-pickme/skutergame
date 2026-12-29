import { arenaTrack, arenaLap } from './track.js'
import { LAP_OPTIONS, VOTE_SECONDS } from './race.js'

// Fit the closed course to the viewport without distorting its aspect.
export function mapProjection(id) {
  const lap = arenaLap(id)
  const points = Array.from({ length: lap }, (_, i) => arenaTrack(id, i))
  const xs = points.map(p => -p.z), ys = points.map(p => p.x)
  const x0 = Math.min(...xs), y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0
  const scale = Math.min(204 / w, 112 / h)
  return d => {
    const { x, z } = arenaTrack(id, d)
    return [114 + (-z - x0 - w / 2) * scale, 68 + (x - y0 - h / 2) * scale]
  }
}

export function showVote(panel, race) {
  const stage = race.voteStage
  if (!stage) {
    panel.hidden = true
    return
  }
  const options = LAP_OPTIONS
  if (panel.dataset.stage !== stage) {
    panel.dataset.stage = stage
    panel.innerHTML = `
      <div class="vote-title"><strong>Pilih jumlah lap</strong><b></b></div>
      <div class="vote-meter"><div></div></div>
      <div class="vote-cards">${options.map(key => `<div class="vote-card" style="--accent:#37BD6B">
          <div class="vote-laps">${key} <span>LAP</span></div>
          <div class="vote-distance">${(key * arenaLap(race.arena) / 1000).toLocaleString('id-ID')} km</div>
          <div class="vote-count"></div>
        </div>`).join('')}</div>
      <div class="vote-help">Ketik <b>3, 5 atau 10</b> di komentar</div>`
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
