import * as T from 'three'
import { V, mesh, box, Batch, basic, glowTexture } from './geometry.js'
import { track, clamp } from './track.js'
import { createRacer } from './racer.js'
import { gifts } from './race.js'

let soft
const white = 0xffffff
const rim = new T.TorusGeometry(0.11, 0.006, 6, 40)
const across = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2)

function scooter(parent, color, template, root) {
  const frame = template.clone()
  parent.add(frame)
  let paint
  frame.traverse(part => {
    if (!part.isMesh) return
    part.castShadow = part.receiveShadow = true
    if (part.material.name === 'Paint') {
      paint ??= part.material.clone()
      paint.color.set(color)
      paint.emissive.set(color).multiplyScalar(0.15)
      part.material = paint
    }
  })
  const wheels = ['FrontWheel', 'RearWheel'].map(name => frame.getObjectByName(name))
  const neon = new Batch()
  for (const s of [-1, 1]) {
    neon.box(white, s * 0.131, 0.191, 0.02, 0.014, 0.024, 0.74)
    neon.bar(white, V(s * 0.033, 0.58, -0.474), V(s * 0.033, 1.16, -0.267), 0.012)
    for (const wheel of wheels) neon.add(rim, white, V(s * 0.048, wheel.position.y, wheel.position.z), null, across)
  }
  neon.box(white, 0, 0.275, 0.756, 0.14, 0.018, 0.016)
  const strip = basic(new T.Color(color).multiplyScalar(3.5))
  neon.build(parent, strip, false, false)
  const glow = new T.MeshBasicMaterial({
    map: soft, color: new T.Color(color).multiplyScalar(2), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
  })
  const pool = mesh(root, new T.PlaneGeometry(1.25, 2.3), glow, 0, 0.032, 0)
  pool.rotation.x = -Math.PI / 2
  const lamp = new T.Sprite(
    new T.SpriteMaterial({ map: soft, color: 0xff1c0a, depthWrite: false, blending: T.AdditiveBlending }),
  )
  lamp.position.set(0, 0.267, 0.79)
  lamp.scale.set(0.48, 0.29, 1)
  parent.add(lamp)
  const light = new T.Sprite(
    new T.SpriteMaterial({ map: soft, depthWrite: false, blending: T.AdditiveBlending }),
  )
  light.position.set(0, 0.18, 0.41)
  light.scale.set(1.08, 0.49, 1)
  parent.add(light)
  return { wheels, lamp, strip, light, pool, frame, paint }
}
export function createRider(scene, user, scooterTemplate, template) {
  soft ??= glowTexture()
  const root = new T.Group(),
    body = new T.Group()
  scene.add(root)
  root.add(body)
  const racer = createRacer(template, user.color)
  body.add(racer.model)
  const color = user.color
  const vehicle = new T.Group()
  body.add(vehicle)
  const { wheels, lamp, strip, light, pool, frame, paint } = scooter(vehicle, color, scooterTemplate, root)
  const shadow = mesh(
    root,
    new T.PlaneGeometry(1.38, 2.47),
    basic(0x040813, { map: soft, transparent: true, opacity: 0.91, depthWrite: false }),
    0,
    0.027,
    0,
  )
  shadow.rotation.x = -Math.PI / 2
  const tag = V()
  function update(p, now) {
    vehicle.visible = pool.visible = shadow.visible = true
    const t = track(p.d - 0.763, p.side),
      turn = p.lean
    root.position.set(t.x, 0, t.z)
    root.rotation.y = t.yaw - Math.atan2(p.drift, Math.max(5, p.speed))
    body.rotation.z = -turn * 0.8
    const duck = clamp(p.speed / 22, 0, 1),
      brake = clamp(-p.acc / 5, 0, 1)
    const tuck = duck * (p.nos ? 1 : 0.66) * (1 - brake * 0.65)
    const bounce = Math.sin(p.d * 1.8 + now) * 0.004 + Math.sin(now * 3) * 0.003
    racer.pose(turn, tuck, bounce)
    for (const wheel of wheels) wheel.rotation.x = -p.d / 0.166
    lamp.material.opacity = 0.64 + 0.36 * brake
    strip.color.set(color).multiplyScalar(p.nos ? 6 : 3.5)
    light.material.color.set(p.nos ? gifts[p.nos].color : color)
    light.material.opacity = p.nos ? 1 : 0.55
    root.updateMatrixWorld()
    tag.set(0, 0.241, 0).applyMatrix4(racer.head.matrixWorld)
  }
  function celebrate(rank, now, position, yaw) {
    root.visible = true
    vehicle.visible = pool.visible = shadow.visible = false
    root.position.copy(position)
    root.rotation.y = yaw + Math.PI
    body.rotation.z = 0
    const move = Math.sin(now * 4 + rank)
    racer.pose(0, 0, move * 0.006, rank)
  }
  return {
    root,
    color,
    update,
    tag,
    celebrate,
    dispose() {
      racer.dispose()
      frame.removeFromParent()
      paint.dispose()
      root.removeFromParent()
      root.traverse((m) => {
        if (!m.isMesh && !m.isSprite) return
        if (m.isMesh && m.geometry !== box) m.geometry.dispose()
        if (m.material.map && m.material.map !== soft) m.material.map.dispose()
        m.material.dispose()
      })
    },
  }
}
