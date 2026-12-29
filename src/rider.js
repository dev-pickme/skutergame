import * as T from 'three'
import { V, mesh, Batch, basic, std, glowTexture } from './geometry.js'
import { track, clamp } from './track.js'
import { createRacer } from './racer.js'
import { gifts } from './race.js'

let soft, shadowTex, beamTex, scooterGeo
const white = 0xffffff

function contactShadowTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(256, 256)
  for (let y = 0; y < 256; y++) {
    const ny = (y - 128) / 116
    for (let x = 0; x < 256; x++) {
      const nx = (x - 128) / 96
      const r = Math.min(1, Math.hypot(nx, ny))
      const a = Math.pow(Math.max(0, 1 - r), 2.4)
      const k = (y * 256 + x) * 4
      img.data[k] = 10
      img.data[k + 1] = 14
      img.data[k + 2] = 24
      img.data[k + 3] = Math.round(a * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function headlightBeamTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')
  for (let y = 0; y < 256; y++) {
    const t = 1 - y / 255
    const fadeStart = Math.min(1, t * 5.2)
    const fadeEnd = Math.pow(Math.max(0, 1 - t), 1.85)
    const alpha = fadeStart * fadeEnd * 0.36
    const halfW = 16 + t * 48
    const g = ctx.createLinearGradient(64 - halfW, y, 64 + halfW, y)
    g.addColorStop(0, 'rgba(200, 226, 255, 0)')
    g.addColorStop(0.25, `rgba(218, 236, 255, ${alpha * 0.42})`)
    g.addColorStop(0.5, `rgba(240, 247, 255, ${alpha})`)
    g.addColorStop(0.75, `rgba(218, 236, 255, ${alpha * 0.42})`)
    g.addColorStop(1, 'rgba(200, 226, 255, 0)')
    ctx.fillStyle = g
    ctx.fillRect(64 - halfW, y, halfW * 2, 1)
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function roundedDeck(w, l, h, r, bevel = 0.012) {
  const hw = w * 0.5 - r,
    hl = l * 0.5 - r
  const s = new T.Shape()
  s.moveTo(-hw, -l * 0.5)
  s.lineTo(hw, -l * 0.5)
  s.quadraticCurveTo(w * 0.5, -l * 0.5, w * 0.5, -hl)
  s.lineTo(w * 0.5, hl)
  s.quadraticCurveTo(w * 0.5, l * 0.5, hw, l * 0.5)
  s.lineTo(-hw, l * 0.5)
  s.quadraticCurveTo(-w * 0.5, l * 0.5, -w * 0.5, hl)
  s.lineTo(-w * 0.5, -hl)
  s.quadraticCurveTo(-w * 0.5, -l * 0.5, -hw, -l * 0.5)
  const geo = new T.ExtrudeGeometry(s, {
    depth: h,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  })
  geo.rotateX(Math.PI / 2)
  geo.center()
  return geo
}

function roundedArchGeo(innerR, outerR, width, startAng, endAng, segs = 22) {
  const s = new T.Shape()
  for (let i = 0; i <= segs; i++) {
    const a = startAng + (endAng - startAng) * (i / segs)
    const x = Math.cos(a) * outerR,
      y = Math.sin(a) * outerR
    if (i === 0) s.moveTo(x, y)
    else s.lineTo(x, y)
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAng + (endAng - startAng) * (i / segs)
    s.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR)
  }
  s.closePath()
  const geo = new T.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: segs,
  })
  geo.translate(0, 0, -width * 0.5)
  geo.rotateY(Math.PI / 2)
  geo.computeVertexNormals()
  return geo
}

function roundedTireGeo() {
  const pts = []
  const rMid = 0.118,
    rRad = 0.048,
    wHalf = 0.056,
    steps = 18
  pts.push(new T.Vector2(0.098, -0.042))
  for (let i = 0; i <= steps; i++) {
    const t = -Math.PI * 0.62 + (Math.PI * 1.24 * i) / steps
    pts.push(new T.Vector2(rMid + Math.cos(t) * rRad, Math.sin(t) * wHalf))
  }
  pts.push(new T.Vector2(0.098, 0.042))
  const geo = new T.LatheGeometry(pts, 36)
  geo.rotateZ(Math.PI / 2)
  geo.computeVertexNormals()
  return geo
}

function getScooterGeometries() {
  if (scooterGeo) return scooterGeo
  const frontFender = roundedArchGeo(0.181, 0.194, 0.118, Math.PI * 0.36, Math.PI * 0.86, 20)
  const rearHugger = roundedArchGeo(0.181, 0.195, 0.128, Math.PI * 0.34, Math.PI * 1.06, 24)
  const wheelArc = new T.TorusGeometry(0.099, 0.0075, 10, 14, Math.PI * 0.28)
  wheelArc.rotateY(Math.PI / 2)
  const rimLip = new T.TorusGeometry(0.102, 0.006, 10, 32)
  rimLip.rotateY(Math.PI / 2)
  const rimBarrel = new T.CylinderGeometry(0.101, 0.101, 0.082, 28)
  rimBarrel.rotateZ(Math.PI / 2)
  const wheelHub = new T.CylinderGeometry(0.036, 0.036, 0.088, 18)
  wheelHub.rotateZ(Math.PI / 2)
  const wheelSpoke = new T.BoxGeometry(0.016, 0.072, 0.014)
  const neckGeo = new T.CylinderGeometry(0.042, 0.056, 0.25, 14)
  neckGeo.rotateX(Math.PI / 2)
  const noseGeo = new T.CylinderGeometry(0.040, 0.062, 0.26, 16)
  noseGeo.scale(1.08, 1, 1.35)
  const apronGeo = roundedDeck(0.135, 0.44, 0.044, 0.042, 0.012)
  apronGeo.rotateX(Math.PI / 2)
  const rearFenderBlade = roundedDeck(0.145, 0.21, 0.016, 0.048, 0.006)
  const plateMount = roundedDeck(0.095, 0.075, 0.012, 0.018, 0.004)
  plateMount.rotateX(Math.PI / 2)
  const rearCowlSide = roundedDeck(0.034, 0.30, 0.068, 0.014, 0.009)
  const headCowl = new T.CylinderGeometry(0.046, 0.052, 0.064, 18)
  headCowl.rotateX(Math.PI / 2)
  const headLens = new T.CylinderGeometry(0.038, 0.038, 0.016, 18)
  headLens.rotateX(Math.PI / 2)
  const tailBody = new T.CapsuleGeometry(0.024, 0.072, 6, 12)
  tailBody.rotateZ(Math.PI / 2)
  const tailLens = new T.CapsuleGeometry(0.013, 0.068, 4, 10)
  tailLens.rotateZ(Math.PI / 2)
  const neonStrip = new T.CapsuleGeometry(0.0055, 0.62, 4, 8)
  neonStrip.rotateX(Math.PI / 2)
  scooterGeo = {
    tireGeo: roundedTireGeo(),
    rimBarrel,
    rimLip,
    wheelHub,
    wheelSpoke,
    deckCore: roundedDeck(0.252, 0.76, 0.040, 0.065, 0.012),
    deckPad: roundedDeck(0.216, 0.69, 0.008, 0.052, 0.004),
    kicktail: roundedDeck(0.214, 0.16, 0.034, 0.048, 0.010),
    skirt: new T.CapsuleGeometry(0.017, 0.66, 6, 10),
    bellyTrim: roundedDeck(0.262, 0.70, 0.010, 0.068, 0.006),
    neckBeam: neckGeo,
    noseCowl: noseGeo,
    apron: apronGeo,
    rearCowlSide,
    rearFenderBlade,
    plateMount,
    forkUpper: new T.CylinderGeometry(0.022, 0.020, 0.31, 12),
    forkLower: new T.CylinderGeometry(0.016, 0.014, 0.26, 12),
    disc: new T.CylinderGeometry(0.074, 0.074, 0.008, 22),
    caliper: roundedDeck(0.024, 0.046, 0.032, 0.008, 0.003),
    stemMain: new T.CylinderGeometry(0.025, 0.036, 0.85, 16),
    stemRib: new T.CylinderGeometry(0.014, 0.018, 0.70, 12),
    bar: new T.CylinderGeometry(0.014, 0.014, 0.68, 14),
    grip: new T.CylinderGeometry(0.019, 0.019, 0.135, 14),
    lever: new T.CapsuleGeometry(0.006, 0.065, 4, 8),
    dash: roundedDeck(0.082, 0.048, 0.020, 0.014, 0.006),
    swingarm: new T.CapsuleGeometry(0.019, 0.25, 6, 10),
    fenderStay: new T.CapsuleGeometry(0.007, 0.19, 4, 8),
    shock: new T.CylinderGeometry(0.014, 0.012, 0.165, 12),
    coilRing: new T.TorusGeometry(0.023, 0.0055, 8, 16),
    forkSeal: new T.CylinderGeometry(0.025, 0.025, 0.026, 14),
    frontFender,
    rearHugger,
    tailBody,
    tailLens,
    neonStrip,
    wheelArc,
    headCowl,
    headLens,
  }
  scooterGeo.coilRing.rotateX(Math.PI / 2)
  scooterGeo.skirt.rotateX(Math.PI / 2)
  scooterGeo.swingarm.rotateX(Math.PI / 2)
  scooterGeo.lever.rotateX(Math.PI / 2)
  scooterGeo.disc.rotateZ(Math.PI / 2)
  scooterGeo.bar.rotateZ(Math.PI / 2)
  scooterGeo.grip.rotateZ(Math.PI / 2)
  return scooterGeo
}

function buildScooterBody(sprung, unsprung, color, template, root) {
  const g = getScooterGeometries()
  const paintMat = std(color, { roughness: 0.34, metalness: 0.35 })
  const carbonMat = std(0x1b202a, { roughness: 0.48, metalness: 0.32 })
  const alloyMat = std(0xc0cad8, { roughness: 0.24, metalness: 0.85 })
  const springMat = std(0x835fe8, { roughness: 0.32, metalness: 0.55 })
  const capMat = std(0x37bd6b, { roughness: 0.35, metalness: 0.48 })
  const rubberMat = std(0x12151c, { roughness: 0.85, metalness: 0.02 })

  const part = (host, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = mesh(host, geo, mat, x, y, z)
    if (rx || ry || rz) m.rotation.set(rx, ry, rz)
    m.castShadow = m.receiveShadow = true
    return m
  }

  // Sprung chassis: deck, anti-slip mat, kicktail, side fairings, steering column, cockpit & upper forks.
  part(sprung, g.deckCore, carbonMat, 0, 0.168, 0.02)
  part(sprung, g.deckPad, rubberMat, 0, 0.200, 0.02)
  part(sprung, g.kicktail, rubberMat, 0, 0.236, 0.38, -0.38)
  part(sprung, g.bellyTrim, paintMat, 0, 0.146, 0.02)
  for (const s of [-1, 1]) {
    part(sprung, g.skirt, paintMat, s * 0.132, 0.172, 0.02)
  }

  part(sprung, g.neckBeam, carbonMat, 0, 0.258, -0.40, 0.56)

  // Pivoted front steering assembly (handlebar, stem, upper forks) & unsprung lower wheel assembly around headtube z = -0.525.
  const steerZ = -0.525
  const steerSprung = new T.Group()
  steerSprung.position.set(0, 0, steerZ)
  sprung.add(steerSprung)
  const steerUnsprung = new T.Group()
  steerUnsprung.position.set(0, 0, steerZ)
  unsprung.add(steerUnsprung)

  part(steerSprung, g.noseCowl, paintMat, 0, 0.365, -0.485 - steerZ, 0.18)
  part(steerSprung, g.apron, carbonMat, 0, 0.56, -0.482 - steerZ, 0.14)

  // Inverted front suspension upper fork tubes + compression coil assemblies (anchored at wheel slider rising toward fork seal)
  const frontSpringGroups = []
  for (const s of [-1, 1]) {
    part(steerSprung, g.forkUpper, carbonMat, s * 0.068, 0.375, -0.532 - steerZ, 0.16)
    part(steerSprung, g.forkSeal, capMat, s * 0.068, 0.268, -0.562 - steerZ, 0.16)
    const fg = new T.Group()
    fg.position.set(s * 0.068, 0.188, -0.585 - steerZ)
    fg.rotation.x = 0.16
    for (let c = 0; c < 4; c++) part(fg, g.coilRing, springMat, 0, 0.018 + c * 0.017, 0)
    steerUnsprung.add(fg)
    frontSpringGroups.push(fg)
  }

  // Unsprung front axle components (stay at wheel height while fork upper slides down over them)
  for (const s of [-1, 1]) {
    part(steerUnsprung, g.forkLower, alloyMat, s * 0.068, 0.248, -0.572 - steerZ, 0.16)
  }
  part(steerUnsprung, g.disc, alloyMat, -0.052, 0.166, -0.593 - steerZ)
  part(steerUnsprung, g.caliper, capMat, -0.056, 0.210, -0.542 - steerZ, 0.25)
  part(steerUnsprung, g.frontFender, paintMat, 0, 0.166, -0.593 - steerZ)

  // Tapered steering column, front paint rib, wide cockpit handlebar, grips, levers & dash.
  part(steerSprung, g.stemMain, carbonMat, 0, 0.80, -0.455 - steerZ, 0.14)
  part(steerSprung, g.stemRib, paintMat, 0, 0.79, -0.470 - steerZ, 0.14)
  part(steerSprung, g.bar, alloyMat, 0, 1.225, -0.392 - steerZ)
  part(steerSprung, g.dash, carbonMat, 0, 1.242, -0.382 - steerZ, -0.22)
  for (const s of [-1, 1]) {
    part(steerSprung, g.grip, rubberMat, s * 0.285, 1.225, -0.392 - steerZ)
    part(steerSprung, g.lever, alloyMat, s * 0.23, 1.212, -0.425 - steerZ, 0, s * 0.18)
  }

  // Rear articulated swingarm, solid tire-hugging rear mudguard (spakbor belakang) & dual coilover shocks.
  const rearSwing = new T.Group()
  rearSwing.position.set(0, 0.166, 0.593)
  unsprung.add(rearSwing)
  for (const s of [-1, 1]) {
    part(rearSwing, g.swingarm, carbonMat, s * 0.068, 0.006, -0.108)
    part(unsprung, g.fenderStay, alloyMat, s * 0.068, 0.215, 0.678, -0.68)
  }
  part(unsprung, g.disc, alloyMat, -0.054, 0.166, 0.593)
  part(unsprung, g.caliper, capMat, -0.058, 0.214, 0.546, -0.25)
  part(unsprung, g.rearHugger, carbonMat, 0, 0.166, 0.593)

  const rearSpringGroups = []
  for (const s of [-1, 1]) {
    part(sprung, g.rearCowlSide, paintMat, s * 0.098, 0.242, 0.51, -0.22)
    part(sprung, g.shock, alloyMat, s * 0.072, 0.236, 0.492, -0.52)
    part(sprung, g.forkSeal, capMat, s * 0.072, 0.292, 0.456, -0.52)
    const sg = new T.Group()
    sg.position.set(s * 0.072, 0.286, 0.460)
    sg.rotation.x = -0.52
    for (let c = 0; c < 5; c++) part(sg, g.coilRing, springMat, 0, -0.018 - c * 0.022, 0)
    sprung.add(sg)
    rearSpringGroups.push(sg)
  }

  // Sculpted sport rear fender tail extension (spakbor belakang) & LED taillight housing.
  part(sprung, g.rearFenderBlade, paintMat, 0, 0.298, 0.64, -0.26)
  part(sprung, g.rearFenderBlade, carbonMat, 0, 0.278, 0.72, -0.44)
  part(sprung, g.plateMount, carbonMat, 0, 0.224, 0.79, -0.48)
  part(sprung, g.tailBody, carbonMat, 0, 0.305, 0.735, -0.22)
  const tailLens = part(sprung, g.tailLens, basic(new T.Color(0.75, 0.02, 0.02)), 0, 0.304, 0.752, -0.22)

  // Rounded sport racing tires + multi-spoke alloy rims + single spinning neon point mark on each wheel.
  const strip = basic(new T.Color(color).multiplyScalar(1.1))
  const makeWheel = (name) => {
    const w = new T.Group()
    w.name = name
    w.position.set(0, 0.166, name === 'FrontWheel' ? -0.593 : 0.593)
    part(w, g.tireGeo, rubberMat, 0, 0, 0)
    part(w, g.rimBarrel, alloyMat, 0, 0, 0)
    part(w, g.wheelHub, carbonMat, 0, 0, 0)
    for (const s of [-1, 1]) part(w, g.rimLip, alloyMat, s * 0.041, 0, 0)
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      part(w, g.wheelSpoke, k % 2 ? carbonMat : alloyMat, 0, Math.cos(a) * 0.062, Math.sin(a) * 0.062, a)
    }
    for (const s of [-1, 1]) {
      const arc = new T.Mesh(g.wheelArc, strip)
      arc.position.x = s * 0.042
      w.add(arc)
    }
    if (name === 'FrontWheel') {
      w.position.z -= steerZ
      steerUnsprung.add(w)
    } else {
      unsprung.add(w)
    }
    return w
  }
  const wheels = ['FrontWheel', 'RearWheel'].map(makeWheel)

  // Under-deck neon light strips ONLY on left and right lower sides of the sprung deck.
  const neon = new Batch()
  for (const s of [-1, 1]) {
    neon.add(g.neonStrip, white, V(s * 0.126, 0.132, 0.02))
  }
  neon.build(sprung, strip, false, false)

  // Soft under-scooter glow pool.
  const glow = new T.MeshBasicMaterial({
    map: soft,
    color: new T.Color(color).multiplyScalar(0.65),
    transparent: true,
    opacity: 0.34,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const pool = mesh(root, new T.PlaneGeometry(1.15, 2.05), glow, 0, 0.032, 0)
  pool.rotation.x = -Math.PI / 2

  const lamp = new T.Sprite(
    new T.SpriteMaterial({ map: soft, color: 0xff1e0c, depthWrite: false, blending: T.AdditiveBlending }),
  )
  lamp.position.set(0, 0.304, 0.772)
  lamp.scale.set(0.36, 0.21, 1)
  sprung.add(lamp)

  const light = new T.Sprite(
    new T.SpriteMaterial({ map: soft, depthWrite: false, blending: T.AdditiveBlending }),
  )
  light.position.set(0, 0.14, 0.15)
  light.scale.set(0.92, 0.42, 1)
  sprung.add(light)

  // Front cowl & LED light housing mounted forward on the pivoting steering column.
  const head = new T.Group()
  const cowl = new T.Mesh(g.headCowl, carbonMat)
  cowl.position.set(0, 0.94, -0.456 - steerZ)
  cowl.rotation.x = 0.14
  head.add(cowl)
  const lens = new T.Mesh(g.headLens, basic(new T.Color(1.85, 1.95, 2.25)))
  lens.position.set(0, 0.938, -0.482 - steerZ)
  lens.rotation.x = 0.14
  head.add(lens)
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: soft,
      color: 0xe6f0ff,
      opacity: 0.38,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  halo.position.set(0, 0.936, -0.505 - steerZ)
  halo.scale.set(0.40, 0.30, 1)
  head.add(halo)

  const beamPivot = new T.Group()
  beamPivot.position.set(0, 0.036, steerZ)
  root.add(beamPivot)
  const beam = mesh(
    beamPivot,
    new T.PlaneGeometry(3.5, 9.6),
    basic(0xffffff, {
      map: beamTex,
      transparent: true,
      opacity: 0.28,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    0,
    0,
    -5.4 - steerZ,
  )
  beam.rotation.x = -Math.PI / 2
  head.visible = beam.visible = false
  steerSprung.add(head)

  const dispose = () => {
    for (const m of [
      paintMat,
      carbonMat,
      alloyMat,
      springMat,
      capMat,
      rubberMat,
      tailLens.material,
      strip,
      glow,
      lamp.material,
      light.material,
      lens.material,
      halo.material,
      beam.material,
    ]) {
      m.dispose()
    }
  }

  return {
    wheels,
    steerSprung,
    steerUnsprung,
    beamPivot,
    rearSwing,
    frontSpringGroups,
    rearSpringGroups,
    lamp,
    tailLens,
    strip,
    light,
    pool,
    head,
    beam,
    dispose,
  }
}

export function createRider(scene, user, scooterTemplate, template) {
  soft ??= glowTexture()
  shadowTex ??= contactShadowTexture()
  beamTex ??= headlightBeamTexture()
  const root = new T.Group(),
    body = new T.Group(),
    wheeliePivot = new T.Group(),
    sprung = new T.Group(),
    unsprung = new T.Group()
  scene.add(root)
  root.add(body)
  wheeliePivot.position.set(0, 0, 0.593)
  body.add(wheeliePivot)
  unsprung.position.set(0, 0, -0.593)
  sprung.position.set(0, 0, -0.593)
  wheeliePivot.add(unsprung, sprung)
  const racer = createRacer(template, user.color)
  sprung.add(racer.model)
  const color = user.color
  const {
    wheels,
    steerSprung,
    steerUnsprung,
    beamPivot,
    rearSwing,
    frontSpringGroups,
    rearSpringGroups,
    lamp,
    tailLens,
    strip,
    light,
    pool,
    head,
    beam,
    dispose: disposeBody,
  } = buildScooterBody(sprung, unsprung, color, scooterTemplate, root)
  const shadow = mesh(
    root,
    new T.PlaneGeometry(0.92, 1.92),
    basic(0xffffff, { map: shadowTex, transparent: true, opacity: 0.48, depthWrite: false }),
    0,
    0.025,
    0,
  )
  shadow.rotation.x = -Math.PI / 2
  const tag = V(),
    povEyeV = V(),
    povDirV = V()
  let lastNow = 0,
    suspY = 0,
    suspVel = 0,
    suspPitch = 0,
    suspPitchVel = 0,
    smoothWheelie = 0

  function update(p, now, night = false, frameDt = null, povHide = false) {
    const dt = frameDt && frameDt > 0 ? clamp(frameDt, 0.001, 0.06) : (lastNow ? clamp(now - lastNow, 0.001, 0.06) : 1 / 60)
    lastNow = now
    if (racer.model.parent !== sprung) sprung.add(racer.model)
    sprung.visible = unsprung.visible = pool.visible = shadow.visible = true
    racer.model.visible = !povHide
    head.visible = beam.visible = night
    const t = track(p.d - 0.763, p.side),
      turn = p.lean,
      steerAngle = clamp(p.steer ?? (-Math.atan2(p.drift || 0, Math.max(7, p.speed)) * 1.4), -0.36, 0.36),
      rub = p.rub || 0,
      rubShake = rub > 0.05 ? Math.sin(now * 24) * rub * 0.016 : 0,
      fall = p.fall || 0,
      fallDir = p.fallDir || 1,
      activeNos = Boolean(p.nos),
      cornerNos = Boolean(p.nos && p.nosCorner),
      wheelieRaw = p.wheelie || 0
    const yaw = t.yaw - Math.atan2(p.drift, Math.max(5, p.speed))
    const roll = -turn * 0.78 + rubShake + (fall ? Math.sin(fall * 14) * fall * 0.28 * fallDir : 0)
    const wheelieTarget = wheelieRaw > 0
      ? Math.pow(Math.sin(clamp(wheelieRaw, 0, 1) * Math.PI), 0.72) * (p.nos === 'Lion' ? 0.23 : p.nos === 'Galaxy' ? 0.20 : 0.17)
      : 0
    smoothWheelie += (wheelieTarget - smoothWheelie) * (1 - Math.exp(-22 * dt))
    const wheelieLift = smoothWheelie
    root.position.set(t.x, 0, t.z)
    root.rotation.y = yaw
    body.rotation.z = roll
    wheeliePivot.rotation.x = wheelieLift
    steerSprung.rotation.y = steerAngle + rubShake * 0.6
    steerUnsprung.rotation.y = steerAngle + rubShake * 0.6
    beamPivot.rotation.y = steerAngle + rubShake * 0.6

    // Spring-damper suspension compression + smooth weight transfer pitch (rear tire stays planted during wheelie!)
    const curbWave = Math.abs(p.side) > 4.65 ? Math.sin(p.d * 3.14) * 0.011 : 0
    const ripple = (Math.sin(p.d * 1.45 + now * 2.2) * 0.004 + curbWave) * clamp(p.speed / 14, 0, 1)
    const staticSquat = -0.011 - clamp(Math.abs(turn) * p.speed * 0.0005, 0, 0.018) - (fall > 0 ? 0.022 * fall : 0) - wheelieLift * 0.09
    const targetY = staticSquat + ripple
    const targetPitch = clamp(p.acc * 0.0085 - wheelieLift * 0.16, -0.056, 0.042)
    suspVel = (suspVel + (targetY - suspY) * 85 * dt) * Math.exp(-14 * dt)
    suspY = clamp(suspY + suspVel * dt, -0.052, 0.024)
    suspPitchVel = (suspPitchVel + (targetPitch - suspPitch) * 72 * dt) * Math.exp(-13.5 * dt)
    suspPitch = clamp(suspPitch + suspPitchVel * dt, -0.064, 0.054)

    sprung.position.y = suspY
    sprung.rotation.x = suspPitch
    const frontComp = clamp((-suspY + suspPitch * 0.55) * 9.5 - wheelieLift * 1.4, -0.28, 0.52)
    const rearComp = clamp((-suspY - suspPitch * 0.55) * 9.5 + wheelieLift * 1.5, -0.25, 0.55)
    rearSwing.rotation.x = Math.atan2(-suspY + suspPitch * 0.25, 0.233)
    for (const fg of frontSpringGroups) fg.scale.y = clamp(1 - frontComp, 0.54, 1.24)
    for (const sg of rearSpringGroups) sg.scale.y = clamp(1 - rearComp, 0.54, 1.24)

    const duck = clamp(p.speed / (100 / 3.6), 0, 1),
      brake = clamp(-p.acc / 5, 0, 1)
    const tuck = duck * (activeNos ? 1 : 0.66) * (1 - brake * 0.65)
    const launch = clamp(p.speed / 7, 0, 1)
    const bounce = Math.sin(p.d * 1.8 + now) * 0.002
    racer.pose(turn, tuck, bounce, -1, now, launch, dt, p.acc, fall, fallDir, steerAngle)
    for (const wheel of wheels) wheel.rotation.x = -p.d / 0.166

    const braking = p.acc < -0.55 && p.speed > 0.5
    const flash = braking ? (Math.sin(now * 52) > 0 ? 1 : 0.12) : 0.34
    lamp.material.opacity = flash
    const s = braking && flash > 0.5 ? 1.45 : 1
    lamp.scale.set(0.36 * s, 0.21 * s, 1)
    tailLens.material.color.setRGB(braking && flash > 0.5 ? 3.2 : 0.72, 0.02, 0.02)

    strip.color.set(color).multiplyScalar(activeNos ? (cornerNos ? 1.45 : 1.85) : 1.1)
    light.material.color.set(activeNos ? gifts[p.nos].color : color)
    light.material.opacity = activeNos ? (cornerNos ? 0.34 : 0.46) : 0.22
    root.updateMatrixWorld()
    tag.set(0, 0.241, 0).applyMatrix4(racer.head.matrixWorld)
  }

  function celebrate(rank, now, position, yaw) {
    smoothWheelie = 0
    root.visible = true
    unsprung.visible = pool.visible = shadow.visible = head.visible = beam.visible = false
    sprung.visible = false
    racer.model.visible = true
    sprung.position.set(0, 0, -0.593)
    sprung.rotation.set(0, 0, 0)
    wheeliePivot.rotation.set(0, 0, 0)
    if (racer.model.parent !== body) body.add(racer.model)
    root.position.copy(position)
    root.rotation.y = yaw + Math.PI
    body.rotation.z = 0
    racer.pose(0, 0, 0, rank, now)
  }

  function povMount(eyeOut, lookOut, p) {
    root.updateMatrixWorld()
    povEyeV.set(0, 1.36, -0.16).applyMatrix4(sprung.matrixWorld)
    povEyeV.y = Math.max(1.02, povEyeV.y)
    eyeOut.copy(povEyeV)
    povDirV.set(0, 0.78, -4.6).applyMatrix4(sprung.matrixWorld)
    const ahead = track((p?.d || 0) + 14, (p?.side || 0) + (p?.lean || 0) * 1.15)
    lookOut.set(ahead.x, 0.88, ahead.z).lerp(povDirV, 0.44)
  }

  return {
    root,
    tag,
    color,
    update,
    povMount,
    celebrate,
    dispose() {
      root.removeFromParent()
      racer.dispose()
      disposeBody()
      shadow.material.dispose()
    },
  }
}
