import * as T from 'three'
import { V, mesh, Batch, basic, std, glowTexture } from './geometry.js'
import { track, clamp } from './track.js'
import { createRacer } from './racer.js'
import { gifts } from './race.js'

let soft, shadowTex, beamTex, scooterGeo, pbrMaps
const white = 0xffffff

function getPbrMaps() {
  if (pbrMaps) return pbrMaps
  const mk = (w, h, fn, repeat = 1) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    fn(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(repeat, repeat)
    t.anisotropy = 4
    return t
  }
  const tireMap = mk(512, 512, (c, w, h) => {
    c.fillStyle = '#1b1f26'
    c.fillRect(0, 0, w, h)
    // Subtle shoulder scrub & rubber grain
    c.fillStyle = '#232831'
    c.fillRect(0, h * 0.22, w, h * 0.12)
    c.fillRect(0, h * 0.66, w, h * 0.12)
    // Molded sidewall contour rings & fine radial ribs
    c.fillStyle = '#15181e'
    c.fillRect(0, h * 0.06, w, h * 0.10)
    c.fillRect(0, h * 0.84, w, h * 0.10)
    c.strokeStyle = '#282d36'
    c.lineWidth = 2
    for (let x = 0; x < w; x += 16) {
      c.beginPath()
      c.moveTo(x, h * 0.06)
      c.lineTo(x + 4, h * 0.18)
      c.moveTo(x, h * 0.94)
      c.lineTo(x + 4, h * 0.82)
      c.stroke()
    }
    // Deep center circumferential drainage channel + staggered sport V-grooves
    c.fillStyle = '#0c0e12'
    c.fillRect(0, h * 0.482, w, h * 0.036)
    c.lineWidth = 14
    c.lineCap = 'round'
    c.strokeStyle = '#0e1015'
    for (let x = -w * 0.5; x < w * 1.5; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.46)
      c.lineTo(x + 76, h * 0.24)
      c.moveTo(x + 64, h * 0.54)
      c.lineTo(x + 140, h * 0.76)
      c.stroke()
    }
  })
  tireMap.colorSpace = T.SRGBColorSpace
  const tireBump = mk(512, 512, (c, w, h) => {
    c.fillStyle = '#dadada'
    c.fillRect(0, 0, w, h)
    // Molded sidewall ribs
    c.strokeStyle = '#888888'
    c.lineWidth = 3
    for (let x = 0; x < w; x += 16) {
      c.beginPath()
      c.moveTo(x, h * 0.06)
      c.lineTo(x + 4, h * 0.18)
      c.moveTo(x, h * 0.94)
      c.lineTo(x + 4, h * 0.82)
      c.stroke()
    }
    // Center drainage groove & deeply carved directional sport V tread blocks
    c.fillStyle = '#242424'
    c.fillRect(0, h * 0.482, w, h * 0.036)
    c.lineWidth = 14
    c.lineCap = 'round'
    c.strokeStyle = '#262626'
    for (let x = -w * 0.5; x < w * 1.5; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.46)
      c.lineTo(x + 76, h * 0.24)
      c.moveTo(x + 64, h * 0.54)
      c.lineTo(x + 140, h * 0.76)
      c.stroke()
    }
    // Secondary shoulder sipes
    c.lineWidth = 6
    c.strokeStyle = '#404040'
    for (let x = 32; x < w; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.30)
      c.lineTo(x + 30, h * 0.19)
      c.moveTo(x + 64, h * 0.70)
      c.lineTo(x + 94, h * 0.81)
      c.stroke()
    }
  })
  const tireRough = mk(512, 512, (c, w, h) => {
    c.fillStyle = '#d4d4d4'
    c.fillRect(0, 0, w, h)
    // Satin sidewall rubber vs matte scrubbed contact crown
    c.fillStyle = '#b4b4b4'
    c.fillRect(0, 0, w, h * 0.20)
    c.fillRect(0, h * 0.80, w, h * 0.20)
    c.fillStyle = '#ececec'
    c.fillRect(0, h * 0.32, w, h * 0.36)
  })
  const carbonBump = mk(128, 128, (c, w, h) => {
    c.fillStyle = '#888888'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        c.fillStyle = ((x + y) / 8) % 2 ? '#b0b0b0' : '#5e5e5e'
        c.fillRect(x, y, 7, 7)
      }
    }
  }, 6)
  const alloyBrush = mk(128, 128, (c, w, h) => {
    c.fillStyle = '#909090'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 2) {
      const v = 132 + Math.round(Math.sin(y * 1.7) * 18)
      c.fillStyle = `rgb(${v},${v},${v})`
      c.fillRect(0, y, w, 1)
    }
  }, 4)
  pbrMaps = { tireMap, tireBump, tireRough, carbonBump, alloyBrush }
  return pbrMaps
}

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

