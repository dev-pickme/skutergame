import * as T from 'three'
import { V, mesh, Batch, basic, std, glowTexture, heightCanvasToNormal, createVolumetricBeamMaterial } from './geometry.js'
import { track, clamp } from './track.js'
import { createRacer } from './racer.js'
import { gifts } from './race.js'

let soft, shadowTex, beamTex, scooterGeo, pbrMaps
const white = 0xffffff

function getPbrMaps() {
  if (pbrMaps) return pbrMaps
  const mkCanvas = (w, h, fn) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    fn(c.getContext('2d'), w, h)
    return c
  }
  const toTex = (canvas, repeat = 1, srgb = false) => {
    const t = new T.CanvasTexture(canvas)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(repeat, repeat)
    t.anisotropy = 8
    return t
  }

  // 1. Pro-Compound Sport Tire Albedo + True Tangent-Space NormalMap + RoughnessMap
  const tireMapC = mkCanvas(512, 512, (c, w, h) => {
    c.fillStyle = '#191d24'
    c.fillRect(0, 0, w, h)
    // Subtle matte scrubbed tread crown vs satin sidewall shoulder
    c.fillStyle = '#232832'
    c.fillRect(0, h * 0.22, w, h * 0.13)
    c.fillRect(0, h * 0.65, w, h * 0.13)
    c.fillStyle = '#14171d'
    c.fillRect(0, h * 0.05, w, h * 0.11)
    c.fillRect(0, h * 0.84, w, h * 0.11)
    // Crisp motorsport white/grey compound sidewall pinstripe ticks
    c.strokeStyle = '#3c4350'
    c.lineWidth = 2.5
    for (let x = 0; x < w; x += 14) {
      c.beginPath()
      c.moveTo(x, h * 0.06)
      c.lineTo(x + 4, h * 0.17)
      c.moveTo(x, h * 0.94)
      c.lineTo(x + 4, h * 0.83)
      c.stroke()
    }
    // Deep circumferential center drainage groove & staggered directional sport V-treads
    c.fillStyle = '#0b0d11'
    c.fillRect(0, h * 0.482, w, h * 0.036)
    c.lineWidth = 14
    c.lineCap = 'round'
    c.strokeStyle = '#0d0f14'
    for (let x = -w * 0.5; x < w * 1.5; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.46)
      c.lineTo(x + 76, h * 0.23)
      c.moveTo(x + 64, h * 0.54)
      c.lineTo(x + 140, h * 0.77)
      c.stroke()
    }
  })
  const tireHeightC = mkCanvas(512, 512, (c, w, h) => {
    c.fillStyle = '#dcdcdc'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#888888'
    c.lineWidth = 3
    for (let x = 0; x < w; x += 14) {
      c.beginPath()
      c.moveTo(x, h * 0.06)
      c.lineTo(x + 4, h * 0.17)
      c.moveTo(x, h * 0.94)
      c.lineTo(x + 4, h * 0.83)
      c.stroke()
    }
    c.fillStyle = '#202020'
    c.fillRect(0, h * 0.482, w, h * 0.036)
    c.lineWidth = 14
    c.lineCap = 'round'
    c.strokeStyle = '#242424'
    for (let x = -w * 0.5; x < w * 1.5; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.46)
      c.lineTo(x + 76, h * 0.23)
      c.moveTo(x + 64, h * 0.54)
      c.lineTo(x + 140, h * 0.77)
      c.stroke()
    }
    c.lineWidth = 6
    c.strokeStyle = '#424242'
    for (let x = 32; x < w; x += 128) {
      c.beginPath()
      c.moveTo(x, h * 0.30)
      c.lineTo(x + 30, h * 0.19)
      c.moveTo(x + 64, h * 0.70)
      c.lineTo(x + 94, h * 0.81)
      c.stroke()
    }
  })
  const tireRoughC = mkCanvas(512, 512, (c, w, h) => {
    c.fillStyle = '#d0d0d0'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#acacac'
    c.fillRect(0, 0, w, h * 0.20)
    c.fillRect(0, h * 0.80, w, h * 0.20)
    c.fillStyle = '#ececec'
    c.fillRect(0, h * 0.31, w, h * 0.38)
  })

  // 2. True 2x2 Woven Twill Carbon Fiber (Albedo + Tangent-Space Normal + Roughness)
  const carbonMapC = mkCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#14171f'
    c.fillRect(0, 0, w, h)
    const step = 16
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const phase = ((x / step) + (y / step)) % 4
        const warp = phase < 2
        const g = warp
          ? c.createLinearGradient(x, y, x + step, y)
          : c.createLinearGradient(x, y, x, y + step)
        g.addColorStop(0, '#10131a')
        g.addColorStop(0.5, warp ? '#343c4c' : '#242a36')
        g.addColorStop(1, '#10131a')
        c.fillStyle = g
        c.fillRect(x + 1, y + 1, step - 1.5, step - 1.5)
      }
    }
  })
  const carbonHeightC = mkCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#505050'
    c.fillRect(0, 0, w, h)
    const step = 16
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const phase = ((x / step) + (y / step)) % 4
        const warp = phase < 2
        const g = warp
          ? c.createLinearGradient(x, y, x + step, y)
          : c.createLinearGradient(x, y, x, y + step)
        g.addColorStop(0, '#444444')
        g.addColorStop(0.5, warp ? '#e2e2e2' : '#b4b4b4')
        g.addColorStop(1, '#444444')
        c.fillStyle = g
        c.fillRect(x + 1, y + 1, step - 1.5, step - 1.5)
      }
    }
  })
  const carbonRoughC = mkCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#545454'
    c.fillRect(0, 0, w, h)
    const step = 16
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const phase = ((x / step) + (y / step)) % 4
        c.fillStyle = phase < 2 ? '#343434' : '#6c6c6c'
        c.fillRect(x + 1, y + 1, step - 2, step - 2)
      }
    }
  })

  // 3. Automotive Metallic Micro-Flake NormalMap for Candy Clearcoat Paint
  const flakeHeightC = mkCanvas(256, 256, (c, w, h) => {
    const img = c.createImageData(w, h)
    const d = img.data
    let seed = 4219
    for (let i = 0; i < w * h; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const v = 112 + ((seed >>> 24) & 31)
      const k = i * 4
      d[k] = d[k + 1] = d[k + 2] = v
      d[k + 3] = 255
    }
    c.putImageData(img, 0, 0)
  })

  // 4. CNC-Machined Directional Brushed Billet Aluminum NormalMap + RoughnessMap
  const alloyHeightC = mkCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#808080'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y++) {
      const v = 118 + Math.round(Math.sin(y * 1.9) * 20 + Math.cos(y * 4.3) * 10)
      c.fillStyle = `rgb(${v},${v},${v})`
      c.fillRect(0, y, w, 1)
    }
  })

  // 5. Cross-Drilled Ventilated Stainless Brake Disc Rotor Texture (radial slots + lathe sweep + heat-blued rim)
  const rotorMapC = mkCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#9aa4b4'
    c.fillRect(0, 0, w, h)
    const cx = w / 2,
      cy = h / 2
    // Concentric machined brake-pad wear rings
    for (let r = 46; r < 122; r += 3) {
      const v = 148 + Math.round(Math.sin(r * 0.9) * 22)
      c.strokeStyle = `rgb(${v},${v + 4},${v + 10})`
      c.lineWidth = 2
      c.beginPath()
      c.arc(cx, cy, r, 0, Math.PI * 2)
      c.stroke()
    }
    // Dark anodized inner carrier spider
    c.fillStyle = '#1b202a'
    c.beginPath()
    c.arc(cx, cy, 52, 0, Math.PI * 2)
    c.fill()
    // 6 floating gold rotor bobbins connecting carrier to steel braking ring
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      c.fillStyle = '#e5b22a'
      c.beginPath()
      c.arc(cx + Math.cos(a) * 53, cy + Math.sin(a) * 53, 6.5, 0, Math.PI * 2)
      c.fill()
    }
    // Cross-drilled ventilation holes & sweeping slots
    c.fillStyle = '#0e1118'
    for (let i = 0; i < 12; i++) {
      const base = (i / 12) * Math.PI * 2
      for (let j = 0; j < 3; j++) {
        const a = base + j * 0.085
        const r = 72 + j * 17
        c.beginPath()
        c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 4.2, 0, Math.PI * 2)
        c.fill()
      }
    }
  })

  // 6. Prismatic Fluted Headlight & Taillight Optical Lens NormalMap + Anti-Slip Diamond Grip-Tape NormalMap
  const lensHeightC = mkCanvas(128, 128, (c, w, h) => {
    const img = c.createImageData(w, h)
    const d = img.data
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const flute = Math.sin((x / w) * Math.PI * 32) * 0.36 + Math.sin((y / h) * Math.PI * 16) * 0.14 + 0.5
        const v = Math.round(clamp(flute, 0, 1) * 255)
        const k = (y * w + x) * 4
        d[k] = d[k + 1] = d[k + 2] = v
        d[k + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
  })
  const gripHeightC = mkCanvas(128, 128, (c, w, h) => {
    const img = c.createImageData(w, h)
    const d = img.data
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * Math.PI * 16
        const v = (y / h) * Math.PI * 16
        const knurl = 0.5 + 0.45 * Math.sin(u + v) * Math.cos(u - v)
        const val = Math.round(clamp(knurl, 0, 1) * 255)
        const k = (y * w + x) * 4
        d[k] = d[k + 1] = d[k + 2] = val
        d[k + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
  })

  pbrMaps = {
    tireMap: toTex(tireMapC, 1, true),
    tireNormal: heightCanvasToNormal(tireHeightC, 3.3, 1),
    tireRough: toTex(tireRoughC, 1, false),
    carbonMap: toTex(carbonMapC, 7, true),
    carbonNormal: heightCanvasToNormal(carbonHeightC, 2.4, 7),
    carbonRough: toTex(carbonRoughC, 7, false),
    flakeNormal: heightCanvasToNormal(flakeHeightC, 0.9, 8),
    alloyNormal: heightCanvasToNormal(alloyHeightC, 1.6, 4),
    rotorMap: toTex(rotorMapC, 1, true),
    rotorNormal: heightCanvasToNormal(rotorMapC, 2.5, 1),
    lensNormal: heightCanvasToNormal(lensHeightC, 2.2, 2),
    gripNormal: heightCanvasToNormal(gripHeightC, 2.1, 6),
  }
  return pbrMaps
}

function contactShadowTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(256, 256)
  for (let y = 0; y < 256; y++) {
    const ny = (y - 128) / 114
    for (let x = 0; x < 256; x++) {
      const nx = (x - 128) / 92
      const bodyAo = Math.pow(Math.max(0, 1 - Math.min(1, Math.hypot(nx, ny))), 2.1) * 0.72
      // Tight contact AO lobes right underneath front (-0.65) and rear (+0.65) tire patches
      const frontPatch = Math.exp(-(nx * nx * 16 + (ny + 0.56) * (ny + 0.56) * 24)) * 0.65
      const rearPatch = Math.exp(-(nx * nx * 16 + (ny - 0.56) * (ny - 0.56) * 24)) * 0.65
      const a = clamp(bodyAo + frontPatch + rearPatch, 0, 1)
      const k = (y * 256 + x) * 4
      img.data[k] = 8
      img.data[k + 1] = 11
      img.data[k + 2] = 18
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
    const fadeStart = Math.min(1, t * 4.2)
    const fadeEnd = Math.pow(Math.max(0, 1 - t), 2.25)
    const alpha = fadeStart * fadeEnd * 0.20
    const halfW = 14 + t * 50
    const g = ctx.createLinearGradient(64 - halfW, y, 64 + halfW, y)
    g.addColorStop(0, 'rgba(200, 224, 255, 0)')
    g.addColorStop(0.28, `rgba(218, 236, 255, ${alpha * 0.36})`)
    g.addColorStop(0.5, `rgba(238, 246, 255, ${alpha})`)
    g.addColorStop(0.72, `rgba(218, 236, 255, ${alpha * 0.36})`)
    g.addColorStop(1, 'rgba(200, 224, 255, 0)')
    ctx.fillStyle = g
    ctx.fillRect(64 - halfW, y, halfW * 2, 1)
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function getScooterGeometries() {
  if (scooterGeo) return scooterGeo
  const wheelArc = new T.TorusGeometry(0.104, 0.0055, 8, 14, Math.PI * 0.28)
  wheelArc.rotateY(Math.PI / 2)
  const neonStrip = new T.CapsuleGeometry(0.0046, 0.28, 4, 8)
  neonStrip.rotateX(Math.PI / 2)
  // Cross-drilled steel brake rotor disc (oriented on YZ plane facing X)
  const brakeDisc = new T.CylinderGeometry(0.096, 0.096, 0.006, 24)
  brakeDisc.rotateZ(Math.PI / 2)
  const hubNut = new T.CylinderGeometry(0.017, 0.017, 0.014, 6)
  hubNut.rotateZ(Math.PI / 2)
  const hubBolt = new T.CylinderGeometry(0.0048, 0.0048, 0.010, 6)
  hubBolt.rotateZ(Math.PI / 2)
  // 4-Piston Brembo-style hydraulic brake caliper
  const caliper = new T.BoxGeometry(0.032, 0.056, 0.036)
  // Inverted USD Gold Hydraulic Fork Cartridge + Chrome Piston
  const forkTube = new T.CylinderGeometry(0.016, 0.015, 0.145, 12)
  const forkPiston = new T.CylinderGeometry(0.010, 0.010, 0.095, 10)
  // Rear monoshock helical coil rings + nitrogen piggyback canister
  const coilRing = new T.TorusGeometry(0.025, 0.0048, 8, 18)
  coilRing.rotateX(Math.PI / 2)
  const reservoir = new T.CylinderGeometry(0.013, 0.013, 0.072, 12)
  // CNC Handlebar MotoGP brake lever guard & lever blades + steering damper
  const leverGuard = new T.TorusGeometry(0.036, 0.0046, 8, 14, Math.PI * 0.78)
  const brakeLever = new T.BoxGeometry(0.082, 0.007, 0.012)
  const damperRod = new T.CylinderGeometry(0.0065, 0.0065, 0.125, 10)
  damperRod.rotateZ(Math.PI / 2)
  // Angel-Eye LED Projector DRL Ring matching exact HeadGlass radius (0.026m) + Projector Optic Shroud
  const drlRing = new T.TorusGeometry(0.025, 0.0032, 8, 22)
  const projBezel = new T.TorusGeometry(0.029, 0.0055, 8, 22)
  // Front carbon aero splitter winglet & rear deck ducktail winglet
  const frontSplitter = new T.BoxGeometry(0.24, 0.011, 0.088)
  const ducktail = new T.BoxGeometry(0.19, 0.014, 0.072)
  // Stem triple-clamp collar + micro smoked fluid reservoir + curved flush OLED bezel hood + billet heel guards
  const stemClamp = new T.CylinderGeometry(0.044, 0.044, 0.024, 14)
  const reservoirCup = new T.CylinderGeometry(0.0082, 0.0076, 0.013, 10)
  const dashHood = new T.TorusGeometry(0.030, 0.0042, 8, 18, Math.PI * 1.05)
  const heelGuard = new T.BoxGeometry(0.010, 0.044, 0.145)
  const brakeHose = new T.CylinderGeometry(0.0042, 0.0042, 0.155, 8)
  // True 3D Volumetric Projector Headlight Beams (Soft feathered haze cone + subtle xenon core)
  const headBeamGeo = new T.CylinderGeometry(0.044, 0.88, 5.2, 20, 1, true)
  headBeamGeo.rotateX(-Math.PI / 2)
  headBeamGeo.translate(0, 0, -2.6)
  const coreBeamGeo = new T.CylinderGeometry(0.028, 0.38, 3.6, 16, 1, true)
  coreBeamGeo.rotateX(-Math.PI / 2)
  coreBeamGeo.translate(0, 0, -1.8)
  // Side CNC cooling fin strake
  const coolingFin = new T.BoxGeometry(0.008, 0.0045, 0.30)
  scooterGeo = {
    wheelArc,
    neonStrip,
    brakeDisc,
    hubNut,
    hubBolt,
    caliper,
    forkTube,
    forkPiston,
    coilRing,
    reservoir,
    leverGuard,
    brakeLever,
    damperRod,
    drlRing,
    projBezel,
    frontSplitter,
    ducktail,
    stemClamp,
    reservoirCup,
    dashHood,
    heelGuard,
    brakeHose,
    headBeamGeo,
    coreBeamGeo,
    coolingFin,
  }
  return scooterGeo
}

function buildScooterBody(sprung, unsprung, color, template, root) {
  const g = getScooterGeometries()
  const pbr = getPbrMaps()
  // AAA Layered PBR Materials: automotive metallic flake clearcoat paint, 2x2 woven carbon, CNC billet alloy & anodized titanium!
  const paintMat = new T.MeshPhysicalMaterial({
    color,
    roughness: 0.19,
    metalness: 0.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    ior: 1.54,
    iridescence: 0.16,
    iridescenceIOR: 1.42,
    normalMap: pbr.flakeNormal,
    normalScale: new T.Vector2(0.14, 0.14),
    envMapIntensity: 1.72,
  })
  const carbonMat = new T.MeshPhysicalMaterial({
    color: 0xffffff,
    map: pbr.carbonMap,
    normalMap: pbr.carbonNormal,
    normalScale: new T.Vector2(0.68, 0.68),
    roughnessMap: pbr.carbonRough,
    roughness: 0.44,
    metalness: 0.36,
    clearcoat: 0.68,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.45,
  })
  const alloyMat = new T.MeshPhysicalMaterial({
    color: 0xd0dae6,
    roughness: 0.18,
    metalness: 0.94,
    normalMap: pbr.alloyNormal,
    normalScale: new T.Vector2(0.32, 0.32),
    clearcoat: 0.42,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.85,
  })
  const goldAnodizedMat = new T.MeshPhysicalMaterial({
    color: 0xe8b22e,
    roughness: 0.20,
    metalness: 0.92,
    clearcoat: 0.65,
    clearcoatRoughness: 0.12,
    normalMap: pbr.alloyNormal,
    normalScale: new T.Vector2(0.24, 0.24),
    envMapIntensity: 1.9,
  })
  const redCaliperMat = new T.MeshPhysicalMaterial({
    color: 0xd41c24,
    roughness: 0.22,
    metalness: 0.68,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.65,
  })
  const brakeDiscMat = new T.MeshPhysicalMaterial({
    color: 0xd4dce6,
    map: pbr.rotorMap,
    normalMap: pbr.rotorNormal,
    normalScale: new T.Vector2(0.55, 0.55),
    roughness: 0.24,
    metalness: 0.90,
    emissive: 0xff3b08,
    emissiveIntensity: 0,
    envMapIntensity: 1.7,
  })
  const rubberMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: pbr.tireMap,
    normalMap: pbr.tireNormal,
    normalScale: new T.Vector2(1.15, 1.15),
    roughnessMap: pbr.tireRough,
    roughness: 0.90,
    metalness: 0.05,
    envMapIntensity: 0.65,
  })
  const accentMat = new T.MeshPhysicalMaterial({
    color: 0xf4f6fa,
    roughness: 0.22,
    metalness: 0.16,
    normalMap: pbr.gripNormal,
    normalScale: new T.Vector2(0.28, 0.28),
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  })
  const screenMat = std(0x0c1424, {
    roughness: 0.12,
    metalness: 0.24,
    emissive: 0x0e344c,
    emissiveIntensity: 0.52,
  })
  const headGlassMat = std(0xd8e6ff, {
    roughness: 0.08,
    metalness: 0.22,
    normalMap: pbr.lensNormal,
    normalScale: new T.Vector2(0.45, 0.45),
    emissive: 0xdceeff,
    emissiveIntensity: 0.08,
  })
  const tailLensMat = std(0x520006, {
    roughness: 0.12,
    metalness: 0.18,
    normalMap: pbr.lensNormal,
    normalScale: new T.Vector2(0.48, 0.48),
    emissive: 0xdc0814,
    emissiveIntensity: 0.45,
  })
  const drlMat = basic(new T.Color(0.85, 1.15, 1.45))

  // High-Resolution 512x512 MotoGP OLED Digital Telemetry Cockpit Cluster mapped onto right-bar `SpeedoDial`
  const speedoCanvas = document.createElement('canvas')
  speedoCanvas.width = 512
  speedoCanvas.height = 512
  const speedoCtx = speedoCanvas.getContext('2d')
  const speedoTex = new T.CanvasTexture(speedoCanvas)
  speedoTex.colorSpace = T.SRGBColorSpace
  speedoTex.anisotropy = 4
  speedoTex.flipY = false
  const speedoMat = new T.MeshBasicMaterial({ map: speedoTex, toneMapped: false })
  let lastSpeedoKey = ''
  const drawSpeedo = (kmh, nosActive, accent) => {
    const k = `${kmh}|${nosActive ? accent : ''}`
    if (k === lastSpeedoKey) return
    lastSpeedoKey = k
    const c = speedoCtx
    c.clearRect(0, 0, 512, 512)
    const gBg = c.createRadialGradient(256, 232, 34, 256, 256, 256)
    gBg.addColorStop(0, '#132033')
    gBg.addColorStop(0.75, '#09101a')
    gBg.addColorStop(1, '#04060b')
    c.fillStyle = gBg
    c.beginPath()
    c.arc(256, 256, 252, 0, Math.PI * 2)
    c.fill()
    // Carbon bezel trim ring
    c.strokeStyle = '#2d394c'
    c.lineWidth = 8
    c.beginPath()
    c.arc(256, 256, 240, 0, Math.PI * 2)
    c.stroke()
    // Segmented MotoGP RPM / Power telemetry arc (32 ticks)
    const pct = clamp(kmh / 155, 0, 1)
    const totalSegs = 32
    for (let i = 0; i < totalSegs; i++) {
      const f = i / (totalSegs - 1)
      const a0 = Math.PI * (0.76 + f * 1.48)
      const lit = f <= pct && kmh > 0
      c.strokeStyle = lit ? (nosActive ? accent : f > 0.72 ? '#835FE8' : '#37BD6B') : '#1c2838'
      c.lineWidth = i % 4 === 0 ? 28 : 18
      c.beginPath()
      c.arc(256, 256, 206, a0, a0 + 0.032)
      c.stroke()
    }
    // Top mode badge (RACE / NOS BOOST)
    c.fillStyle = nosActive ? accent : '#37BD6B'
    c.font = 'italic 900 34px Barlow, Arial, sans-serif'
    c.textAlign = 'center'
    c.fillText(nosActive ? '⚡ NOS BOOST' : 'RACE PRO', 256, 134)
    // Digital Speed readout
    c.fillStyle = '#FEFFFF'
    c.font = 'italic 900 162px Barlow, Arial, sans-serif'
    c.textBaseline = 'middle'
    c.fillText(String(kmh), 256, 258)
    c.fillStyle = nosActive ? accent : '#89f0b3'
    c.font = '800 36px Barlow, Arial, sans-serif'
    c.fillText('KM/H', 256, 366)
    // Bottom battery / torque telemetry bar
    c.fillStyle = '#182433'
    c.fillRect(156, 408, 200, 16)
    c.fillStyle = nosActive ? accent : '#37BD6B'
    c.fillRect(156, 408, 200 * clamp(0.28 + pct * 0.72, 0, 1), 16)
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

  const steerZ = -0.485
  const steerSprung = new T.Group()
  steerSprung.position.set(0, 0, steerZ)
  sprung.add(steerSprung)
  const steerUnsprung = new T.Group()
  steerUnsprung.position.set(0, 0, steerZ)
  unsprung.add(steerUnsprung)

  // Sprung chassis & steering cockpit (explicitly zero GLB node translations since parent groups carry the pivots!)
  const chassisObj = clonePart('ChassisSprung')
  chassisObj.position.set(0, 0, 0)
  sprung.add(chassisObj)

  // AAA Chassis Details: CNC billet cooling fin strakes + billet heel guards + rear carbon ducktail wing
  for (const s of [-1, 1]) {
    for (let fi = 0; fi < 3; fi++) {
      const fin = mesh(sprung, g.coolingFin, alloyMat, s * 0.144, 0.158 + fi * 0.014, 0.02)
      fin.castShadow = false
    }
    const hg = mesh(sprung, g.heelGuard, alloyMat, s * 0.148, 0.228, 0.16)
    hg.rotation.z = s * 0.12
  }
  const tailWing = mesh(sprung, g.ducktail, carbonMat, 0, 0.376, 0.432)
  tailWing.rotation.x = 0.24

  const steerSprungObj = clonePart('SteerSprung')
  steerSprungObj.position.set(0, 0, 0)
  steerSprung.add(steerSprungObj)

  // AAA Cockpit & Headtube Details aligned to exact SteerSprung CAD bounds
  mesh(steerSprung, g.projBezel, carbonMat, 0, 0.402, -0.119)
  const drl = mesh(steerSprung, g.drlRing, drlMat, 0, 0.402, -0.122)
  drl.renderOrder = 2
  // Carbon front aero splitter winglet & billet triple-clamp rings
  const splitter = mesh(steerSprung, g.frontSplitter, carbonMat, 0, 0.278, -0.106)
  splitter.rotation.x = 0.14
  mesh(steerSprung, g.stemClamp, alloyMat, 0, 0.505, -0.005)
  mesh(steerSprung, g.stemClamp, goldAnodizedMat, 0, 1.186, 0.046)
  // Curved carbon top eyebrow bezel wrapping cleanly around the OLED SpeedoDial telemetry cluster
  const hood = mesh(steerSprung, g.dashHood, carbonMat, 0.128, 1.272, 0.098)
  hood.rotation.set(0.32, 0, -0.04)
  // CNC anodized steering damper cylinder seated cleanly across the handlebar riser clamp
  mesh(steerSprung, g.damperRod, goldAnodizedMat, 0, 1.212, 0.088)
  mesh(steerSprung, g.hubNut, redCaliperMat, 0, 1.212, 0.088)
  for (const s of [-1, 1]) {
    // Anodized hydraulic brake levers seated directly ahead of the rubber grips
    const lever = mesh(steerSprung, g.brakeLever, redCaliperMat, s * 0.215, 1.228, 0.062)
    lever.rotation.y = -s * 0.18
    // Compact dark carbon/gold micro hydraulic brake master reservoir perched tight by the lever clamp
    mesh(steerSprung, g.reservoirCup, carbonMat, s * 0.172, 1.244, 0.072)
    // Carbon-fiber MotoGP racing brake-lever guards curving cleanly from the outer bar ends
    const guard = mesh(steerSprung, g.leverGuard, carbonMat, s * 0.296, 1.228, 0.082)
    guard.rotation.set(Math.PI * 0.5, 0, s > 0 ? -0.35 : Math.PI + 0.35)
    // Gold anodized bar-end counterweights flush on grip caps
    mesh(steerSprung, g.hubNut, goldAnodizedMat, s * 0.314, 1.228, 0.102)
  }

  const frontZ = -0.635
  const rearZ = 0.650

  // Unsprung front suspension swingarm + Twin Gold USD Hydraulic Damper Cartridges + Red 4-Piston Hydraulic Brake Caliper!
  const frontSwing = new T.Group()
  frontSwing.position.set(0, 0.166, frontZ - steerZ)
  steerUnsprung.add(frontSwing)
  const frontSwingObj = clonePart('FrontSwingarm')
  frontSwingObj.position.set(0, -0.166, -frontZ + steerZ)
  frontSwing.add(frontSwingObj)
  for (const s of [-1, 1]) {
    const tube = mesh(frontSwing, g.forkTube, goldAnodizedMat, s * 0.088, 0.072, 0.078)
    tube.rotation.x = 0.56
    const pist = mesh(frontSwing, g.forkPiston, alloyMat, s * 0.088, 0.022, 0.036)
    pist.rotation.x = 0.56
  }
  const fHose = mesh(frontSwing, g.brakeHose, alloyMat, 0.084, 0.082, 0.044)
  fHose.rotation.x = 0.52
  const fCal = mesh(frontSwing, g.caliper, redCaliperMat, 0.070, 0.048, 0.056)
  fCal.rotation.x = 0.62

  // Unsprung rear swingarm + Red 4-Piston Rear Hydraulic Brake Caliper + Braided Brake Hose!
  const rearSwing = new T.Group()
  rearSwing.position.set(0, 0.166, rearZ)
  unsprung.add(rearSwing)
  const rearSwingObj = clonePart('RearSwingarm')
  rearSwingObj.position.set(0, -0.166, 0)
  rearSwing.add(rearSwingObj)
  const rHose = mesh(rearSwing, g.brakeHose, alloyMat, 0.084, 0.076, -0.038)
  rHose.rotation.x = -0.58
  const rCal = mesh(rearSwing, g.caliper, redCaliperMat, 0.070, 0.058, -0.054)
  rCal.rotation.x = -0.62

  // Separated rear monoshock coilover + Gold Helical Coil Springs + Piggyback Nitrogen Reservoir Canister!
  const rearShock = new T.Group()
  rearShock.position.set(0, 0.342, 0.372)
  sprung.add(rearShock)
  const rearShockObj = clonePart('RearShock')
  rearShockObj.position.set(0, 0, 0)
  rearShock.add(rearShockObj)
  for (let c = 0; c < 5; c++) {
    const ring = mesh(rearShock, g.coilRing, goldAnodizedMat, 0, -0.030 - c * 0.020, 0.004)
    ring.rotation.z = 0.12
  }
  const res = mesh(rearShock, g.reservoir, goldAnodizedMat, -0.044, -0.046, 0.026)
  res.rotation.x = 0.18

  // Spinning wheels + Cross-Drilled Steel Brake Rotors + Flush Outer CNC Axle Caps & 5 Titanium Hub Bolts!
  const strip = basic(new T.Color(color).multiplyScalar(1.15))
  const makeWheel = (name) => {
    const w = clonePart(name)
    w.name = name
    w.position.set(0, 0.166, name === 'FrontWheel' ? frontZ - steerZ : rearZ)
    // Spinning cross-drilled stainless steel brake disc rotor on right side (x=+0.068)
    mesh(w, g.brakeDisc, brakeDiscMat, 0.068, 0, 0)
    for (const s of [-1, 1]) {
      const arc = new T.Mesh(g.wheelArc, strip)
      arc.position.x = s * 0.052
      w.add(arc)
      // Outer CNC gold axle slider locknuts flush outside 0.123m hub boss + inner titanium hub flange bolts
      mesh(w, g.hubNut, goldAnodizedMat, s * 0.125, 0, 0)
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2
        mesh(w, g.hubBolt, alloyMat, s * 0.064, Math.cos(a) * 0.034, Math.sin(a) * 0.034)
      }
    }
    if (name === 'FrontWheel') steerUnsprung.add(w)
    else unsprung.add(w)
    return w
  }
  const wheels = ['FrontWheel', 'RearWheel'].map(makeWheel)

  // Left & right under-deck neon strips
  const neon = new Batch()
  for (const s of [-1, 1]) {
    neon.add(g.neonStrip, white, V(s * 0.136, 0.184, 0.095))
    neon.add(g.neonStrip, white, V(s * 0.106, 0.146, 0.065))
  }
  neon.build(sprung, strip, false, false)

  // Soft under-scooter glow pool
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
  lamp.position.set(0, 0.354, 0.452)
  lamp.scale.set(0.36, 0.18, 1)
  sprung.add(lamp)

  const light = new T.Sprite(
    new T.SpriteMaterial({ map: soft, depthWrite: false, blending: T.AdditiveBlending }),
  )
  light.position.set(0, 0.14, 0.08)
  light.scale.set(0.92, 0.42, 1)
  sprung.add(light)

  const head = new T.Group()
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: soft,
      color: 0xe6f0ff,
      opacity: 0.16,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  halo.position.set(0, 0.402, -0.614 - steerZ)
  halo.scale.set(0.26, 0.19, 1)
  head.add(halo)

  const beamPivot = new T.Group()
  beamPivot.position.set(0, 0.036, steerZ)
  root.add(beamPivot)
  const beam = mesh(
    beamPivot,
    new T.PlaneGeometry(2.9, 6.8),
    basic(0xffffff, {
      map: beamTex,
      transparent: true,
      opacity: 0.16,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    0,
    0,
    -3.9 - steerZ,
  )
  beam.rotation.x = -Math.PI / 2

  // True 3D Volumetric Projector Headlight Beam Cones attached directly to HeadGlass on steerSprung!
  const volBeamRig = new T.Group()
  volBeamRig.position.set(0, 0.402, -0.124)
  volBeamRig.rotation.x = -0.095
  const volBeamMat = createVolumetricBeamMaterial({ color: 0xd8ebff, intensity: 0.10, softness: 2.05, vertexColors: false })
  const coreBeamMat = createVolumetricBeamMaterial({ color: 0xf4f8ff, intensity: 0.13, softness: 2.35, vertexColors: false })
  const outerCone = mesh(volBeamRig, g.headBeamGeo, volBeamMat)
  const coreCone = mesh(volBeamRig, g.coreBeamGeo, coreBeamMat)
  outerCone.renderOrder = coreCone.renderOrder = 2
  steerSprung.add(volBeamRig)

  head.visible = beam.visible = false
  volBeamRig.visible = false
  steerSprung.add(head)

  const dispose = () => {
    speedoTex.dispose()
    for (const m of [
      paintMat,
      carbonMat,
      alloyMat,
      goldAnodizedMat,
      redCaliperMat,
      brakeDiscMat,
      rubberMat,
      accentMat,
      screenMat,
      speedoMat,
      headGlassMat,
      tailLensMat,
      drlMat,
      strip,
      glow,
      lamp.material,
      light.material,
      halo.material,
      beam.material,
      volBeamMat,
      coreBeamMat,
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
    drlMat,
    brakeDiscMat,
    paintMat,
    carbonMat,
    rubberMat,
    drawSpeedo,
    strip,
    light,
    pool,
    head,
    beam,
    volBeamRig,
    volBeamMat,
    coreBeamMat,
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
  const racer = createRacer(template, user.color, user.number)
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
    drlMat,
    brakeDiscMat,
    paintMat,
    carbonMat,
    rubberMat,
    drawSpeedo,
    strip,
    light,
    pool,
    head,
    beam,
    volBeamRig,
    volBeamMat,
    coreBeamMat,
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
    lastWet = -1,
    rotorHeat = 0,
    suspY = 0,
    suspVel = 0,
    suspPitch = 0,
    suspPitchVel = 0,
    smoothWheelie = 0,
    poseInit = false,
    smoothYaw = 0,
    smoothRoll = 0,
    smoothSteer = 0

  function update(p, now, night = false, frameDt = null, povHide = false, wetness = 0, beamScale = null) {
    const dt = frameDt && frameDt > 0 ? clamp(frameDt, 0.001, 0.06) : (lastNow ? clamp(now - lastNow, 0.001, 0.06) : 1 / 60)
    lastNow = now
    if (racer.model.parent !== sprung) sprung.add(racer.model)
    sprung.visible = unsprung.visible = pool.visible = shadow.visible = true
    racer.model.visible = !povHide
    const volAmt = beamScale ?? (night ? 1 : 0.22)
    head.visible = beam.visible = night
    beam.material.opacity = night ? 0.16 + wetness * 0.09 : 0.04
    volBeamRig.visible = !povHide && (night || wetness > 0.35) && volAmt > 0.02
    if (volBeamRig.visible) {
      volBeamMat.uniforms.uTime.value = now
      coreBeamMat.uniforms.uTime.value = now
      const hiFactor = night ? 1.0 : 0.28 + wetness * 0.32
      volBeamMat.uniforms.uIntensity.value = 0.10 * hiFactor * volAmt
      coreBeamMat.uniforms.uIntensity.value = 0.13 * hiFactor * volAmt
    }
    headGlassMat.emissiveIntensity = night ? 1.05 : 0.28
    drlMat.color.setRGB(night ? 1.05 : 0.65, night ? 1.38 : 0.85, night ? 1.75 : 1.12)
    if (Math.abs(wetness - lastWet) > 0.02) {
      lastWet = wetness
      paintMat.roughness = 0.19 - wetness * 0.11
      paintMat.clearcoatRoughness = 0.055 - wetness * 0.035
      carbonMat.roughness = 0.44 - wetness * 0.24
      rubberMat.roughness = 0.90 - wetness * 0.42
    }
    const t = track(p.d - 0.763, p.side),
      turn = p.lean,
      steerTarget = clamp(p.steer ?? (-Math.atan2(p.drift || 0, Math.max(7, p.speed)) * 1.4), -0.36, 0.36),
      rub = p.rub || 0,
      rubShake = rub > 0.05 ? Math.sin(now * 14) * rub * 0.011 : 0,
      fall = p.fall || 0,
      fallDir = p.fallDir || 1,
      activeNos = Boolean(p.nos && gifts[p.nos]),
      cornerNos = Boolean(activeNos && p.nosCorner),
      wheelieRaw = p.wheelie || 0
    const rawYaw = t.yaw - Math.atan2(p.drift, Math.max(6, p.speed))
    const rawRoll = -turn * 0.78 + rubShake + (fall ? Math.sin(fall * 14) * fall * 0.28 * fallDir : 0)
    if (!poseInit || p.speed < 0.2) {
      smoothYaw = rawYaw
      smoothRoll = rawRoll
      smoothSteer = steerTarget
      poseInit = true
    } else {
      const yawDiff = Math.atan2(Math.sin(rawYaw - smoothYaw), Math.cos(rawYaw - smoothYaw))
      const yawRate = Math.abs(yawDiff) > 0.9 ? 1 : 1 - Math.exp(-20 * dt)
      smoothYaw += yawDiff * yawRate
      const attRate = 1 - Math.exp(-18 * dt)
      smoothRoll += (rawRoll - smoothRoll) * attRate
      smoothSteer += (steerTarget - smoothSteer) * attRate
    }
    const yaw = smoothYaw
    const roll = smoothRoll
    const steerAngle = smoothSteer
    const giftCfg = activeNos ? gifts[p.nos] : null
    const wheelieGain = giftCfg ? clamp(0.16 + (giftCfg.torque - 0.15) * 0.18, 0.16, 0.25) : 0.17
    const wheelieTarget = wheelieRaw > 0
      ? Math.pow(Math.sin(clamp(wheelieRaw, 0, 1) * Math.PI), 0.72) * wheelieGain
      : 0
    smoothWheelie += (wheelieTarget - smoothWheelie) * (1 - Math.exp(-22 * dt))
    const wheelieLift = smoothWheelie
    root.position.set(t.x, 0, t.z)
    root.rotation.y = yaw
    body.rotation.z = roll
    wheeliePivot.rotation.x = wheelieLift
    steerSprung.rotation.y = steerAngle + rubShake * 0.5
    steerUnsprung.rotation.y = steerAngle + rubShake * 0.5
    beamPivot.rotation.y = steerAngle + rubShake * 0.5

    // Critically-stable spring-damper suspension compression + weight-transfer pitch articulating front & rear C-swingarms
    const sDt = Math.min(dt, 0.025)
    const curbWave = Math.abs(p.side) > 4.65 ? Math.sin(p.d * 3.14) * 0.011 : 0
    const ripple = (Math.sin(p.d * 1.45 + now * 2.2) * 0.0032 + curbWave) * clamp(p.speed / 14, 0, 1)
    const staticSquat = -0.011 - clamp(Math.abs(turn) * p.speed * 0.0005, 0, 0.018) - (fall > 0 ? 0.022 * fall : 0) - wheelieLift * 0.09
    const targetY = staticSquat + ripple
    const targetPitch = clamp(p.acc * 0.0085 - wheelieLift * 0.16, -0.056, 0.042)
    suspVel = (suspVel + (targetY - suspY) * 80 * sDt) * Math.exp(-15.5 * sDt)
    suspY = clamp(suspY + suspVel * sDt, -0.052, 0.024)
    suspPitchVel = (suspPitchVel + (targetPitch - suspPitch) * 68 * sDt) * Math.exp(-14.5 * sDt)
    suspPitch = clamp(suspPitch + suspPitchVel * sDt, -0.064, 0.054)

    sprung.position.y = suspY
    sprung.rotation.x = suspPitch
    frontSwing.rotation.x = clamp(Math.atan2(-(suspY + suspPitch * 0.445), 0.190), -0.18, 0.22)
    rearSwing.rotation.x = clamp(Math.atan2(suspY - suspPitch * 0.270, 0.380), -0.18, 0.22)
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
    racer.setSurface?.(wetness, activeNos ? giftCfg.color : null)
    for (const wheel of wheels) wheel.rotation.x = -p.d / 0.166

    const braking = p.acc < -0.55 && p.speed > 0.5
    const hardBrake = p.acc < -1.8 && p.speed > 10 && p.finish == null
    rotorHeat = clamp(rotorHeat + (hardBrake ? dt * 2.2 : -dt * 1.4), 0, 1)
    brakeDiscMat.emissiveIntensity = rotorHeat * 1.15
    const flash = braking ? (p.finish != null ? 0.62 : Math.sin(now * 52) > 0 ? 1 : 0.12) : 0.34
    lamp.material.opacity = flash
    const s = braking && (p.finish != null || flash > 0.5) ? 1.25 : 1
    lamp.scale.set(0.32 * s, 0.19 * s, 1)
    tailLensMat.emissiveIntensity = braking && (p.finish != null || flash > 0.5) ? 0.95 : 0.45

    strip.color.set(color).multiplyScalar(activeNos ? (cornerNos ? 1.45 : 1.9) : 1.15)
    if (povHide) drawSpeedo(Math.round((p?.speed || 0) * 3.6), activeNos, activeNos ? giftCfg.color : color)
    light.material.color.set(activeNos ? giftCfg.color : color)
    light.material.opacity = activeNos ? (cornerNos ? 0.34 : 0.48) : 0.22
    root.updateMatrixWorld(true)
    tag.set(0, 0.135, 0.015).applyMatrix4(racer.head.matrixWorld)
    tag.y += 0.22
  }

  function celebrate(rank, now, position, yaw) {
    smoothWheelie = 0
    poseInit = false
    root.visible = true
    unsprung.visible = pool.visible = shadow.visible = head.visible = beam.visible = volBeamRig.visible = false
    sprung.visible = false
    racer.model.visible = true
    sprung.position.set(0, 0, -0.650)
    sprung.rotation.set(0, 0, 0)
    wheeliePivot.rotation.set(0, 0, 0)
    if (racer.model.parent !== body) body.add(racer.model)
    root.position.copy(position)
    root.rotation.y = yaw + Math.PI
    body.rotation.z = 0
    racer.setSurface?.(0, null)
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
    setPovHide(v) {
      racer.model.visible = !v
    },
    celebrate,
    dispose() {
      root.removeFromParent()
      racer.dispose()
      disposeBody()
      shadow.material.dispose()
    },
  }
}
