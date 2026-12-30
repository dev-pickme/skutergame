import * as T from 'three'
import { V, Batch, mesh, paint, std, basic, facadeMaps, getEnvironmentNormals, createVolumetricBeamMaterial } from './geometry.js'
import { road, signage, addPitComplex, addRaceControlTower, addGrandstand } from './harbor.js'
import { buildNewYorkLayout } from './newyorkLayout.js'
import { clamp } from './track.js'

const galvanized = 0x8e98a6

function makeBillboardTex(variant) {
  return paint(1024, 512, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, w, h)
    if (variant === 'IKLAN DISINI MURAH') {
      grad.addColorStop(0, '#140b24')
      grad.addColorStop(0.5, '#2b103f')
      grad.addColorStop(1, '#0d1830')
    } else if (variant === 'SPACE AVAILABLE') {
      grad.addColorStop(0, '#071b1e')
      grad.addColorStop(0.5, '#0b2d2b')
      grad.addColorStop(1, '#0a1628')
    } else if (variant === 'NYC NIGHT') {
      grad.addColorStop(0, '#081226')
      grad.addColorStop(0.5, '#191438')
      grad.addColorStop(1, '#261428')
    } else {
      grad.addColorStop(0, '#1c1208')
      grad.addColorStop(0.5, '#2a1610')
      grad.addColorStop(1, '#0e1628')
    }
    c.fillStyle = grad
    c.fillRect(0, 0, w, h)

    // Subtle LED pixel matrix scanlines
    c.fillStyle = 'rgba(0,0,0,0.18)'
    for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 2)

    const borderCol =
      variant === 'IKLAN DISINI MURAH'
        ? '#F5B427'
        : variant === 'SPACE AVAILABLE'
          ? '#37BD6B'
          : variant === 'NYC NIGHT'
            ? '#00E5FF'
            : '#FF3E8A'
    c.strokeStyle = borderCol
    c.lineWidth = 18
    c.strokeRect(18, 18, w - 36, h - 36)

    // Decorative Times Square light burst stripes
    c.fillStyle = borderCol
    c.fillRect(42, 46, w - 84, 10)
    c.fillRect(42, h - 56, w - 84, 10)

    c.textAlign = 'center'
    if (variant === 'IKLAN DISINI MURAH') {
      c.font = 'italic 900 108px Barlow'
      c.fillStyle = '#FFFFFF'
      c.fillText('IKLAN DISINI', w / 2, 220, w - 110)
      c.fillStyle = '#FFD21F'
      c.font = 'italic 900 132px Barlow'
      c.fillText('MURAH!', w / 2, 355, w - 110)
      c.font = '800 34px Barlow'
      c.fillStyle = '#B8E0FF'
      c.fillText('PROMO BILLBOARD · TIMES SQUARE ARENA', w / 2, 428, w - 120)
    } else if (variant === 'SPACE AVAILABLE') {
      c.font = 'italic 900 124px Barlow'
      c.fillStyle = '#FFFFFF'
      c.fillText('SPACE', w / 2, 224, w - 110)
      c.fillStyle = '#37BD6B'
      c.font = 'italic 900 124px Barlow'
      c.fillText('AVAILABLE', w / 2, 356, w - 110)
      c.font = '800 34px Barlow'
      c.fillStyle = '#9BF5BD'
      c.fillText('MIDTOWN LED SCREEN · BOOK NOW', w / 2, 428, w - 120)
    } else if (variant === 'NYC NIGHT') {
      c.font = 'italic 900 138px Barlow'
      c.fillStyle = '#00E5FF'
      c.fillText('NYC NIGHT', w / 2, 240, w - 110)
      c.font = 'italic 800 68px Barlow'
      c.fillStyle = '#FFFFFF'
      c.fillText('MIDTOWN GRAND PRIX', w / 2, 342, w - 110)
      c.font = '800 34px Barlow'
      c.fillStyle = '#FFD21F'
      c.fillText('BROADWAY · 7TH AVE · 820M CIRCUIT', w / 2, 424, w - 120)
    } else {
      c.font = 'italic 900 112px Barlow'
      c.fillStyle = '#FF4D94'
      c.fillText('TIMES SQUARE', w / 2, 228, w - 110)
      c.font = 'italic 900 96px Barlow'
      c.fillStyle = '#FFD21F'
      c.fillText('LIVE RACING', w / 2, 346, w - 110)
      c.font = '800 34px Barlow'
      c.fillStyle = '#E6ECF5'
      c.fillText('NEW YORK CITY · MIDNIGHT EDITION', w / 2, 424, w - 120)
    }
  })
}