function getScooterGeometries() {
  if (scooterGeo) return scooterGeo
  const wheelArc = new T.TorusGeometry(0.102, 0.0055, 8, 12, Math.PI * 0.28)
  wheelArc.rotateY(Math.PI / 2)
  const neonStrip = new T.CapsuleGeometry(0.0044, 0.28, 4, 8)
  neonStrip.rotateX(Math.PI / 2)
  scooterGeo = {
    wheelArc,
    neonStrip,
  }
  return scooterGeo
}

function buildScooterBody(sprung, unsprung, color, template, root) {
  const g = getScooterGeometries()
  const pbr = getPbrMaps()
  const paintMat = new T.MeshPhysicalMaterial({
    color,
    roughness: 0.24,
    metalness: 0.45,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
  })
  const carbonMat = new T.MeshPhysicalMaterial({
    color: 0x161922,
    roughness: 0.38,
    metalness: 0.42,
    clearcoat: 0.28,
    clearcoatRoughness: 0.32,
    bumpMap: pbr.carbonBump,
    bumpScale: 0.0025,
  })
  const alloyMat = new T.MeshPhysicalMaterial({
    color: 0xc8d2e0,
    roughness: 0.22,
    metalness: 0.90,
    bumpMap: pbr.alloyBrush,
    bumpScale: 0.0015,
    clearcoat: 0.35,
  })
  const rubberMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.tireMap,
    roughnessMap: pbr.tireRough,
    roughness: 0.92,
    metalness: 0.04,
    bumpMap: pbr.tireBump,
    bumpScale: 0.016,
  })
  const accentMat = std(0xf2f4f8, {
    roughness: 0.24,
    metalness: 0.14,
  })
  const screenMat = std(0x0c1424, {
    roughness: 0.14,
    metalness: 0.22,
    emissive: 0x0e344c,
    emissiveIntensity: 0.45,
  })
  const headGlassMat = std(0xd8e6ff, {
    roughness: 0.12,
    metalness: 0.15,
    emissive: 0xdceeff,
    emissiveIntensity: 0.05,
  })
  const tailLensMat = std(0x520006, {
    roughness: 0.18,
    metalness: 0.12,
    emissive: 0xcc000c,
    emissiveIntensity: 0.40,
  })

  // Dynamic round digital speedometer canvas texture mapped onto right-bar `SpeedoDial`
  const speedoCanvas = document.createElement('canvas')
  speedoCanvas.width = 256
  speedoCanvas.height = 256
  const speedoCtx = speedoCanvas.getContext('2d')
  const speedoTex = new T.CanvasTexture(speedoCanvas)
  speedoTex.colorSpace = T.SRGBColorSpace
  speedoTex.flipY = false
  const speedoMat = new T.MeshBasicMaterial({ map: speedoTex, toneMapped: false })
  let lastSpeedoKey = ''
  const drawSpeedo = (kmh, nosActive, accent) => {
    const k = `${kmh}|${nosActive ? accent : ''}`
    if (k === lastSpeedoKey) return
    lastSpeedoKey = k
    const c = speedoCtx
    c.clearRect(0, 0, 256, 256)
    const gBg = c.createRadialGradient(128, 118, 18, 128, 128, 128)
    gBg.addColorStop(0, '#121c2c')
    gBg.addColorStop(1, '#06090f')
    c.fillStyle = gBg
    c.beginPath()
    c.arc(128, 128, 126, 0, Math.PI * 2)
    c.fill()
    // Outer bezel track
    c.lineWidth = 14
    c.strokeStyle = '#1d293a'
    c.beginPath()
    c.arc(128, 128, 108, Math.PI * 0.78, Math.PI * 2.22)
    c.stroke()
    // Active speed arc (green -> purple/NOS color)
    const pct = clamp(kmh / 120, 0, 1)
    if (pct > 0.005) {
      c.strokeStyle = nosActive ? accent : kmh >= 88 ? '#835FE8' : '#37BD6B'
      c.lineCap = 'round'
      c.beginPath()
      c.arc(128, 128, 108, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * pct))
      c.stroke()
    }
    if (nosActive) {
      c.fillStyle = accent
      c.font = 'italic 900 22px Barlow, Arial, sans-serif'
      c.textAlign = 'center'
      c.fillText('NOS ON', 128, 66)
    }
    c.fillStyle = '#FEFFFF'
    c.font = 'italic 900 84px Barlow, Arial, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(String(kmh), 128, 126)
    c.fillStyle = nosActive ? accent : '#37BD6B'
    c.font = '800 22px Barlow, Arial, sans-serif'
    c.fillText('KM/H', 128, 184)
    speedoTex.needsUpdate = true
  }
  drawSpeedo(0, false, color)

  const resolveMat = (mat) => {
    const n = mat?.name || ''
    if (n.startsWith('PlayerPaint')) return paintMat
    if (n.startsWith('CarbonFrame')) return carbonMat
    if (n.startsWith('AlloyMetal')) return alloyMat
    if (n.startsWith('TireRubber')) return rubberMat
    if (n.startsWith('SpeedoDial')) return speedoMat
    if (n.startsWith('ScreenDark')) return screenMat
    if (n.startsWith('HeadGlass')) return headGlassMat
    if (n.startsWith('BrakeTailRed')) return tailLensMat
    if (n.startsWith('AccentWhite')) return accentMat
    return carbonMat
  }

  const clonePart = (name) => {
    const src = template?.getObjectByName(name)
    if (!src) return new T.Group()
    const cloned = src.clone(true)
    cloned.traverse((o) => {
      if (o.isMesh) {
        o.material = resolveMat(o.material)
        o.castShadow = o.receiveShadow = true
      }
    })
    return cloned
  }

  // Steered headtube pivot matches Blender's SteerSprung / FrontSwingarm origin at z = -0.485.
  const steerZ = -0.485
  const steerSprung = new T.Group()
  steerSprung.position.set(0, 0, steerZ)
  sprung.add(steerSprung)
  const steerUnsprung = new T.Group()
  steerUnsprung.position.set(0, 0, steerZ)
  unsprung.add(steerUnsprung)

  // Sprung chassis (deck, goose-neck, headtube, kicktail, rear coilovers) & steering cockpit
  const chassisObj = clonePart('ChassisSprung')
  chassisObj.position.set(0, 0, 0)
  sprung.add(chassisObj)

  const steerSprungObj = clonePart('SteerSprung')
  steerSprungObj.position.set(0, 0, 0)
  steerSprung.add(steerSprungObj)

  const frontZ = -0.635
  const rearZ = 0.650

  // Unsprung front leading-link suspension swingarm & fenders pivoted concentric to front axle (-0.635)
  const frontSwing = new T.Group()
  frontSwing.position.set(0, 0.166, frontZ - steerZ)
  steerUnsprung.add(frontSwing)
  const frontSwingObj = clonePart('FrontSwingarm')
  frontSwingObj.position.set(0, -0.166, -frontZ + steerZ)
  frontSwing.add(frontSwingObj)

  // Unsprung rear swingarm & bolted mudguard pivoted concentric to rear axle (0, 0.166, 0.650)
  const rearSwing = new T.Group()
  rearSwing.position.set(0, 0.166, rearZ)
  unsprung.add(rearSwing)
  const rearSwingObj = clonePart('RearSwingarm')
  rearSwingObj.position.set(0, -0.166, 0)
  rearSwing.add(rearSwingObj)

  // Separated rear monoshock coilover mounted under kicktail arch (0, 0.342, 0.372)
  const rearShock = new T.Group()
  rearShock.position.set(0, 0.342, 0.372)
  sprung.add(rearShock)
  const rearShockObj = clonePart('RearShock')
  rearShockObj.position.set(0, 0, 0)
  rearShock.add(rearShockObj)

  // Single-point spinning neon rim marker & cloned Blender rounded wheels + hub motors
  const strip = basic(new T.Color(color).multiplyScalar(1.1))
  const makeWheel = (name) => {
    const w = clonePart(name)
    w.name = name
    w.position.set(0, 0.166, name === 'FrontWheel' ? frontZ - steerZ : rearZ)
    for (const s of [-1, 1]) {
      const arc = new T.Mesh(g.wheelArc, strip)
      arc.position.x = s * 0.050
      w.add(arc)
    }
    if (name === 'FrontWheel') steerUnsprung.add(w)
    else unsprung.add(w)
    return w
  }
  const wheels = ['FrontWheel', 'RearWheel'].map(makeWheel)

  // Left & right under-deck neon strips (clean behind cooling fins & tucked under belly)
  const neon = new Batch()
  for (const s of [-1, 1]) {
    neon.add(g.neonStrip, white, V(s * 0.136, 0.184, 0.095))
    neon.add(g.neonStrip, white, V(s * 0.106, 0.146, 0.065))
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

  // Wraparound brake taillight glare anchored onto ChassisSprung kicktail lip (0, 0.354, 0.452)
  const lamp = new T.Sprite(
    new T.SpriteMaterial({ map: soft, color: 0xff1e0c, depthWrite: false, blending: T.AdditiveBlending }),
  )
  lamp.position.set(0, 0.354, 0.452)
  lamp.scale.set(0.36, 0.18, 1)
  sprung.add(lamp)

  const light = new T.Sprite(
    new T.SpriteMaterial({ map: soft, depthWrite: false, blending: T.AdditiveBlending }),
  )
  light.position.set(0, 0.14, 0.08)
  light.scale.set(0.92, 0.42, 1)
  sprung.add(light)

  // Night headlight lens halo & road light beam anchored to lower-headtube projector (0, 0.402, -0.605)
  const head = new T.Group()
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: soft,
      color: 0xe6f0ff,
      opacity: 0.42,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  halo.position.set(0, 0.402, -0.614 - steerZ)
  halo.scale.set(0.38, 0.28, 1)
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
    speedoTex.dispose()
    for (const m of [
      paintMat,
      carbonMat,
      alloyMat,
      rubberMat,
      accentMat,
      screenMat,
      speedoMat,
      headGlassMat,
      tailLensMat,
      strip,
      glow,
      lamp.material,
      light.material,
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
    frontSwing,
    rearSwing,
    rearShock,
    lamp,
    tailLensMat,
    headGlassMat,
    drawSpeedo,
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
  wheeliePivot.position.set(0, 0, 0.650)
  body.add(wheeliePivot)
  unsprung.position.set(0, 0, -0.650)
  sprung.position.set(0, 0, -0.650)
  wheeliePivot.add(unsprung, sprung)
  const racer = createRacer(template, user.color)
  sprung.add(racer.model)
  const color = user.color
  const {
    wheels,
    steerSprung,
    steerUnsprung,
    beamPivot,
    frontSwing,
    rearSwing,
    rearShock,
    lamp,
    tailLensMat,
    headGlassMat,
    drawSpeedo,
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
    headGlassMat.emissiveIntensity = night ? 2.4 : 0.05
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

    // Spring-damper suspension compression + weight-transfer pitch articulating front & rear C-swingarms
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
    frontSwing.rotation.x = clamp(Math.atan2(-(suspY + suspPitch * 0.445), 0.190), -0.18, 0.22)
    rearSwing.rotation.x = clamp(Math.atan2(suspY - suspPitch * 0.270, 0.380), -0.18, 0.22)
    // Track separated rear monoshock coilover between ChassisSprung kicktail arch & RearSwingarm bridge
    const cosP = Math.cos(suspPitch)
    const sinP = Math.sin(suspPitch)
    const topY = suspY + 0.342 * cosP - 0.372 * sinP
    const topZ = -0.650 + 0.342 * sinP + 0.372 * cosP
    const rx = rearSwing.rotation.x
    const cosR = Math.cos(rx)
    const sinR = Math.sin(rx)
    const botY = 0.166 + 0.032 * cosR + 0.258 * sinR
    const botZ = 0.032 * sinR - 0.258 * cosR
    const dY = botY - topY
    const dZ = botZ - topZ
    const shockLen = Math.hypot(dY, dZ)
    rearShock.rotation.x = (Math.atan2(-dZ, -dY) - -0.138) - suspPitch
    rearShock.scale.y = clamp(shockLen / 0.14538, 0.65, 1.25)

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
    lamp.scale.set(0.32 * s, 0.19 * s, 1)
    tailLensMat.emissiveIntensity = braking && flash > 0.5 ? 1.15 : 0.40

    strip.color.set(color).multiplyScalar(activeNos ? (cornerNos ? 1.45 : 1.85) : 1.1)
    drawSpeedo(Math.round((p?.speed || 0) * 3.6), activeNos, activeNos ? gifts[p.nos].color : color)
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
    sprung.position.set(0, 0, -0.650)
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
    povEyeV.set(0, 1.41, -0.14).applyMatrix4(sprung.matrixWorld)
    povEyeV.y = Math.max(1.02, povEyeV.y)
    eyeOut.copy(povEyeV)
    povDirV.set(0, 0.88, -4.6).applyMatrix4(sprung.matrixWorld)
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
