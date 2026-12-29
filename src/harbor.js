import * as T from 'three'
import { arenaLap, track } from './track.js'
import { V, Batch, mesh, paint, std, basic, seeded, facadeMaps } from './geometry.js'

const white = 0xe6e8e9,
  ink = 0x141820,
  yellow = 0xffd513,
  steel = 0x5c6574,
  galvanized = 0x8e98a6
const rng = seeded(84)

function ribbon(scene, a, b, y, mat, repeat = 1, start = 0, end = 550, unit = 0.75) {
  const n = Math.ceil((end - start) / unit),
    pos = [],
    uv = [],
    ix = []
  for (let i = 0; i <= n; i++) {
    const d = start + (i / n) * (end - start)
    for (const s of [a, b]) {
      const p = track(d, s)
      pos.push(p.x, y, p.z)
      uv.push(((s - a) / (b - a)) * repeat, ((d - start) / (b - a)) * repeat)
    }
    const k = i * 2
    if (i) ix.push(k - 2, k - 1, k, k, k - 1, k + 1)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeVertexNormals()
  const m = mesh(scene, g, mat)
  m.receiveShadow = true
  return m
}

function road(scene, asphalt, arena = 'A') {
  const lap = arenaLap(arena)
  const [map, normalMap, arm] = asphalt
  const mat = std(0x6c7079, {
    map,
    normalMap,
    roughnessMap: arm,
    aoMap: arm,
    normalScale: new T.Vector2(0.88, 0.88),
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.25,
  })
  // Dry coarse aggregate tarmac with realistic rubbered racing grooves & weathered variation (zero mirror glare)
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      float region = texture2D(roughnessMap,vRoughnessMapUv*vec2(.36,.21)).g;
      float grainTonality = smoothstep(.34,.78, region*.62+texture2D(roughnessMap,vRoughnessMapUv*.85).g*.38);
      float uLane = abs(fract(vRoughnessMapUv.x / 2.1) - 0.5) * 2.0;
      float rubberGroove = exp(-pow((uLane - 0.34) * 3.8, 2.0)) * 0.14;
      roughnessFactor = mix(.81,.96,grainTonality)*(.85+.15*roughnessFactor) - rubberGroove * 0.12;
      diffuseColor.rgb *= (.78 + .18*grainTonality) * (1.0 - rubberGroove);
    `,
    )
  }
  ribbon(scene, -6.3, 6.3, 0, mat, 2.1, 0, lap)
  const line = std(0xdadfe4, { roughness: 0.78, normalMap }),
    trim = std(0x37bd6b, { roughness: 0.62 })
  for (const side of [-1, 1]) {
    const s = side * 4.84
    ribbon(scene, s - 0.075, s + 0.075, 0.009, line, 1, 0, lap)
    ribbon(scene, side * 5.77 - 0.07, side * 5.77 + 0.07, 0.012, trim, 1, 0, lap)
  }

  const marks = new Batch(),
    curb = new Batch(),
    walls = new Batch(),
    guardrails = new Batch(),
    lights = new Batch()

  for (let d = 0; d < lap; d += 2) {
    for (const side of [-1, 1]) {
      const p = track(d, side * 5.26),
        a = track(d - 1, side * 6.12),
        b = track(d + 1, side * 6.12)
      const ds = Math.hypot(a.x - b.x, a.z - b.z),
        yaw = Math.atan2(a.x - b.x, a.z - b.z)
      const x = (a.x + b.x) * 0.5,
        z = (a.z + b.z) * 0.5

      // Beveled grooved concrete & painted track kerbs
      curb.box(
        d % 4 ? 0xcf2b18 : 0xdce0e5,
        p.x,
        0.012,
        p.z,
        0.64,
        0.048,
        2.03 * Math.max(0.28, 1 - side * p.curve * 5.27),
        p.yaw,
      )
      // Sloped concrete Jersey crash barrier base + galvanized W-beam Armco crash rail + I-beam stanchion posts
      walls.unit('jersey', d % 8 ? 0x525761 : 0x5c616c, x, 0.42, z, 0.44, 0.84, ds + 0.04, yaw)
      walls.box(0x212630, x, 0.85, z, 0.24, 0.06, ds + 0.04, yaw)
      const railPos = track(d, side * 5.93)
      guardrails.unit(
        'armco',
        0x98a4b2,
        railPos.x,
        0.54,
        railPos.z,
        0.08,
        0.28,
        ds * 1.02 + 0.08,
        yaw + (side > 0 ? Math.PI : 0),
      )
      if (d % 4 === 0) {
        const post = track(d, side * 6.08)
        guardrails.box(galvanized, post.x, 0.44, post.z, 0.09, 0.88, 0.09, yaw)
      }
      if (d % 8 === 0) {
        // Tapered catch-fence upright steel stanchion with top tension cap + orange safety strobe every 16m
        guardrails.bar(steel, V(x, 0.84, z), V(x, 2.86, z), 0.042)
        if (d % 16 === 0) lights.box(new T.Color(4, 1.25, 0.2), x, 2.89, z, 0.12, 0.16, 0.12)
      }
      if (d % 4 === 0 && d < 175) {
        const m = track(d, side * 3.26)
        marks.box(0xc4bdbc, m.x, 0.011, m.z, 0.08, 0.008, 1.18, m.yaw)
      }
    }
  }
  // Starting grid boxes & start/finish line checkers
  for (let i = 0; i < 16; i++) {
    const d = -1 - Math.floor(i / 4) * 2.9 - (i % 2) * 0.85,
      x = ((i % 4) - 1.5) * 1.78
    for (const s of [-0.63, 0, 0.63]) {
      const p = track(d + (s ? -0.3 : 0), x + s)
      marks.box(white, p.x, 0.011, p.z, s ? 0.064 : 1.3, 0.01, s ? 0.64 : 0.08, p.yaw)
    }
  }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 34; i++) {
      const p = track(j * 0.28, (i - 16.5) * 0.28)
      marks.box((i + j) % 2 ? ink : white, p.x, 0.012, p.z, 0.282, 0.012, 0.285, p.yaw)
    }

  marks.build(scene, std(0xffffff, { roughness: 0.72 }))
  curb.build(scene, std(0xffffff, { roughness: 0.54, normalMap }))
  walls.build(scene, std(0xffffff, { roughness: 0.78, normalMap }), true)
  guardrails.build(scene, std(0xffffff, { roughness: 0.34, metalness: 0.76, envMapIntensity: 1.25 }), true)
  lights.build(scene, basic(0xffffff))

  const wire = paint(64, 64, (c) => {
    c.strokeStyle = '#2d3440'
    c.lineWidth = 3.2
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(64, 64)
    c.moveTo(0, 64)
    c.lineTo(64, 0)
    c.stroke()
  })
  const ads = paint(1280, 154, (c, w, h) => {
    c.fillStyle = '#0B0D10'
    c.fillRect(0, 0, w, h)
    chevrons(c, 28, 24, 3, '#37BD6B', 62, 106)
    c.font = 'italic 900 118px Barlow'
    c.fillStyle = '#FEFFFF'
    c.textAlign = 'center'
    c.fillText('Space Available', 740, 115, 970)
  })
  const fMat = std(0xffffff, {
    map: wire,
    transparent: true,
    opacity: 0.72,
    side: T.DoubleSide,
    depthWrite: false,
    metalness: 0.6,
    roughness: 0.4,
  })
  const aMat = std(0xffffff, { map: ads, side: T.DoubleSide, roughness: 0.62, metalness: 0.08 })
  for (const side of [-1, 1]) {
    for (const [x, lo, h, m, rep] of [
      [6.11, 0.86, 1.96, fMat, 0.17],
      [5.905, 0.10, 0.66, aMat, 5.5],
    ]) {
      const pos = [],
        uv = [],
        idx = []
      for (let d = 0; d <= lap; d++) {
        const p = track(d, x * side),
          i = d * 2
        pos.push(p.x, lo, p.z, p.x, lo + h, p.z)
        uv.push((-side * d) / rep, 0, (-side * d) / rep, h / (rep < 1 ? rep : h))
        if (d) idx.push(i - 2, i - 1, i, i, i - 1, i + 1)
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setIndex(idx)
      g.computeVertexNormals()
      mesh(scene, g, m)
    }
  }
}

function chevrons(c, x, y, count, color, w, h) {
  c.fillStyle = typeof color === 'number' ? '#141820' : color
  for (let n = 0; n < count; n++) {
    c.beginPath()
    for (const [u, v] of [
      [0, 0],
      [0.49, 0],
      [1, 0.5],
      [0.49, 1],
      [0, 1],
      [0.51, 0.5],
    ])
      c.lineTo(x + (n + u) * w, y + v * h)
    c.closePath()
    c.fill()
  }
}

function signage(scene, arena = 'A') {
  const lap = arenaLap(arena)
  const batch = new Batch(),
    lamps = new Batch(),
    start = [],
    arches = []
  const accent = '#37BD6B',
    title = 'SKUTER',
    subtitle = 'RAN'
  const banner = paint(2048, 256, (c, w, h) => {
    c.fillStyle = '#0B0D10'
    c.fillRect(0, 0, w, h)
    c.fillStyle = accent
    c.fillRect(0, 0, 316, h)
    c.fillRect(w - 316, 0, 316, h)
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++) {
        c.fillStyle = (x + y) % 2 ? accent : '#0B0D10'
        c.fillRect(x * 64, y * 64, 64, 64)
        c.fillRect(w - (x + 1) * 64, y * 64, 64, 64)
      }
    c.font = 'italic 900 182px Barlow'
    const x = (w - c.measureText(title + subtitle).width) / 2
    c.fillStyle = '#FEFFFF'
    c.fillText(title, x, 192)
    c.fillStyle = accent
    c.fillText(subtitle, x + c.measureText(title).width, 192)
  })
  const flag = paint(160, 640, (c, w, h) => {
    c.fillStyle = accent
    c.fillRect(0, 0, w, h)
    c.rotate(-Math.PI / 2)
    c.fillStyle = '#0B0D10'
    c.font = 'italic 900 84px Barlow'
    c.fillText('skuterran.', -615, 108, 420)
    chevrons(c, -180, 17, 2, '#0B0D10', 62, 118)
  })
  const boards = std(0xffffff, {
    map: banner,
    side: T.DoubleSide,
    emissiveMap: banner,
    emissive: 0x444444,
    roughness: 0.42,
    metalness: 0.15,
  })
  const flags = std(0xffffff, {
    map: flag,
    emissiveMap: flag,
    emissive: 0x606060,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.94,
    roughness: 0.72,
  })

  for (const d of [0, Math.round(lap * 0.22), Math.round(lap * 0.48), Math.round(lap * 0.76)]) {
    const arch = new T.Group(),
      sign = new Batch(),
      rim = new Batch()
    arches.push({ d, arch })
    scene.add(arch)
    const t = track(d)
    for (const s of [-1, 1]) {
      const base = track(d, s * 6.6)
      sign.box(0x2a303a, base.x, 0.22, base.z, 1.05, 0.44, 1.25, t.yaw)
      for (const off of [-0.36, 0.36]) {
        const a = track(d + off, s * 6.6)
        batch.box(galvanized, a.x, 3.25, a.z, 0.24, 6.5, 0.24, t.yaw)
        for (let i = 0; i < 8; i++) {
          const b = track(d - off, s * 6.6)
          batch.bar(0xbac2cc, V(a.x, i * 0.74, a.z), V(b.x, (i + 1) * 0.74, b.z), 0.038)
        }
      }
    }
    // Overhead box-truss beam + floodlight housing banks
    sign.box(ink, t.x, 5.51, t.z, 14.2, 1.88, 0.92, t.yaw)
    sign.box(0x232934, t.x, 6.58, t.z, 13.6, 0.22, 0.75, t.yaw)
    for (let lx = -5; lx <= 5; lx += 2.5) {
      const lp = track(d - 0.55, lx)
      sign.box(ink, lp.x, 6.86, lp.z, 0.62, 0.26, 0.32, t.yaw, -0.22)
      lamps.box(new T.Color(3.4, 3.1, 2.7), lp.x, 6.76, lp.z, 0.52, 0.14, 0.22, t.yaw, -0.22)
    }
    for (const y of [4.6, 6.44])
      rim.box(new T.Color(0.22, 0.74, 0.42).multiplyScalar(2.2), t.x, y, t.z, 14.2, 0.045, 0.98, t.yaw)
    const f = track(d - 0.475)
    mesh(arch, new T.PlaneGeometry(13.96, 1.78), boards, f.x, 5.52, f.z).rotation.y = t.yaw
    if (!d) {
      sign.box(ink, t.x, 4.04, t.z, 3.6, 0.98, 0.78, t.yaw)
      for (let i = -1; i < 2; i++) {
        const a = track(-0.44, i * 1.06)
        // Hooded visored cylinder bezel around each race start signal lamp
        sign.unit('round', 0x1e222b, a.x, 4.03, a.z, 0.84, 0.22, 0.84, t.yaw, Math.PI * 0.5)
        const signal = mesh(arch, new T.CircleGeometry(0.34, 36), basic(0x2c1314), a.x, 4.03, a.z - 0.02)
        signal.rotation.y = t.yaw
        start.push(signal)
      }
    }
    sign.build(arch, std(white, { roughness: 0.45, metalness: 0.55 }), true)
    rim.build(arch, basic(white))
  }

  // Flag banners + tapered cobra-head curved LED streetlight standards
  for (let d = 3; d < lap; d += 13) {
    const s = d % 2 ? 1 : -1
    const t = track(d, 6.55 * s)
    if (Math.abs(t.curve) < 0.03) {
      batch.bar(galvanized, V(t.x, 0, t.z), V(t.x, 6.1, t.z), 0.036)
      const v = track(d, 7.09 * s)
      const flagMesh = mesh(scene, new T.PlaneGeometry(1.14, 4.22, 6, 4), flags, v.x, 3.84, v.z)
      flagMesh.rotation.set(0.035, t.yaw + s * 0.32, -0.05)
    }
    if (d % 2 || d % 3 === 0) {
      const a = track(d, 6.95 * s),
        mid = track(d, 6.35 * s),
        b = track(d, 4.95 * s)
      batch.box(0x2a303a, a.x, 0.25, a.z, 0.36, 0.5, 0.36, t.yaw)
      batch.bar(galvanized, V(a.x, 0.4, a.z), V(a.x, 7.45, a.z), 0.082)
      batch.bar(galvanized, V(a.x, 7.45, a.z), V(mid.x, 8.05, mid.z), 0.064)
      batch.bar(galvanized, V(mid.x, 8.05, mid.z), V(b.x, 8.16, b.z), 0.052)
      batch.box(0x222732, b.x, 8.14, b.z, 0.94, 0.14, 0.44, t.yaw)
      lamps.box(new T.Color(5, 4.5, 3.35), b.x, 8.06, b.z, 0.84, 0.06, 0.36, t.yaw)
    }
  }
  batch.build(scene, std(0xffffff, { roughness: 0.38, metalness: 0.72 }), true)
  lamps.build(scene, basic(0xffffff))
  return { signals: start, arches }
}

function waterNormal() {
  return paint(
    512,
    512,
    (c, w, h) => {
      const img = c.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = (x / w) * Math.PI * 2,
            v = (y / h) * Math.PI * 2
          const nx =
            Math.cos(u * 3 + v * 2) * 0.22 +
            Math.cos(u * 7 - v * 4) * 0.14 +
            Math.cos(u * 13 + v * 11) * 0.09 +
            Math.sin(u * 19 - v * 17) * 0.05
          const ny =
            Math.sin(u * 2 - v * 4) * 0.24 +
            Math.sin(u * 6 + v * 5) * 0.14 +
            Math.sin(u * 11 - v * 13) * 0.09 +
            Math.cos(u * 17 + v * 19) * 0.05
          const k = (y * w + x) * 4
          d[k] = 128 + nx * 115
          d[k + 1] = 128 + ny * 115
          d[k + 2] = 255
          d[k + 3] = 255
        }
      }
      c.putImageData(img, 0, 0)
    },
    false,
  )
}

function corrugatedBump() {
  return paint(
    256,
    256,
    (c, w, h) => {
      const img = c.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const wave = Math.sin((x / w) * Math.PI * 24) * 0.45 + 0.5
          const wear = Math.sin((y / h) * Math.PI * 16 + x * 0.1) * 0.06
          const val = Math.round(Math.max(0, Math.min(255, (wave + wear) * 255)))
          const k = (y * w + x) * 4
          d[k] = d[k + 1] = d[k + 2] = val
          d[k + 3] = 255
        }
      }
      c.putImageData(img, 0, 0)
    },
    false,
  )
}

function port(scene, concrete, metal) {
  const far = new Batch(),
    farMetal = new Batch(),
    lights = new Batch(),
    cargo = new Batch(),
    buildings = new Batch(),
    glass = new Batch()
  const skyline = new Batch()
  const facade = facadeMaps(1421, false)
  const wave = waterNormal()
  wave.repeat.set(64, 64)
  const corr = corrugatedBump()
  corr.repeat.set(3, 1)

  const water = mesh(
    scene,
    new T.PlaneGeometry(1600, 1600),
    new T.MeshPhysicalMaterial({
      color: 0x16394c,
      metalness: 0.25,
      roughness: 0.14,
      clearcoat: 0.92,
      clearcoatRoughness: 0.10,
      normalMap: wave,
      normalScale: new T.Vector2(0.45, 0.45),
      envMapIntensity: 1.75,
    }),
    0,
    -1.4,
    0,
  )
  water.rotation.x = -Math.PI / 2

  // Quay deck & coastal caisson seawall + crane rails + bollards + rubber dock fenders
  buildings.box(0x3a3e48, 44, -0.78, 0, 104, 1.51, 260)
  buildings.box(0x383644, 66, -0.78, -3, 111, 1.5, 95)
  for (let z = -128; z <= 128; z += 16) {
    buildings.box(0x575d6a, -8.35, -0.04, z, 0.78, 1.4, 15.8)
    far.box(0x2a2f39, -8.85, -0.82, z, 0.35, 0.65, 3.2) // marine rubber fender
    far.box(0x232832, -8.3, 0.56, z, 0.34, 0.48, 0.34) // mooring cleat bollard
    far.box(0x232832, -8.3, 0.80, z, 0.52, 0.14, 0.24)
  }

  // Sculpted Diamond-Pylon Cable-Stayed Harbor Bridge over the northern sunset bay
  {
    const bz = -195
    // Twin concrete box-girder bridge deck + median divider & side parapets
    far.box(0x323947, -90, 19.2, bz, 390, 2.0, 12.2)
    far.box(0x4b5465, -90, 20.6, bz + 5.7, 390, 1.0, 0.5)
    far.box(0x4b5465, -90, 20.6, bz - 5.7, 390, 1.0, 0.5)
    far.box(0x636c7a, -90, 20.4, bz, 390, 0.75, 0.45)
    for (const px of [-145, -25]) {
      // Submerged concrete pier pile cap standing in water + fenders
      buildings.box(0x4d535f, px, -0.4, bz, 10.5, 4.4, 18.5)
      for (const s of [-1, 1]) {
        // Lower outward leg -> upper inward converging A-frame diamond pylon!
        far.bar(0x636b78, V(px, 1.4, bz + s * 7.8), V(px, 24, bz + s * 6.4), 1.9, true)
        far.bar(0x68707d, V(px, 24, bz + s * 6.4), V(px, 80, bz + s * 1.4), 1.5, true)
      }
      far.box(0x636b78, px, 46, bz, 2.8, 2.4, 8.8)
      far.box(0x636b78, px, 75, bz, 2.6, 3.0, 4.4)
      far.bar(0x68707d, V(px, 76.5, bz), V(px, 86, bz), 0.35)
      lights.box(new T.Color(4.5, 0.14, 0.08), px, 86.4, bz, 0.7, 0.7, 0.7)
      for (let dx = 16; dx <= 104; dx += 14) {
        for (const s of [-1, 1]) {
          farMetal.bar(0xadb5c2, V(px, 73 - dx * 0.12, bz), V(px + s * dx, 20.1, bz), 0.095, true)
        }
      }
    }
    for (let x = -270; x <= 90; x += 24) {
      farMetal.box(0x282f3b, x, 22.8, bz, 0.24, 5.4, 0.24)
      lights.box(new T.Color(3.4, 2.6, 1.6), x, 25.6, bz, 0.5, 0.24, 0.85)
    }
  }

  // Coastal Skyline: Chamfered, cylindrical, and setback high-rises with rooftop mechanical penthouses & glass mullions
  for (let i = 0; i < 270; i++) {
    const a = i * 0.142,
      r = 172 + rng() * 156,
      x = 50 + Math.cos(a) * r,
      z = Math.sin(a) * r
    const h = 11 + Math.pow(rng(), 2.3) * 62
    const w = 8.0 + rng() * 12,
      d = 8.2 + rng() * 10
    const tint = [0xa8b5c4, 0x8e99a8, 0xc7c9ce, 0x9aa8b8][i % 4]
    const kind = i % 5 === 0 ? 'round' : i % 5 === 1 ? 'oct' : 'chamfer'
    const yaw = (i % 4) * (Math.PI * 0.25)
    skyline.shapedTower(kind, tint, x, h / 2 - 1, z, w, h, d, yaw)
    if (h > 25) {
      const sh = 7 + rng() * 16
      skyline.shapedTower(i % 3 === 0 ? 'wedge' : kind, tint, x, h + sh / 2 - 1, z, w * 0.68, sh, d * 0.68, yaw)
      far.box(steel, x, h + sh - 1, z, w * 0.44, 2.2, d * 0.44, yaw)
      if (i % 2 === 0) {
        // Rooftop parapet trim + HVAC/communication crown mast
        far.box(0x2a313c, x + w * 0.14, h + sh + 0.3, z, w * 0.16, 1.4, d * 0.16, yaw)
      }
      if (i % 3 === 0) {
        farMetal.bar(galvanized, V(x, h + sh, z), V(x, h + sh + 8.5, z), 0.15)
        lights.box(new T.Color(4.2, 0.08, 0.04), x, h + sh + 8.6, z, 0.68, 0.68, 0.68)
      }
    }
  }

  // Stacked Corrugated Shipping Containers (true PBR steel + normal relief ribs + locking bars)
  for (let i = 0; i < 16; i++)
    for (let row = 0; row < 3; row++) {
      const z = -87 + i * 11.85,
        x = 12 + row * 5.8
      if ((z > 0 && z < 40) || (i % 4 === 0 && row === 0)) continue
      const count = 1 + Math.floor(rng() * 3)
      for (let k = 0; k < count; k++) {
        const y = 1.32 + k * 2.64,
          clr = [0xa33d24, 0x26588a, 0x1b6475, 0xab4f29, 0x696b68, 0xcc7428][Math.floor(rng() * 6)]
        cargo.box(clr, x, y, z, 2.55, 2.62, 11.74)
        for (let l = -16; l <= 16; l++) cargo.box(clr, x - 1.287, y, z + l * 0.347, 0.048, 2.47, 0.15)
        for (const s of [-1, 1]) {
          cargo.box(galvanized, x + s * 0.77, y, z + 5.9, 0.055, 2.53, 0.045)
          cargo.box(clr, x, y + s * 1.25, z + 5.9, 2.52, 0.09, 0.049)
        }
        cargo.box(white, x - 0.89, y + 0.88, z + 5.91, 0.38, 0.24, 0.033)
      }
    }

  // Detailed Pit Complexes & Multi-Tier Spectator Grandstands with Reflective Race Control Glazing
  for (let j = 0; j < 2; j++) {
    const x = 12 + 26 * j,
      z = 22 - j * 83
    // Main masonry concrete pit hall + rooftop HVAC units & steel canopy trusses
    buildings.box(steel, x, 3, z, 7.6, 6, 52)
    buildings.box(0x2a313d, x, 6.75, z, 8.6, 1.75, 52.4)
    buildings.box(0xd5d8d0, x, 7.75, z, 10.6, 0.38, 53.5, 0, 0, 0.055)
    for (let u = -18; u <= 18; u += 12) {
      farMetal.box(galvanized, x + 1.4, 8.2, z + u, 1.6, 0.7, 2.2)
    }
    for (let i = 0; i < 10; i++) {
      const t = z - 23 + i * 5.1
      // Concrete divider columns + recessed corrugated shutter doors + sky-lit Race Control glass windows + pit strip lights
      buildings.box(0x4f5562, x - 3.85, 2.0, t - 2.52, 0.32, 4.0, 0.32)
      cargo.box(0x252836, x - 3.82, 1.83, t, 0.1, 3.65, 4.55)
      glass.box(0x1f3a52, x - 4.22, 6.70, t, 0.10, 1.38, 4.78)
      farMetal.box(0x171b24, x - 4.24, 6.70, t - 2.48, 0.14, 1.5, 0.14)
      lights.box(new T.Color(2.2, 1.8, 1.1), x - 3.96, 3.62, t, 0.1, 0.06, 4.25)
      buildings.box(0xffcf27, x - 3.98, 4.02, t, 0.22, 0.24, 5.1)
    }
  }

  // Hero Panamax Ship-to-Shore (STS) Maritime Gantry Cranes: wheel bogies, catwalks, machinery house, glass cab & suspended container!
  for (const [x, z, rot, size] of [
    [-27, 16, 0.34, 0.92],
    [-39, -37, -0.4, 1.14],
    [-23, -99, 0.15, 0.74],
    [99, -92, 2, 0.88],
    [147, -4, 3, 0.9],
    [0, 148, 1.42, 1.16],
    [-75, 110, -0.7, 1.3],
  ]) {
    const p = (u, y, v) =>
      V(
        x + (u * Math.cos(rot) + v * Math.sin(rot)) * size,
        y * size,
        z + (v * Math.cos(rot) - u * Math.sin(rot)) * size,
      )
    const bar = (a, b, r, c = 0xc34f24, targetBatch = far) => targetBatch.bar(c, p(...a), p(...b), r * size, true)
    const boxAt = (u, y, v, w, h, d, c, targetBatch = far) => {
      const wpos = p(u, y, v)
      targetBatch.box(c, wpos.x, wpos.y, wpos.z, w * size, h * size, d * size, rot)
    }
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        // Tapered portal legs resting on heavy bogie wheel trucks
        bar([s * 6.2, -0.6, k * 6.0], [s * 3.7, 18.2, k * 2.0], 1.12)
        bar([s * 6.1, 3.0, k * 5.4], [s * 3.7, 16.0, -k * 2.0], 0.36)
        boxAt(s * 6.2, 0.25, k * 6.0, 2.2, 1.3, 1.4, 0x262b34, farMetal)
      }
      // Cantilever main twin box-girders + upper tension chords + diagonal Web bracing + side catwalks
      bar([-18, 18.2, s * 1.65], [34, 18.2, s * 1.65], 0.82)
      bar([-18, 19.9, s * 1.65], [34, 19.9, s * 1.65], 0.36)
      for (let i = -16; i < 32; i += 2.4) bar([i, 18.2, s * 1.65], [i + 2.4, 19.9, s * 1.65], 0.16)
      bar([-9, 18.2, s * 1.65], [-3, 30.8, s * 0.92], 0.70)
      bar([2, 18.2, s * 1.65], [-3, 30.8, s * 0.92], 0.70)
      // Taut black tension forestays/backstays & visible twin trolley hoist cables
      for (const u of [-16, 13, 32]) bar([-3, 30.8, s * 0.92], [u, 19.2, s * 1.65], 0.10, ink, farMetal)
      bar([17, 18.2, s * 1.2], [17, 10.2, s * 0.85], 0.105, ink, farMetal)
      bar([-5, 5.2, s * 4.8], [5, 5.2, s * 4.8], 0.70)
    }
    // Machinery house atop back girder, glazed operator cab, & active spreader hoisting 40ft container!
    boxAt(-11.5, 20.6, 0, 7.6, 2.8, 4.2, 0xeaece9, far)
    boxAt(14.5, 16.5, 2.2, 2.4, 1.9, 1.9, 0x1b344a, glass)
    boxAt(17.0, 10.2, 0, 1.6, 0.7, 3.6, yellow, farMetal)
    boxAt(17.0, 8.2, 0, 2.6, 2.6, 11.6, 0x26588a, cargo)
    const pos = p(-3, 30.8, 0)
    lights.box(new T.Color(4.2, 0.08, 0.02), pos.x, pos.y, pos.z, 0.34, 0.34, 0.34)
  }

  // Sculpted Moored Ocean Container Vessels (flared raked bow + terraced 5-deck superstructure + funnel + container bays)
  for (const [x, z] of [
    [-67, -49],
    [115, 112],
    [-48, 92],
  ]) {
    // Tapered flared bow extending forward (-Z) seamlessly joined to main parallel midbody hull
    far.box(0x1f2b3b, x, 1.5, z + 5, 17, 5.2, 60)
    far.unit('bow', 0x1f2b3b, x, 1.5, z - 36, 16.8, 5.2, 22)
    far.box(0x8e301e, x, -0.5, z + 5, 17.3, 1.8, 60.2)
    far.unit('bow', 0x8e301e, x, -0.5, z - 35.8, 17.0, 1.8, 21.8)
    far.box(0xd9dde2, x, 4.3, z + 5, 17.4, 0.35, 60.4)
    // Multi-tier white bridge house aft with cantilevered bridge wings, recessed bridge glass, funnel & radar mast
    far.box(0xeeedea, x, 6.4, z + 27, 14.5, 4.8, 11.5)
    far.box(0xf4f4f1, x, 10.0, z + 27, 13.6, 2.8, 9.6)
    far.box(0xf7f7f5, x, 12.6, z + 26.5, 18.4, 1.8, 4.8) // bridge wings!
    glass.box(0x132638, x, 12.7, z + 24.0, 16.2, 0.95, 0.25) // navigation bridge windows
    far.box(0xc93b24, x, 12.2, z + 30.8, 3.8, 4.4, 4.6) // ship funnel stack
    far.box(0x181c24, x, 14.7, z + 30.8, 4.0, 1.0, 4.8)
    farMetal.bar(galvanized, V(x, 13.5, z + 26.5), V(x, 21.5, z + 26.5), 0.16)
    lights.box(new T.Color(3.5, 3.5, 3.2), x, 21.7, z + 26.5, 0.4, 0.4, 0.4)
    // Corrugated deck container bays
    for (let i = 0; i < 6; i++)
      for (const row of [-4.2, 0, 4.2]) {
        cargo.box((i + (row > 0 ? 1 : 0)) % 2 ? 0xad4f34 : 0x295879, x + row, 5.4, z - 20 + 7.2 * i, 3.4, 3.8, 6.8)
      }
  }

  skyline.build(
    scene,
    std(0xffffff, {
      map: facade.map,
      roughnessMap: facade.roughnessMap,
      emissiveMap: facade.emissiveMap,
      bumpMap: facade.bumpMap,
      bumpScale: 0.12,
      emissive: 0xffffff,
      emissiveIntensity: 0.58,
      roughness: 0.85,
      metalness: 0.28,
      envMapIntensity: 1.45,
    }),
    false,
    false,
  )
  // Build EVERY background structure cleanly with PBR materials receiving HDR sun/sky IBL!
  far.build(scene, std(0xffffff, { roughness: 0.62, metalness: 0.24, envMapIntensity: 1.05 }), false, true)
  farMetal.build(scene, std(0xffffff, { roughness: 0.34, metalness: 0.78, envMapIntensity: 1.35 }), false, false)
  glass.build(scene, std(0xffffff, { roughness: 0.10, metalness: 0.78, envMapIntensity: 1.85 }), false, false)

  const agedCargoMat = std(0xffffff, {
    map: metal,
    bumpMap: corr,
    bumpScale: 0.065,
    roughness: 0.52,
    metalness: 0.44,
    envMapIntensity: 1.1,
  })
  const stone = std(0xffffff, { roughness: 0.64, metalness: 0.06, map: concrete })
  for (const mat of [agedCargoMat, stone])
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor.rgb*=mix(vec3(.62),texture2D(map,vMapUv).rgb*1.75,.65);',
      )
    }
  cargo.build(scene, agedCargoMat, true)
  buildings.build(scene, stone, true)
  lights.build(scene, basic(0xffffff))

  return {
    update(now) {
      wave.offset.set(now * 0.012, now * 0.008)
    },
  }
}

export function harbor(scene, asphalt, concrete, metal, arena = 'A') {
  road(scene, asphalt, arena)
  const portCtrl = port(scene, concrete, metal)
  const signs = signage(scene, arena)
  return { ...signs, ...portCtrl }
}