function cityGroundTex() {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = '#1d222c'
    c.fillRect(0, 0, w, h)
    // Urban concrete sidewalk grid + Manhattan avenue block joints + damp night aggregate
    for (let i = 0; i < 4800; i++) {
      const x = (i * 193) % w,
        y = (i * 359) % h
      const v = 24 + ((i * 23) % 18)
      c.fillStyle = `rgb(${v},${v + 4},${v + 10})`
      c.fillRect(x, y, 2, 2)
    }
    c.strokeStyle = 'rgba(10,13,18,0.58)'
    c.lineWidth = 3
    for (let k = 0; k < 4; k++) {
      const p = (k * w) / 4
      c.beginPath()
      c.moveTo(p, 0)
      c.lineTo(p, h)
      c.moveTo(0, p)
      c.lineTo(w, p)
      c.stroke()
    }
  })
}

function localPt(cx, cz, rot, u, y, v) {
  const cs = Math.cos(rot),
    sn = Math.sin(rot)
  return V(cx + u * cs + v * sn, y, cz + v * cs - u * sn)
}

function addEmpireSpire(lm, skyline, buildings, far, farMetal, lights) {
  const { x, z, h } = lm
  // Grand Art Deco limestone/steel podium + stepped setback shaft + glowing crown + needle spire!
  buildings.box(0x3a404c, x, 5, z, 31, 10, 31)
  skyline.shapedTower('chamfer', 0x8d97a6, x, 10 + h * 0.25, z, 25, h * 0.5, 25, 0)
  skyline.shapedTower('chamfer', 0x9aa4b4, x, 10 + h * 0.5 + h * 0.17, z, 18.5, h * 0.34, 18.5, 0)
  skyline.shapedTower('chamfer', 0xa8b2c2, x, 10 + h * 0.84 + 12, z, 12.2, 24, 12.2, 0)
  const crownBase = 10 + h * 0.84 + 24
  // Illuminated iconic Art Deco stepped crown light bands (emerald + warm gold glow!)
  far.unit('oct', 0x566070, x, crownBase + 4.5, z, 9.2, 9.0, 9.2)
  lights.unit('oct', new T.Color(0.6, 3.8, 1.9), x, crownBase + 2.2, z, 9.5, 1.2, 9.5)
  lights.unit('oct', new T.Color(4.0, 3.1, 0.8), x, crownBase + 7.2, z, 7.6, 1.2, 7.6)
  far.unit('round', 0xc2cad6, x, crownBase + 12.5, z, 5.2, 7.5, 5.2)
  lights.unit('round', new T.Color(0.8, 4.2, 2.2), x, crownBase + 15.8, z, 5.4, 0.9, 5.4)
  // Tall gleaming antenna spire + aircraft red beacon
  farMetal.bar(0xd8e0eb, V(x, crownBase + 16, z), V(x, crownBase + 44, z), 0.32)
  farMetal.bar(0xd8e0eb, V(x, crownBase + 44, z), V(x, crownBase + 62, z), 0.14)
  lights.box(new T.Color(5.5, 0.14, 0.1), x, crownBase + 62.5, z, 0.9, 0.9, 0.9)
}

