import * as T from 'three'
import { V, mesh, paint, box, Batch, align, std, basic, glowTexture } from './geometry.js'
import { track, clamp } from './track.js'
import { gifts } from './race.js'

const black = 0x10131a,
  rubber = 0x17191f,
  silver = 0x8e96a4,
  white = 0xf6f6f3,
  carbon = 0x272a35
const ball = new T.SphereGeometry(1, 16, 12)
const axle = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI * 0.5)
const tire = new T.TorusGeometry(0.129, 0.049, 12, 32)
const ring = new T.TorusGeometry(0.099, 0.005, 5, 32)
const disc = new T.CylinderGeometry(1, 1, 1, 26)
const twist = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2)
let soft
function ellipsoid(batch, color, x, y, z, w, h, d) {
  batch.add(ball, color, V(x, y, z), V(w, h, d))
}
// A contoured section of the leather suit. The seam is on the rider's front.
function loft(rings, n = 24) {
  const pos = [],
    uv = [],
    idx = []
  for (let j = 0; j < rings.length; j++) {
    const [y, rx, rz, z = 0] = rings[j]
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        a = (u - 0.5) * Math.PI * 2
      pos.push(Math.sin(a) * rx, y, z + Math.cos(a) * rz)
      uv.push(u, (y - rings[0][0]) / (rings.at(-1)[0] - rings[0][0]))
      const k = pos.length / 3 - 1
      if (j && i) idx.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
const torso = loft([
  [-0.06, 0.123, 0.082],
  [0, 0.174, 0.116],
  [0.087, 0.156, 0.109],
  [0.2, 0.16, 0.114],
  [0.32, 0.193, 0.138],
  [0.412, 0.219, 0.147],
  [0.47, 0.235, 0.124],
  [0.5, 0.197, 0.107],
  [0.54, 0.095, 0.083],
  [0.544, 0, 0],
])
const helmet = loft(
  [
    [-0.159, 0.091, 0.122, -0.03],
    [-0.137, 0.131, 0.16, -0.025],
    [-0.086, 0.153, 0.171, -0.014],
    [-0.01, 0.166, 0.186],
    [0.072, 0.163, 0.18],
    [0.12, 0.14, 0.15],
    [0.156, 0.098, 0.105],
    [0.178, 0.05, 0.06],
    [0.185, 0, 0],
  ],
  32,
)
function jersey(color, num) {
  return paint(1024, 512, (c, w, h) => {
    c.fillStyle = '#12151d'
    c.fillRect(0, 0, w, h)
    c.fillStyle = color
    c.beginPath()
    for (const [x, y] of [
      [0, 30],
      [1024, 30],
      [1024, 190],
      [853, 242],
      [731, 169],
      [636, 260],
      [612, 339],
      [412, 339],
      [390, 257],
      [293, 169],
      [170, 242],
      [0, 190],
    ])
      c.lineTo(x, y)
    c.closePath()
    c.fill()
    for (const s of [-1, 1]) {
      c.save()
      c.translate(512, 0)
      c.scale(s, 1)
      c.fillStyle = '#e6e7e8'
      c.beginPath()
      c.moveTo(211, 183)
      c.lineTo(128, 277)
      c.lineTo(113, 354)
      c.lineTo(135, 282)
      c.lineTo(211, 225)
      c.fill()
      c.fillStyle = color
      c.fillRect(184, 278, 62, 118)
      c.fillStyle = '#343643'
      c.fillRect(94, 375, 35, 110)
      for (let y = 0; y < 7; y++) c.fillRect(0, 375 + y * 9, 87, 4)
      c.restore()
    }
    c.textAlign = 'center'
    c.fillStyle = '#101117'
    c.font = 'italic 900 38px Barlow'
    c.fillText('KILAT', 512, 118)
    c.font = 'italic 900 194px "Barlow Condensed"'
    c.lineWidth = 11
    c.strokeStyle = '#ffffff'
    c.strokeText(String(num).padStart(2, '0'), 512, 286, 204)
    c.fillText(String(num).padStart(2, '0'), 512, 286, 204)
    c.font = 'italic 900 124px "Barlow Condensed"'
    for (const x of [0, 1024]) {
      c.strokeText(String(num).padStart(2, '0'), x, 213, 160)
      c.fillText(String(num).padStart(2, '0'), x, 213, 160)
    }
    c.fillStyle = 'white'
    c.font = 'italic 900 29px Barlow'
    c.fillText('E–RACING', 512, 464)
    c.fillStyle = 'rgba(255,255,255,.05)'
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 5) c.fillRect(x + (y % 8 ? 0 : 2), y, 1, 2)
  })
}
function shell(color) {
  return paint(1024, 512, (c, w, h) => {
    c.fillStyle = color
    c.fillRect(0, 0, w, h)
    for (const s of [-1, 1]) {
      c.save()
      c.translate(512, 0)
      c.scale(s, 1)
      for (const [shift, cl] of [
        [28, 'white'],
        [0, '#101321'],
      ]) {
        c.fillStyle = cl
        c.beginPath()
        for (const [x, y] of [
          [0, 0],
          [78, 0],
          [41, 237],
          [231, 136],
          [208, 178],
          [43, 301],
          [0, 301],
        ])
          c.lineTo(x + shift, y)
        c.fill()
      }
      c.fillStyle = '#151720'
      c.fillRect(0, 386, 512, 31)
      c.fillRect(0, 448, 512, 64)
      c.fillStyle = 'white'
      c.fillRect(0, 428, 512, 9)
      c.fillStyle = '#191b22'
      c.fillRect(102, 311, 76, 17)
      c.restore()
    }
    c.fillStyle = 'white'
    c.font = 'italic 900 50px Barlow'
    c.textAlign = 'center'
    c.fillText('K', 512, 274)
  })
}
function wheel(parent, z, color, tyre) {
  const y = 0.178,
    w = new Batch()
  w.add(tire, rubber, V(), V(1, 1, 1.25), twist)
  for (const s of [-1, 1]) {
    w.add(ring, color, V(s * 0.044, 0, 0), V(1, 1, 1), twist)
    w.add(disc, silver, V(s * 0.057, 0, 0), V(0.076, 0.004, 0.076), axle)
    w.add(disc, black, V(s * 0.06, 0, 0), V(0.055, 0.01, 0.055), axle)
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5
      w.add(disc, carbon, V(s * 0.061, 0.065 * Math.sin(a), 0.065 * Math.cos(a)), V(0.005, 0.005, 0.005), axle)
      w.bar(carbon, V(s * 0.036, 0, 0), V(s * 0.036, 0.11 * Math.sin(a), 0.11 * Math.cos(a)), 0.016, true)
    }
  }
  w.add(disc, black, V(), V(0.1, 0.076, 0.1), axle)
  const spinner = w.build(parent, std(white, { roughness: 0.91, roughnessMap: tyre, metalness: 0.23 }), true)
  spinner.position.set(0, y, z)
  return spinner
}
function scooter(parent, color, tyre) {
  const frame = new Batch(),
    wheels = [wheel(parent, -0.585, color, tyre), wheel(parent, 0.585, color, tyre)]
  frame.box(black, 0, 0.172, 0, 0.296, 0.107, 0.925)
  frame.box(rubber, 0, 0.232, 0, 0.306, 0.017, 0.9)
  for (const s of [-1, 1]) {
    frame.box(color, 0.149 * s, 0.18, 0, 0.018, 0.045, 0.908)
    frame.bar(carbon, V(s * 0.103, 0.179, -0.585), V(s * 0.103, 0.48, -0.54), 0.033)
    frame.bar(silver, V(s * 0.103, 0.179, -0.585), V(s * 0.103, 0.378, -0.56), 0.037)
    frame.bar(black, V(s * 0.1, 0.172, 0.59), V(s * 0.1, 0.199, 0.28), 0.062, true)
    frame.bar(silver, V(s * 0.095, 0.18, 0.59), V(s * 0.095, 0.336, 0.389), 0.022)
    for (let i = 0; i < 6; i++)
      frame.bar(
        color,
        V(s * 0.095, 0.205 + i * 0.014, 0.56 - i * 0.018),
        V(s * 0.095, 0.211 + i * 0.014, 0.552 - i * 0.018),
        0.029,
      )
    frame.bar(color, V(s * 0.06, 0.434, -0.55), V(s * 0.06, 1.235, -0.375), 0.026)
    frame.bar(black, V(s * 0.06, 0.434, -0.55), V(s * 0.06, 0.82, -0.463), 0.029)
    frame.bar(black, V(s * 0.225, 1.244, -0.365), V(s * 0.382, 1.244, -0.365), 0.024)
    frame.bar(silver, V(s * 0.2, 1.234, -0.36), V(s * 0.33, 1.204, -0.41), 0.009)
    for (const z of [-0.585, 0.585]) {
      frame.add(disc, silver, V(0.135 * s, 0.178, z), V(0.018, 0.014, 0.018), axle)
      frame.box(0xca2024, 0.079 * s, 0.211, z + 0.051, 0.026, 0.088, 0.036)
    }
  }
  frame.bar(black, V(-0.366, 1.244, -0.365), V(0.366, 1.244, -0.365), 0.017)
  frame.bar(carbon, V(0, 0.155, -0.342), V(0, 0.476, -0.54), 0.087, true)
  frame.box(black, 0, 0.46, -0.54, 0.254, 0.06, 0.097)
  frame.box(black, 0, 1.222, -0.364, 0.168, 0.092, 0.082)
  frame.box(carbon, 0, 0.318, 0.447, 0.247, 0.054, 0.218, 0, -0.56)
  frame.box(black, 0, 0.38, 0.56, 0.172, 0.064, 0.208)
  frame.box(black, 0, 0.354, 0.699, 0.172, 0.062, 0.116, 0, 0.54)
  frame.build(parent, std(white, { roughness: 0.35, metalness: 0.39 }), true)
  const tail = mesh(parent, box, basic(new T.Color(5, 0.014, 0.006)), 0, 0.365, 0.76)
  tail.scale.set(0.152, 0.036, 0.017)
  const lamp = new T.Sprite(
    new T.SpriteMaterial({ map: soft, color: 0xff1c0a, depthWrite: false, blending: T.AdditiveBlending }),
  )
  lamp.position.set(0, 0.365, 0.79)
  lamp.scale.set(0.63, 0.37, 1)
  parent.add(lamp)
  const boost = new T.Group()
  parent.add(boost)
  const strip = basic(white)
  for (const s of [-1, 1]) {
    const side = mesh(boost, box, strip, 0.166 * s, 0.185, 0)
    side.scale.set(0.018, 0.024, 0.91)
  }
  const light = new T.Sprite(
    new T.SpriteMaterial({ map: soft, depthWrite: false, blending: T.AdditiveBlending }),
  )
  light.position.set(0, 0.211, 0.46)
  light.scale.set(1.2, 0.62, 1)
  boost.add(light)
  return { wheels, lamp, boost, strip, light }
}
function limb(parent, color, kind) {
  const b = new Batch()
  const leg = kind === 'thigh' || kind === 'shin'
  const r = leg ? (kind === 'thigh' ? 0.098 : 0.079) : 0.072
  const bottom = kind === 'shin' ? 0.69 : 0.86
  b.add(new T.CylinderGeometry(r, r * bottom, 1, 14), kind === 'sleeve' ? color : rubber, V(0, 0.5, 0))
  ellipsoid(b, black, 0, 0.03, 0, r * bottom, 0.16, r * bottom)
  ellipsoid(b, kind === 'sleeve' ? color : carbon, 0, 0.94, 0, r * 0.99, 0.18, r * 0.99)
  const band = (y, h, col, k) => b.add(disc, col, V(0, y, 0), V(r * k, h, r * k))
  if (kind === 'thigh') {
    band(0.74, 0.31, color, 1.01)
    band(0.54, 0.062, white, 0.965)
  } else if (kind === 'shin') {
    band(0.79, 0.21, color, 0.99)
    band(0.31, 0.06, white, 0.833)
    band(0.15, 0.25, carbon, 0.824)
  } else if (kind === 'sleeve') {
    band(0.29, 0.075, white, 0.93)
    band(0.14, 0.19, black, 0.91)
  } else {
    band(0.42, 0.26, color, 0.951)
    band(0.23, 0.065, white, 0.92)
    band(0.1, 0.16, black, 0.94)
  }
  return b.build(parent, std(white, { roughness: 0.62 }), true)
}
function fit(part, a, b) {
  part.position.copy(a)
  part.scale.y = a.distanceTo(b)
  part.quaternion.copy(align(a, b))
}
export function createRider(scene, user, tyre) {
  soft ??= glowTexture()
  const root = new T.Group(),
    body = new T.Group(),
    jacket = new T.Group(),
    head = new T.Group()
  scene.add(root)
  root.add(body)
  body.add(jacket, head)
  const color = user.color
  const vehicle = new T.Group()
  body.add(vehicle)
  const { wheels, lamp, boost, strip, light } = scooter(vehicle, color, tyre)
  const shadow = mesh(
    root,
    new T.PlaneGeometry(1.38, 2.47),
    basic(0x040813, { map: soft, transparent: true, opacity: 0.91, depthWrite: false }),
    0,
    0.027,
    0,
  )
  shadow.rotation.x = -Math.PI / 2
  const cloth = std(white, { map: jersey(color, user.number), roughness: 0.57 })
  const suit = mesh(jacket, torso, cloth)
  suit.castShadow = true
  suit.receiveShadow = true
  const hips = mesh(jacket, ball, std(black), 0, -0.018, 0)
  hips.scale.set(0.18, 0.103, 0.125)
  hips.castShadow = true
  const neck = mesh(jacket, ball, std(black), 0, 0.547, 0)
  neck.scale.set(0.106, 0.128, 0.104)
  const lid = mesh(head, helmet, std(white, { map: shell(color), roughness: 0.19, metalness: 0.22 }))
  lid.castShadow = true
  const visor = mesh(
    head,
    ball,
    std(0x243347, { metalness: 0.85, roughness: 0.09, transparent: true, opacity: 0.95 }),
    0,
    0.002,
    -0.048,
  )
  visor.scale.set(0.171, 0.092, 0.164)
  const detail = new Batch()
  detail.box(black, 0, 0.051, 0.167, 0.245, 0.023, 0.08, 0, 0.22)
  detail.box(color, 0, 0.053, 0.205, 0.24, 0.011, 0.017)
  const legs = []
  for (const s of [-1, 1]) {
    detail.add(disc, black, V(s * 0.166, 0, -0.04), V(0.031, 0.008, 0.031), axle)
    detail.add(disc, silver, V(s * 0.171, 0, -0.04), V(0.016, 0.005, 0.016), axle)
    const shoe = new Batch(),
      ankle = V(s * 0.068, 0.331, s * 0.235)
    ellipsoid(shoe, black, ankle.x, 0.298, ankle.z - 0.035, 0.07, 0.063, 0.147)
    shoe.box(white, ankle.x, 0.254, ankle.z - 0.04, 0.13, 0.021, 0.255)
    shoe.box(color, ankle.x, 0.3, ankle.z + 0.095, 0.098, 0.033, 0.018)
    const glove = mesh(body, ball, std(black))
    glove.scale.set(0.066, 0.055, 0.062)
    shoe.build(body, std(white), true)
    legs.push({
      s,
      ankle,
      glove,
      shin: limb(body, color, 'shin'),
      thigh: limb(body, color, 'thigh'),
      arm: limb(body, color, 'sleeve'),
      forearm: limb(body, color, 'forearm'),
    })
  }
  detail.build(head, std(white, { metalness: 0.28 }))
  const tag = V()
  function update(p, now) {
    vehicle.visible = shadow.visible = true
    const t = track(p.d - 0.763, p.side),
      turn = p.lean
    root.position.set(t.x, 0, t.z)
    root.rotation.y = t.yaw - Math.atan2(p.drift, Math.max(5, p.speed))
    body.rotation.z = -turn * 0.8
    const duck = clamp(p.speed / 17, 0, 1),
      brake = clamp(-p.acc / 5, 0, 1)
    const tuck = duck * (p.nos ? 1 : 0.66) * (1 - brake * 0.65)
    const bounce = Math.sin(p.d * 1.8 + now) * 0.004 + Math.sin(now * 3) * 0.003
    jacket.position.set(turn * 0.098, 1.074 - 0.077 * tuck + bounce, 0.136 + brake * 0.072 + 0.011 * tuck)
    jacket.rotation.set(-0.25 - tuck * 0.47 + 0.08 * brake, 0, -turn * 0.18)
    head.position.copy(V(0, 0.686, -0.027).applyQuaternion(jacket.quaternion).add(jacket.position))
    head.rotation.set(-0.03 - tuck * 0.11, -turn * 0.5, turn * 0.29)
    for (const l of legs) {
      const { s, ankle, thigh, shin, arm, forearm, glove } = l
      const hip = V(s * 0.091, -0.011, 0).add(jacket.position)
      const knee = hip.clone().lerp(ankle, 0.51)
      const reach = Math.sqrt(Math.max(0.008, 0.402 ** 2 - 0.25 * hip.distanceToSquared(ankle)))
      knee.z -= reach
      knee.x += s * 0.045 + turn * 0.075
      knee.y += 0.036
      fit(shin, ankle, knee)
      fit(thigh, knee, hip)
      const shoulder = V(0.202 * s, 0.453, 0.006)
        .applyQuaternion(jacket.quaternion)
        .add(jacket.position)
      const hand = V(0.29 * s, 1.249, -0.363)
      glove.position.copy(hand)
      const elbow = hand.clone().lerp(shoulder, 0.52)
      elbow.x += 0.094 * s
      elbow.y -= 0.143 + tuck * 0.045
      elbow.z += 0.105
      fit(arm, elbow, shoulder)
      fit(forearm, hand, elbow)
    }
    for (const wheel of wheels) wheel.rotation.x = -p.d / 0.178
    lamp.material.opacity = 0.64 + 0.36 * brake
    boost.visible = !!p.nos
    if (p.nos) {
      strip.color.set(gifts[p.nos].color).multiplyScalar(4)
      light.material.color.set(gifts[p.nos].color)
    }
    root.updateMatrixWorld()
    tag.set(0, 0.241, 0).applyMatrix4(head.matrixWorld)
  }
  function celebrate(rank, now, position, yaw) {
    root.visible = true
    vehicle.visible = shadow.visible = false
    root.position.copy(position)
    root.rotation.y = yaw + Math.PI
    body.rotation.z = 0
    const move = Math.sin(now * 4 + rank)
    jacket.position.set(0, 1.114 + move * 0.006, 0.015)
    jacket.rotation.set(-0.04, 0, move * 0.025)
    head.position.set(0, 1.796 + move * 0.006, -0.037)
    head.rotation.set(0.02, Math.sin(now * 1.7 + rank) * 0.26, 0)
    for (const { s, ankle, thigh, shin, arm, forearm, glove } of legs) {
      const hip = V(s * 0.091, 1.1, 0),
        knee = hip.clone().lerp(ankle, 0.51)
      knee.z -= 0.076
      knee.x += 0.034 * s
      fit(shin, ankle, knee)
      fit(thigh, knee, hip)
      const shoulder = V(0.204 * s, 0.453, 0)
        .applyQuaternion(jacket.quaternion)
        .add(jacket.position)
      const cheer = rank === 0 || s === (rank === 1 ? 1 : -1)
      const elbow = cheer ? V(0.408 * s, 1.77, -0.05) : V(0.31 * s, 1.315, 0)
      const hand = cheer ? V((0.41 + move * 0.09) * s, 2.046, -0.115) : V(0.24 * s, 1.095, -0.164)
      glove.position.copy(hand)
      fit(arm, elbow, shoulder)
      fit(forearm, hand, elbow)
    }
  }
  return {
    root,
    update,
    tag,
    celebrate,
    dispose() {
      root.removeFromParent()
      root.traverse((m) => {
        if (!m.isMesh && !m.isSprite) return
        if (m.isMesh && ![box, torso, ball, helmet].includes(m.geometry)) m.geometry.dispose()
        if (m.material.map && m.material.map !== soft) m.material.map.dispose()
        m.material.dispose()
      })
    },
  }
}
