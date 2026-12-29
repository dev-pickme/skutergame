import * as T from 'three'
import { Batch, basic, paint, seeded, std } from './geometry.js'
import { LAP, track } from './track.js'

export function city(scene) {
  const random = seeded(183)
  const street = new Batch(), towers = new Batch(), lights = new Batch()
  const palette = [0x35eaff, 0xff488d, 0xa094ff, 0xffc778]
  const windows = paint(256, 512, c => {
    c.fillStyle = '#10172e'
    c.fillRect(0, 0, 256, 512)
    for (let row = 0; row < 24; row++) {
      const lit = random() > .22
      for (let col = 0; col < 10; col++) {
        c.fillStyle = lit && random() > .46 ? (random() < .35 ? '#ffe2ac' : '#bbddff') : '#243658'
        c.fillRect(26 * col + 2, row * 21 + 2, 21, 13)
      }
    }
  })
  street.box(0x20243d, 0, -.28, 0, 600, .46, 600)
  const path = Array.from({ length: LAP }, (_, d) => track(d))
  // Keep the entire footprint clear of bends and the pit lane.
  for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
    const x = i * 19 + 4, z = j * 19 - 6
    const distance = Math.min(...path.map(p => Math.hypot(x - p.x, z - p.z)))
    const w = Math.min(12 + random() * 5, (distance - 9) * 1.4)
    if (w < 7) continue
    const h = 12 + random() ** 2 * (distance > 38 ? 94 : 43)
    const neon = new T.Color(palette[Math.floor(random() * palette.length)]).multiplyScalar(2.5)
    street.box(0x313954, x, 2, z, w + 1, 4, w + 1)
    towers.box(random() > .5 ? 0x9ea4ff : 0xd0edff, x, 4 + h/2, z, w, h, w)
    const uv = towers.list.at(-1).attributes.uv
    for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * h / 52)
    street.box(0x1f2538, x, h + 5, z, w * .73, 2, w * .73)
    lights.box(neon, x, h + 4, z, w + .16, .32, w + .16)
    if (distance > 44) continue
    lights.box(neon, x, 3.75, z, w + 1.13, .16, w + 1.13)
    for (const s of [-1, 1]) {
      lights.box(neon, x+s*w/2, h/2+4, z+w/2, .16, h, .16)
      for (let k = -2; k <= 2; k++) {
        street.box(0x121827, x+k*w/5, 1.65, z+s*(w/2+.54), w*.17, 2.95, .09)
        lights.box(neon, x+s*(w/2+.54), 2.9, z+k*w/5, .12, .28, w*.16)
      }
    }
  }
  for (let d = 0; d < LAP; d += 20) {
    for (const s of [-1, 1]) {
      const p = track(d, s * 6.6), q = track(d, s * 5.45)
      street.box(0x182339, p.x, 2.85, p.z, .13, 5.7, .13)
      street.box(0x303c53, q.x, 5.7, q.z, 2.5, .15, .33, p.yaw)
      lights.box(new T.Color(2, 3, 5), q.x, 5.6, q.z, 1.8, .1, .28, p.yaw)
    }
  }
  towers.build(scene, new T.MeshBasicMaterial({ map: windows }), false, false)
  street.build(scene, std(0xffffff), false)
  lights.build(scene, basic(0xffffff), false, false)
}