function addChryslerTower(lm, skyline, buildings, far, farMetal, lights) {
  const { x, z, h, rot } = lm
  buildings.box(0x363c48, x, 4.5, z, 26, 9, 26, rot)
  skyline.shapedTower('chamfer', 0x8792a4, x, 9 + h * 0.36, z, 21, h * 0.72, 21, rot)
  skyline.shapedTower('chamfer', 0x9ca7b8, x, 9 + h * 0.72 + 12, z, 15.5, 24, 15.5, rot)
  // Terraced silver Art Deco sunburst crown tiers + glowing warm gold triangular light arcs!
  let y = 9 + h * 0.72 + 24
  for (let t = 0; t < 5; t++) {
    const w = 13.5 - t * 2.2
    const th = 5.0 - t * 0.45
    farMetal.unit('oct', 0xcad3df, x, y + th * 0.5, z, w, th, w, rot)
    lights.unit('oct', new T.Color(4.5, 3.6, 1.5), x, y + th * 0.62, z, w + 0.18, 0.55, w + 0.18, rot)
    y += th
  }
  farMetal.bar(0xe2e8f0, V(x, y, z), V(x, y + 32, z), 0.24)
  lights.box(new T.Color(5.2, 0.15, 0.1), x, y + 32.5, z, 0.8, 0.8, 0.8)
}

