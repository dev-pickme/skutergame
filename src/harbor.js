import * as T from 'three'
import { arenaLap, track } from './track.js'
import { V, Batch, mesh, paint, std, basic, seeded, facadeMaps } from './geometry.js'

const white = 0xe6e8e9,
  ink = 0x141820,
  yellow = 0xffd513,
  steel = 0x505766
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
  const mat = std(0x6b6f78, {
    map,
    normalMap,
    roughnessMap: arm,
    aoMap: arm,
    normalScale: new T.Vector2(0.75, 0.75),
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.2,
  })
  // Dry coarse aggregate tarmac roughness variation without mirror puddles or specular glare.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      float region = texture2D(roughnessMap,vRoughnessMapUv*vec2(.36,.21)).g;
      float grainTonality = smoothstep(.35,.78, region*.65+texture2D(roughnessMap,vRoughnessMapUv*.82).g*.35);
      roughnessFactor = mix(.82,.96,grainTonality)*(.85+.15*roughnessFactor);
      diffuseColor.rgb *= .78 + .18*grainTonality;
    `,
    )
  }
  ribbon(scene, -6.3, 6.3, 0, mat, 2.1, 0, lap)
  const line = std(0xdadfe4, { roughness: 0.78, normalMap }),
    trim = std(0x37bd6b, { roughness: 0.65 })
  for (const side of [-1, 1]) {
    const s = side * 4.84
    ribbon(scene, s - 0.075, s + 0.075, 0.009, line, 1, 0, lap)
    ribbon(scene, side * 5.77 - 0.07, side * 5.77 + 0.07, 0.012, trim, 1, 0, lap)
  }
  const marks = new Batch(),
    curb = new Batch(),
    walls = new Batch(),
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
      curb.box(
        d % 4 ? 0xd42d18 : white,
        p.x,
        0.004,
        p.z,
        0.63,
        0.045,
        2.03 * Math.max(0.28, 1 - side * p.curve * 5.27),
        p.yaw,
      )
      walls.box(d % 8 ? 0x454954 : 0x585c63, x, 0.38, z, 0.28, 0.8, ds + 0.02, yaw)
      walls.box(0x191c24, x, 0.78, z, 0.32, 0.09, ds + 0.02, yaw)
      if (d % 8 === 0) {
        walls.bar(steel, V(x, 0.4, z), V(x, 2.85, z), 0.038)
        if (d % 16 === 0) lights.box(new T.Color(4, 1.2, 0.17), x, 2.87, z, 0.11, 0.15, 0.11)
      }
      if (d % 4 === 0 && d < 175) {
        const m = track(d, side * 3.26)
        marks.box(0xc4bdbc, m.x, 0.011, m.z, 0.08, 0.008, 1.18, m.yaw)
      }
    }
  }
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
  marks.build(scene, std(0xffffff))
  curb.build(scene, std(0xffffff, { roughness: 0.45, normalMap }))
  walls.build(scene, std(0xffffff), true)
  lights.build(scene, basic(0xffffff))
  const wire = paint(64, 64, (c) => {
    c.strokeStyle = '#292f39'
    c.lineWidth = 3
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
  const fMat = basic(0xffffff, {
    map: wire,
    transparent: true,
    opacity: 0.66,
    side: T.DoubleSide,
    depthWrite: false,
  })
  const aMat = std(0xffffff, { map: ads, side: T.DoubleSide, roughness: 0.68 })
  for (const side of [-1, 1]) {
    for (const [x, lo, h, m, rep] of [
      [6.11, 0.82, 1.96, fMat, 0.17],
      [5.905, 0.085, 0.66, aMat, 5.5],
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
  const boards = std(0xffffff, { map: banner, side: T.DoubleSide, emissiveMap: banner, emissive: 0x555555 })
  const flags = std(0xffffff, {
    map: flag,
    emissiveMap: flag,
    emissive: 0x777777,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.94,
  })
  for (const d of [0, Math.round(lap * 0.22), Math.round(lap * 0.48), Math.round(lap * 0.76)]) {
    const arch = new T.Group(),
      sign = new Batch(),
      rim = new Batch()
    arches.push({ d, arch })
    scene.add(arch)
    const t = track(d)
    for (const s of [-1, 1]) {
      for (const off of [-0.34, 0.34]) {
        const a = track(d + off, s * 6.6)
        batch.box(steel, a.x, 3.15, a.z, 0.28, 6.3, 0.25, t.yaw)
        for (let i = 0; i < 8; i++) {
          const b = track(d - off, s * 6.6)
          batch.bar(white, V(a.x, i * 0.74, a.z), V(b.x, (i + 1) * 0.74, b.z), 0.036)
        }
      }
    }
    sign.box(ink, t.x, 5.51, t.z, 14, 1.87, 0.87, t.yaw)
    for (const y of [4.6, 6.44]) rim.box(new T.Color(0.22, 0.74, 0.42).multiplyScalar(2.2), t.x, y, t.z, 14, 0.04, 0.97, t.yaw)
    const f = track(d - 0.448)
    mesh(arch, new T.PlaneGeometry(13.96, 1.78), boards, f.x, 5.52, f.z).rotation.y = t.yaw
    if (!d) {
      sign.box(ink, t.x, 4.04, t.z, 3.5, 0.96, 0.72, t.yaw)
      for (let i = -1; i < 2; i++) {
        const a = track(-0.42, i * 1.06)
        const signal = mesh(arch, new T.CircleGeometry(0.363, 36), basic(0x2c1314), a.x, 4.03, a.z)
        signal.rotation.y = t.yaw
        start.push(signal)
      }
    }
    sign.build(arch, std(white), true)
    rim.build(arch, basic(white))
  }
  for (let d = 3; d < lap; d += 13) {
    const s = d % 2 ? 1 : -1
    const t = track(d, 6.55 * s)
    if (Math.abs(t.curve) < 0.03) {
      batch.bar(steel, V(t.x, 0, t.z), V(t.x, 6, t.z), 0.034)
      const v = track(d, 7.09 * s)
      const flagMesh = mesh(scene, new T.PlaneGeometry(1.14, 4.22, 5, 3), flags, v.x, 3.84, v.z)
      flagMesh.rotation.set(0.035, t.yaw + s * 0.32, -0.05)
    }
    if (d % 2 || d % 3 === 0) {
      const a = track(d, 6.9 * s),
        b = track(d, 4.95 * s)
      batch.bar(steel, V(a.x, 0, a.z), V(a.x, 7.8, a.z), 0.077)
      batch.bar(steel, V(a.x, 7.8, a.z), V(b.x, 8.14, b.z), 0.066)
      batch.box(ink, b.x, 8.09, b.z, 0.88, 0.1, 0.42, t.yaw)
      lamps.box(new T.Color(5, 4.5, 3.35), b.x, 8.02, b.z, 0.81, 0.07, 0.36, t.yaw)
    }
  }
  batch.build(scene, std(0xffffff), true)
  lamps.build(scene, basic(0xffffff))
  return { signals: start, arches }
}
function waterNormal() {
  return paint(
    256,
    256,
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
            Math.cos(u * 11 + v * 9) * 0.08
          const ny =
            Math.sin(u * 2 - v * 4) * 0.24 +
            Math.sin(u * 6 + v * 5) * 0.14 +
            Math.sin(u * 10 - v * 8) * 0.08
          const k = (y * w + x) * 4
          d[k] = 128 + nx * 120
          d[k + 1] = 128 + ny * 120
          d[k + 2] = 255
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
    lights = new Batch(),
    cargo = new Batch(),
    buildings = new Batch()
  const skyline = new Batch()
  const facade = facadeMaps(1421, false)
  const wave = waterNormal()
  wave.repeat.set(56, 56)
  const water = mesh(
    scene,
    new T.PlaneGeometry(1500, 1500),
    std(0x1f3f52, {
      metalness: 0.45,
      roughness: 0.16,
      normalMap: wave,
      normalScale: new T.Vector2(0.32, 0.32),
      envMapIntensity: 1.5,
    }),
    0,
    -1.4,
    0,
  )
  water.rotation.x = -Math.PI / 2
  buildings.box(0x353842, 44, -0.78, 0, 104, 1.51, 260)
  buildings.box(0x343240, 66, -0.78, -3, 111, 1.5, 95)
  // Waterfront concrete quay edge & dock bollards along the bay
  for (let z = -128; z <= 128; z += 16) {
    buildings.box(0x525763, -8.3, -0.05, z, 0.65, 1.35, 15.8)
    buildings.box(0x282d38, -8.3, 0.85, z, 0.32, 0.55, 0.32)
  }
  // Distant cable-stayed harbor bridge framing the northern sunset bay behind the cranes
  {
    const bz = -195
    far.box(0x2d3442, -90, 19, bz, 380, 1.8, 11)
    far.box(0x475060, -90, 20.3, bz + 5.2, 380, 0.9, 0.55)
    for (const px of [-145, -25]) {
      for (const s of [-1, 1]) {
        far.bar(0x5a616e, V(px, -2, bz + s * 6.8), V(px, 76, bz + s * 1.4), 1.6, true)
      }
      far.box(0x5a616e, px, 44, bz, 2.6, 2.4, 9.4)
      far.box(0x5a616e, px, 72, bz, 2.4, 2.8, 4.8)
      lights.box(new T.Color(4, 0.14, 0.08), px, 77.5, bz, 0.6, 0.6, 0.6)
      for (let dx = 18; dx <= 96; dx += 15) {
        for (const s of [-1, 1]) {
          far.bar(0x9aa2ad, V(px, 70 - dx * 0.12, bz), V(px + s * dx, 19.9, bz), 0.11, true)
        }
      }
    }
    for (let x = -270; x <= 90; x += 26) {
      far.box(0x222834, x, 22.8, bz, 0.25, 5.5, 0.25)
      lights.box(new T.Color(3.2, 2.4, 1.4), x, 25.5, bz, 0.45, 0.22, 0.8)
    }
  }
  // Varied architectural coastal skyline with chamfered, cylindrical, and sloped high-rise profiles.
  for (let i = 0; i < 270; i++) {
    const a = i * 0.142,
      r = 172 + rng() * 156,
      x = 50 + Math.cos(a) * r,
      z = Math.sin(a) * r
    const h = 10 + Math.pow(rng(), 2.4) * 58
    const w = 7.5 + rng() * 12,
      d = 8 + rng() * 10
    const tint = [0xa4b0bd, 0x8994a2, 0xc3c4c7, 0x95a2b2][i % 4]
    const kind = i % 5 === 0 ? 'round' : i % 5 === 1 ? 'oct' : 'chamfer'
    const yaw = (i % 4) * (Math.PI * 0.25)
    skyline.shapedTower(kind, tint, x, h / 2 - 1, z, w, h, d, yaw)
    if (h > 26) {
      const sh = 6 + rng() * 15
      skyline.shapedTower(i % 3 === 0 ? 'wedge' : kind, tint, x, h + sh / 2 - 1, z, w * 0.68, sh, d * 0.68, yaw)
      far.box(steel, x, h + sh - 1, z, w * 0.42, 1.8, d * 0.42, yaw)
      if (i % 3 === 0) {
        far.bar(steel, V(x, h + sh, z), V(x, h + sh + 7.5, z), 0.16)
        lights.box(new T.Color(4, 0.08, 0.04), x, h + sh + 7.6, z, 0.65, 0.65, 0.65)
      }
    }
  }
  // Stacked corrugated freight containers in the infield.
  for (let i = 0; i < 16; i++)
    for (let row = 0; row < 3; row++) {
      const z = -87 + i * 11.85,
        x = 12 + row * 5.8
      if ((z > 0 && z < 40) || (i % 4 === 0 && row === 0)) continue
      const count = 1 + Math.floor(rng() * 3)
      for (let k = 0; k < count; k++) {
        const y = 1.32 + k * 2.64,
          clr = [0x9e3a22, 0x245484, 0x195d6d, 0xa54b27, 0x656663, 0xc77027][Math.floor(rng() * 6)]
        cargo.box(clr, x, y, z, 2.55, 2.62, 11.74)
        for (let l = -16; l <= 16; l++) cargo.box(clr, x - 1.287, y, z + l * 0.347, 0.045, 2.47, 0.15)
        for (const s of [-1, 1]) {
          cargo.box(steel, x + s * 0.77, y, z + 5.9, 0.055, 2.53, 0.045)
          cargo.box(clr, x, y + s * 1.25, z + 5.9, 2.52, 0.09, 0.049)
        }
        cargo.box(white, x - 0.89, y + 0.88, z + 5.91, 0.38, 0.24, 0.033)
      }
    }
  // Pit garages, glass control floor, long grandstand roof.
  for (let j = 0; j < 2; j++) {
    const x = 12 + 26 * j,
      z = 22 - j * 83
    buildings.box(steel, x, 3, z, 7.5, 6, 52)
    buildings.box(0x303844, x, 6.7, z, 8.3, 1.7, 52)
    buildings.box(0xd2d4cc, x, 7.7, z, 10, 0.33, 53, 0, 0, 0.055)
    for (let i = 0; i < 10; i++) {
      const t = z - 23 + i * 5.1
      buildings.box(0x232434, x - 3.8, 1.83, t, 0.1, 3.7, 4.58)
      buildings.box(0x254159, x - 4.17, 6.66, t, 0.12, 1.4, 4.93)
      lights.box(new T.Color(2, 1.7, 1), x - 3.94, 3.6, t, 0.1, 0.054, 4.2)
      buildings.box(0xffcf27, x - 3.96, 4, t, 0.2, 0.23, 5.1)
    }
  }
  // Ship-to-shore gantry cranes with paired booms, cables, ladders and lifting blocks.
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
    const bar = (a, b, r, c = 0xbf4f24) => far.bar(c, p(...a), p(...b), r * size, true)
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        bar([s * 6, -1, k * 6], [s * 3.7, 18, k * 2], 1.1)
        bar([s * 6, 3, k * 5.4], [s * 3.7, 16, -k * 2], 0.35)
      }
      bar([-17, 18, s * 1.6], [32, 18, s * 1.6], 0.77)
      bar([-17, 19.6, s * 1.6], [32, 19.6, s * 1.6], 0.35)
      for (let i = -16; i < 32; i += 2) bar([i, 18, s * 1.6], [i + 2, 19.6, s * 1.6], 0.16)
      bar([-9, 18, s * 1.6], [-3, 30, s * 0.93], 0.68)
      bar([2, 18, s * 1.6], [-3, 30, s * 0.93], 0.68)
      for (const u of [-16, 13, 30]) bar([-3, 30, s * 0.93], [u, 19, s * 1.6], 0.088, ink)
      bar([17, 18, s * 1.2], [17, 10, s * 0.85], 0.065, ink)
      bar([-5, 5, s * 4.8], [5, 5, s * 4.8], 0.68)
    }
    bar([15.6, 10, 0], [18.4, 10, 0], 1.2, yellow)
    bar([-15, 20, 0], [-10, 20, 0], 3.95, white)
    const pos = p(-3, 30, 0)
    lights.box(new T.Color(4, 0.08, 0.02), pos.x, pos.y, pos.z, 0.32, 0.32, 0.32)
  }
  for (const [x, z] of [
    [-67, -49],
    [115, 112],
    [-48, 92],
  ]) {
    far.box(0x222c3b, x, 1.4, z, 17, 5, 79)
    far.box(0x8f301e, x, 0.05, z, 17.2, 2, 79)
    far.box(0xefeeeb, x, 7, z + 28, 13, 8, 11)
    for (let i = 0; i < 8; i++) far.box(i % 2 ? 0xad4f34 : 0x295879, x, 5, z - 34 + 7 * i, 14, 4, 6.8)
  }
  skyline.build(
    scene,
    std(0xffffff, {
      map: facade.map,
      roughnessMap: facade.roughnessMap,
      emissiveMap: facade.emissiveMap,
      bumpMap: facade.bumpMap,
      bumpScale: 0.08,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
      roughness: 0.9,
      metalness: 0.24,
      envMapIntensity: 1.3,
    }),
    false,
    false,
  )
  far.build(scene, new T.MeshLambertMaterial(), false, false)
  const aged = new T.MeshLambertMaterial({ map: metal })
  const stone = std(0xffffff, { roughness: 0.61, map: concrete })
  for (const mat of [aged, stone])
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor.rgb*=mix(vec3(.61),texture2D(map,vMapUv).rgb*1.8,.65);',
      )
    }
  cargo.build(scene, aged, true)
  buildings.build(scene, stone, true)
  lights.build(scene, basic(0xffffff))
}
export function harbor(scene, asphalt, concrete, metal, arena = 'A') {
  road(scene, asphalt, arena)
  port(scene, concrete, metal)
  return signage(scene, arena)
}