function addYellowCab(t, far, farMetal, glass, lights) {
  const { x, z, rot } = t
  const boxL = (batch, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.box(col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  // Classic NYC Yellow Checker Cab body + dark cabin glass + illuminated TAXI roof sign + headlights/taillights
  boxL(far, 0, 0.56, 0, 1.82, 0.62, 4.35, 0xf2b718)
  boxL(far, 0, 1.12, -0.15, 1.58, 0.56, 2.25, 0xf5be24)
  boxL(glass, 0, 1.14, -0.15, 1.62, 0.42, 2.02, 0x101c2a)
  // Checkered trim strip along cab doors
  boxL(farMetal, 0, 0.58, 0, 1.86, 0.12, 2.9, 0x1a1e26)
  // Glowing rooftop TAXI medallion light box
  boxL(lights, 0, 1.49, -0.15, 0.54, 0.18, 0.24, new T.Color(4.5, 3.8, 1.3))
  // Wheels
  for (const wx of [-0.88, 0.88])
    for (const wz of [-1.32, 1.32]) boxL(farMetal, wx, 0.32, wz, 0.26, 0.62, 0.62, 0x151820)
  // Warm headlights (+Z front) & red taillights (-Z rear)
  for (const hx of [-0.62, 0.62]) {
    boxL(lights, hx, 0.58, 2.19, 0.34, 0.18, 0.06, new T.Color(4.8, 4.4, 3.2))
    boxL(lights, hx, 0.58, -2.19, 0.36, 0.18, 0.06, new T.Color(4.8, 0.22, 0.15))
  }
}

function addSubwayKiosk(sub, buildings, far, farMetal, lights) {
  const { x, z, rot } = sub
  const boxL = (batch, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.box(col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  // Classic Manhattan wrought-iron dark green subway stair enclosure + glowing green entrance globes!
  boxL(buildings, 0, 0.08, 0, 2.35, 0.16, 4.8, 0x3b424e)
  boxL(far, 0, 0.62, -2.2, 2.25, 1.05, 0.14, 0x184c32)
  for (const sx of [-1.08, 1.08]) boxL(far, sx, 0.62, 0, 0.14, 1.05, 4.5, 0x184c32)
  // Overhead green subway sign arch & twin iconic glowing green/white subway globe lamps
  for (const sx of [-1.08, 1.08]) {
    const pA = localPt(x, z, rot, sx, 0.1, 2.2)
    const pB = localPt(x, z, rot, sx, 3.1, 2.2)
    farMetal.bar(0x1b5236, pA, pB, 0.07)
    lights.unit('round', new T.Color(0.6, 4.2, 1.6), pB.x, pB.y + 0.22, pB.z, 0.44, 0.44, 0.44)
  }
  boxL(far, 0, 2.85, 2.2, 2.35, 0.42, 0.16, 0x123d28)
  boxL(lights, 0, 2.85, 2.29, 1.95, 0.14, 0.04, new T.Color(3.6, 3.8, 3.6))
}

function addNycEnvironment(scene, concrete, metal, layout, boardMats) {
  const envNorm = getEnvironmentNormals()
  const far = new Batch(),
    farMetal = new Batch(),
    lights = new Batch(),
    beams = new Batch(),
    cargo = new Batch(),
    buildings = new Batch(),
    glass = new Batch(),
    skyline = new Batch(),
    trunks = new Batch(),
    foliage = new Batch()

  // True Night Manhattan illuminated curtain-wall facade (warm golden + cool cyan glowing office windows!)
  const nightFacade = facadeMaps(8842, true)
  const groundTex = cityGroundTex()
  groundTex.anisotropy = 8
  groundTex.repeat.set(95, 95)

  // 1. Manhattan Midnight City Grid Ground Plane (y = -0.02, zero z-fight with y = 0 track!)
  const ground = mesh(
    scene,
    new T.PlaneGeometry(1600, 1600),
    std(0x5a6372, {
      map: groundTex,
      normalMap: envNorm.quayNormal,
      normalScale: new T.Vector2(0.86, 0.86),
      roughness: 0.68,
      metalness: 0.14,
      envMapIntensity: 1.05,
    }),
    70,
    -0.02,
    0,
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true

  // Paved Pit Lane Apron alongside Broadway straight (x in [7.2..16.2], y = -0.008)
  const apronMat = std(0x252a34, {
    roughness: 0.72,
    metalness: 0.10,
    normalMap: envNorm.concreteNormal,
    normalScale: new T.Vector2(0.65, 0.65),
  })
  const pitApron = mesh(scene, new T.PlaneGeometry(9.4, 86), apronMat, 11.4, -0.008, 44)
  pitApron.rotation.x = -Math.PI / 2
  pitApron.receiveShadow = true
  far.box(0xf5b427, 9.2, -0.002, 44, 0.16, 0.01, 82)

  // 2. Shared Times Square Glowing Neon Billboard Materials
  const bbMats = {}
  for (const v of layout.billboardVariants) {
    const tex = makeBillboardTex(v)
    bbMats[v] = std(0xffffff, {
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.12,
    })
  }

  // 3. Pit Complex, Race Control Tower, & 3 Covered Street-Circuit Grandstands
  addPitComplex(layout.pitComplex, buildings, cargo, farMetal, glass, lights, scene, boardMats)
  addRaceControlTower(layout.raceControl, buildings, far, farMetal, glass, lights)
  for (const gs of layout.grandstands) {
    addGrandstand(gs, buildings, far, farMetal, lights, scene, boardMats)
  }

  // 4. Hero NYC Landmarks (Empire State Art Deco Spire + Chrysler Sunburst Crown Tower)
  for (const lm of layout.landmarks) {
    if (lm.kind === 'empire') addEmpireSpire(lm, skyline, buildings, far, farMetal, lights)
    else addChryslerTower(lm, skyline, buildings, far, farMetal, lights)
  }

  // 5. Times Square Neon Media Towers (towering skyscrapers wrapped with huge glowing LED jumbotrons!)
  for (const mt of layout.mediaTowers) {
    const w = mt.hw * 2 - 0.6,
      d = mt.hd * 2 - 0.6,
      h = mt.h
    // Granite sidewalk plinth + architectural Manhattan glass retail podium with mullions & warm interior glow
    buildings.box(0x3a404d, mt.x, 0.07, mt.z, mt.hw * 2 + 0.6, 0.16, mt.hd * 2 + 0.6)
    buildings.box(0x1b212d, mt.x, 2.8, mt.z, w, 5.6, d)
    glass.box(0x283a4d, mt.x, 2.4, mt.z, w + 0.06, 3.1, d + 0.06)
    lights.box(new T.Color(1.35, 1.02, 0.58), mt.x, 3.65, mt.z, w + 0.1, 0.28, d + 0.1)
    for (let k = -2; k <= 2; k++) {
      farMetal.box(0x161b24, mt.x + (k / 2.2) * (w * 0.48), 2.5, mt.z, 0.28, 5.2, d + 0.16)
      farMetal.box(0x161b24, mt.x, 2.5, mt.z + (k / 2.2) * (d * 0.48), w + 0.16, 5.2, 0.28)
    }
    // Illuminated glass curtain-wall skyscraper body + upper setback + glowing neon crown trim
    skyline.shapedTower('chamfer', mt.tint, mt.x, 5.6 + h * 0.5, mt.z, w - 0.4, h, d - 0.4, 0)
    skyline.shapedTower('chamfer', mt.tint, mt.x, 5.6 + h + 9, mt.z, w * 0.66, 18, d * 0.66, 0)
    const neonRgb = new T.Color(mt.neonCol).multiplyScalar(3.4)
    lights.box(neonRgb, mt.x, 5.9, mt.z, w + 0.16, 0.24, d + 0.16)
    lights.box(neonRgb, mt.x, 5.6 + h, mt.z, w * 0.96, 0.32, d * 0.96)

    // Twin Giant Times Square LED Billboards mounted flush on the track-facing facade!
    const face = mt.face
    const bW = face === 'east' || face === 'west' ? d * 0.86 : w * 0.86
    const bH = bW * 0.48
    const rotY =
      face === 'east' ? Math.PI / 2 : face === 'west' ? -Math.PI / 2 : face === 'south' ? 0 : Math.PI
    const offX = face === 'east' ? w * 0.5 + 0.18 : face === 'west' ? -(w * 0.5 + 0.18) : 0
    const offZ = face === 'south' ? d * 0.5 + 0.18 : face === 'north' ? -(d * 0.5 + 0.18) : 0

    for (const [yPos, variant] of [
      [13.5, mt.b1],
      [27.5, mt.b2],
    ]) {
      const mat = bbMats[variant] || bbMats['SPACE AVAILABLE']
      const frameX = mt.x + offX * 0.97,
        frameZ = mt.z + offZ * 0.97
      farMetal.box(
        0x141820,
        frameX,
        yPos,
        frameZ,
        face === 'east' || face === 'west' ? 0.35 : bW + 0.7,
        bH + 0.7,
        face === 'east' || face === 'west' ? bW + 0.7 : 0.35,
      )
      const screen = mesh(scene, new T.PlaneGeometry(bW, bH), mat, mt.x + offX, yPos, mt.z + offZ)
      screen.rotation.y = rotY
    }
  }

  // 6. Manhattan Brick Mid-Rise Brownstones & Lofts (warm ground storefronts, fire escapes & wooden rooftop water towers!)
  for (const mr of layout.midrises) {
    const w = mr.hw * 2 - 0.6,
      d = mr.hd * 2 - 0.6,
      h = mr.h
    buildings.box(0x3a404c, mr.x, 0.07, mr.z, mr.hw * 2 + 0.5, 0.16, mr.hd * 2 + 0.5)
    // Warm recessed Manhattan storefront windows + awning
    buildings.box(0x232934, mr.x, 2.2, mr.z, w, 4.4, d)
    glass.box(0x383226, mr.x, 1.9, mr.z, w + 0.05, 2.2, d + 0.05)
    lights.box(new T.Color(1.25, 0.92, 0.48), mr.x, 2.75, mr.z, w + 0.08, 0.22, d + 0.08)
    far.box(mr.brick ? 0x7c2824 : 0x1e4c36, mr.x, 3.65, mr.z, w + 0.65, 0.38, d + 0.65)
    // Upper illuminated brownstone/brick facade + cornice parapet
    skyline.tower(mr.tint, mr.x, 4.4 + h * 0.5, mr.z, w - 0.2, h, d - 0.2, 0, 14, 24)
    buildings.box(0x2b303a, mr.x, 4.4 + h + 0.45, mr.z, w + 0.4, 0.9, d + 0.4)
    // Iconic NYC Cylindrical Cedar Rooftop Water Tower on steel/wood trestle legs!
    if (mr.hasWaterTower) {
      const wx = mr.x + w * 0.22,
        wz = mr.z - d * 0.22,
        wy = 4.4 + h + 0.9
      for (const sx of [-0.95, 0.95])
        for (const sz of [-0.95, 0.95]) farMetal.bar(0x303642, V(wx + sx, wy, wz + sz), V(wx + sx * 0.8, wy + 2.8, wz + sz * 0.8), 0.1)
      far.unit('round', 0x6e533c, wx, wy + 4.4, wz, 3.1, 3.2, 3.1)
      far.unit('oct', 0x3b3532, wx, wy + 6.5, wz, 3.3, 1.1, 3.3)
    }
  }

  // 7. NYC Yellow Checker Cabs & Glowing Subway Entrance Kiosks
  for (const t of layout.taxis) addYellowCab(t, far, farMetal, glass, lights)
  for (const sub of layout.subways) addSubwayKiosk(sub, buildings, far, farMetal, lights)

  // 8. Central Park Edge & Manhattan Avenue Uplighted Urban Trees
  const windU = { uTime: { value: 0 }, uWind: { value: 1 } }
  for (const [idx, tr] of layout.trees.entries()) {
    const h = tr.height
    buildings.box(0x464d5a, tr.x, 0.18, tr.z, 1.75, 0.36, 1.75)
    lights.box(new T.Color(2.8, 2.2, 1.1), tr.x, 0.38, tr.z, 0.55, 0.08, 0.55) // warm sidewalk uplight!
    trunks.bar(0x4d3f34, V(tr.x, 0.3, tr.z), V(tr.x, h * 0.62, tr.z), 0.18)
    for (let b = 0; b < 4; b++) {
      const a = b * 1.57 + idx * 0.7
      const bx = tr.x + Math.cos(a) * 0.95,
        bz = tr.z + Math.sin(a) * 0.95
      trunks.bar(0x46392e, V(tr.x, h * 0.45, tr.z), V(bx, h * 0.78, bz), 0.09)
      foliage.unit('oct', b % 2 ? 0x1f4928 : 0x2b5d34, bx, h * 0.85, bz, 2.1, 1.85, 2.1, a)
    }
    foliage.unit('oct', 0x275530, tr.x, h + 0.2, tr.z, 2.45, 2.0, 2.45, idx)
  }

  // 9. Illuminated East River / Brooklyn-Style Suspension Bridge on Northern Horizon
  {
    const bz = layout.bridgeZ
    far.box(0x282f3c, 65, 21.0, bz, 640, 2.2, 13.5)
    for (const px of [-95, 65, 225]) {
      buildings.box(0x4b5260, px, 22, bz, 8.2, 44, 15.5)
      buildings.box(0x555d6c, px, 64, bz, 7.4, 42, 14.2)
      buildings.box(0x636c7c, px, 86, bz, 8.4, 3.2, 15.8)
      lights.box(new T.Color(5.0, 0.14, 0.1), px, 88.5, bz, 0.85, 0.85, 0.85)
    }
    // Iconic glowing warm catenary "necklace" suspension cable lights between bridge towers!
    for (const [xA, xB] of [
      [-95, 65],
      [65, 225],
    ]) {
      const segs = 16
      for (let i = 0; i < segs; i++) {
        const f0 = i / segs,
          f1 = (i + 1) / segs
        const y0 = 24 + Math.pow(f0 * 2 - 1, 2) * 58
        const y1 = 24 + Math.pow(f1 * 2 - 1, 2) * 58
        const px0 = xA + (xB - xA) * f0,
          px1 = xA + (xB - xA) * f1
        for (const s of [-6.4, 6.4]) {
          farMetal.bar(0x98a4b5, V(px0, y0, bz + s), V(px1, y1, bz + s), 0.16, true)
          farMetal.bar(0x7c8798, V(px0, 22, bz + s), V(px0, y0, bz + s), 0.08, true)
          lights.box(new T.Color(4.2, 3.3, 1.8), px0, y0 + 0.45, bz + s, 0.46, 0.46, 0.46)
        }
      }
    }
    for (let x = -235; x <= 365; x += 24) {
      lights.box(new T.Color(3.8, 2.9, 1.6), x, 24.5, bz, 0.55, 0.28, 0.9)
    }
  }

  // 10. 203 Illuminated Manhattan Night Skyline Skyscrapers (zero overlap!)
  for (const tw of layout.skylineTowers) {
    skyline.shapedTower(tw.shape, tw.tint, tw.x, tw.h / 2, tw.z, tw.w, tw.h, tw.d, tw.rot)
    if (tw.hasSetback) {
      skyline.shapedTower(
        tw.setbackWedge ? 'wedge' : tw.shape,
        tw.tint,
        tw.x,
        tw.h + tw.setbackH / 2,
        tw.z,
        tw.w * 0.66,
        tw.setbackH,
        tw.d * 0.66,
        tw.rot,
      )
      const top = tw.h + tw.setbackH
      lights.box(new T.Color(tw.beaconCol).multiplyScalar(2.6), tw.x, top - 0.3, tw.z, tw.w * 0.68, 0.38, tw.d * 0.68, tw.rot)
      if (tw.hasSpire) {
        farMetal.bar(galvanized, V(tw.x, top, tw.z), V(tw.x, top + 14, tw.z), 0.18)
        lights.box(new T.Color(5.0, 0.12, 0.08), tw.x, top + 14.3, tw.z, 0.72, 0.72, 0.72)
      }
    }
  }

  // Build all batched geometries with crisp normal-mapped night PBR materials!
  const skylineMat = std(0xffffff, {
    map: nightFacade.map,
    roughnessMap: nightFacade.roughnessMap,
    emissiveMap: nightFacade.emissiveMap,
    normalMap: nightFacade.normalMap,
    normalScale: new T.Vector2(0.92, 0.92),
    emissive: 0xffffff,
    emissiveIntensity: 1.55,
    roughness: 0.74,
    metalness: 0.36,
    envMapIntensity: 1.55,
  })
  skyline.build(scene, skylineMat, false, false)
  far.build(
    scene,
    std(0xffffff, { roughness: 0.56, metalness: 0.26, normalMap: envNorm.concreteNormal, normalScale: new T.Vector2(0.35, 0.35), envMapIntensity: 1.1 }),
    false,
    true,
  )
  farMetal.build(
    scene,
    std(0xffffff, { roughness: 0.30, metalness: 0.82, normalMap: envNorm.metalNormal, normalScale: new T.Vector2(0.55, 0.55), envMapIntensity: 1.45 }),
    false,
    false,
  )
  glass.build(scene, std(0xffffff, { roughness: 0.08, metalness: 0.84, envMapIntensity: 1.95 }), false, false)
  if (cargo.list.length)
    cargo.build(
      scene,
      std(0xffffff, { map: metal, normalMap: envNorm.corrugatedNormal, normalScale: new T.Vector2(0.9, 0.9), roughness: 0.48, metalness: 0.46 }),
      true,
    )
  buildings.build(
    scene,
    std(0xffffff, { map: concrete, normalMap: envNorm.concreteNormal, normalScale: new T.Vector2(0.84, 0.84), roughness: 0.66, metalness: 0.08 }),
    true,
  )
  if (trunks.list.length) trunks.build(scene, std(0xffffff, { roughness: 0.90 }), true, true)

  const foliageMat = std(0xffffff, { roughness: 0.75, metalness: 0.02 })
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windU.uTime
    shader.uniforms.uWind = windU.uWind
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float sh = clamp((position.y - 2.6) * 0.22, 0.0, 1.0);
        transformed.x += sin(uTime * 1.7 + position.x * 0.15 + position.z * 0.12) * 0.09 * uWind * sh;`,
      )
  }
  if (foliage.list.length) foliage.build(scene, foliageMat, true, true)
  const cityLightMesh = lights.build(scene, basic(0xffffff))

  // Upward Times Square / Midtown plaza volumetric sky beams
  for (const mt of layout.mediaTowers.slice(0, 6)) {
    beams.unit('beam', mt.neonCol || 0x00e5ff, mt.x, 42, mt.z, 11.5, 68, 11.5, 0, Math.PI, 0)
  }
  const cityBeamMat = createVolumetricBeamMaterial({ color: 0xffffff, intensity: 0.11, softness: 1.85, vertexColors: true })
  const cityBeamMesh = beams.list.length ? beams.build(scene, cityBeamMat, false, false) : null
  if (cityBeamMesh) cityBeamMesh.renderOrder = 2

  // Animated Midnight NYC Police/News Helicopters circling high above Midtown with Fresnel volumetric searchlight beams!
  const choppers = []
  const bodyGeo = new T.BoxGeometry(1.1, 0.85, 2.6)
  const rotorGeo = new T.BoxGeometry(4.2, 0.06, 0.2)
  const beamGeo = new T.CylinderGeometry(0.28, 3.6, 36, 18, 1, true)
  beamGeo.translate(0, -18, 0)
  const beamMat = createVolumetricBeamMaterial({ color: 0xcbe8ff, intensity: 0.20, softness: 1.45, vertexColors: false })
  for (let i = 0; i < 2; i++) {
    const g = new T.Group()
    mesh(g, bodyGeo, std(0x1b2330, { roughness: 0.4, metalness: 0.6 }))
    const rotor = mesh(g, rotorGeo, std(0x28303e, { roughness: 0.5 }), 0, 0.55, 0)
    const strobeMat = basic(new T.Color(5.5, 0.2, 0.2))
    mesh(g, new T.SphereGeometry(0.24, 8, 8), strobeMat, 0, -0.45, -1.2)
    mesh(g, new T.BoxGeometry(0.14, 0.12, 0.14), basic(new T.Color(4.0, 0.2, 0.2)), -0.62, 0.1, 0.2)
    mesh(g, new T.BoxGeometry(0.14, 0.12, 0.14), basic(new T.Color(0.2, 4.2, 0.9)), 0.62, 0.1, 0.2)
    const beam = mesh(g, beamGeo, beamMat, 0, -0.4, 0.8)
    beam.rotation.x = 0.42
    scene.add(g)
    choppers.push({ g, rotor, strobeMat, cx: 64 + i * 28, cz: -10 + i * 45, r: 58 + i * 24, y: 78 + i * 16, spd: 0.22 - i * 0.05, ph: i * 3.1 })
  }

  return {
    updateCity(now, env) {
      const wind = env?.wind ?? 1
      const night = env?.night ?? 1
      const vol = env?.volumetric ?? 1
      const wet = env?.wetness ?? 0.24
      windU.uTime.value = now
      windU.uWind.value = wind
      skylineMat.emissiveIntensity = 0.85 + night * 1.15
      cityLightMesh.material.color.setScalar(0.95 + night * 0.55)
      cityBeamMat.uniforms.uTime.value = now
      cityBeamMat.uniforms.uIntensity.value = (0.04 + night * 0.10 + wet * 0.05) * vol
      beamMat.uniforms.uTime.value = now
      beamMat.uniforms.uIntensity.value = (0.08 + night * 0.16) * Math.max(0.35, vol)
      for (const ch of choppers) {
        const a = now * ch.spd + ch.ph
        ch.g.position.set(ch.cx + Math.cos(a) * ch.r, ch.y + Math.sin(a * 1.7) * 2.2, ch.cz + Math.sin(a) * ch.r)
        ch.g.rotation.y = -a
        ch.rotor.rotation.y = now * 26
        const blink = Math.sin(now * 6.5 + ch.ph) > 0.55 ? 1 : 0.08
        ch.strobeMat.color.setRGB(5.5 * blink, 0.2 * blink, 0.2 * blink)
      }
    },
  }
}

export function newYorkArena(scene, asphalt, concrete, metal, arena = 'B') {
  const layout = buildNewYorkLayout(arena)
  const roadCtrl = road(scene, asphalt, arena, { cityNight: true })
  const signs = signage(scene, layout, { cityNight: true })
  const cityCtrl = addNycEnvironment(scene, concrete, metal, layout, signs.boardMats)
  return {
    signals: signs.signals,
    arches: signs.arches,
    lampMesh: signs.lampMesh,
    update(now, env) {
      const wet = Math.max(env?.wetness ?? 0, 0.24)
      const night = env?.night ?? 1
      const haze = clamp((env?.fogDensity ?? 0.003) / 0.007, 0.25, 1.0)
      const vol = env?.volumetric ?? 1
      roadCtrl.setWetness(wet, now)
      cityCtrl.updateCity(now, env)
      if (signs.lampMesh) signs.lampMesh.material.color.setScalar(1.0 + night * 0.7)
      if (signs.beamMat) {
        signs.beamMat.uniforms.uTime.value = now
        signs.beamMat.uniforms.uIntensity.value = (0.07 + night * 0.24 + haze * 0.12 + wet * 0.09) * vol
      }
    },
  }
}
