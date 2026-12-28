import * as T from 'three'
import { LAP, track } from './track.js'
import { V, Batch, mesh, paint, std, basic, seeded } from './geometry.js'

const white = 0xe6e8e9,
  ink = 0x141820,
  yellow = 0xffd513,
  steel = 0x505766
const rng = seeded(84)
function ribbon(scene, a, b, y, mat, repeat = 1, start = 0, end = LAP, unit = 0.75) {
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
  const [map, normalMap, arm] = asphalt
  const mat = std(0x767984, {
    map,
    normalMap,
    roughnessMap: arm,
    aoMap: arm,
    normalScale: new T.Vector2(0.53, 0.53),
    roughness: 0.53,
  })
  // The alpha channel encodes the strength of wet-road reflections for the post pass.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      float region = texture2D(roughnessMap,vRoughnessMapUv*vec2(.36,.21)).g;
      float dry = smoothstep(.48,.72, region*.65+texture2D(roughnessMap,vRoughnessMapUv*.82).g*.35
        -.12*abs(vRoughnessMapUv.x-1.05));
      roughnessFactor = mix(.122,.58,dry)*(.65+roughnessFactor);
      diffuseColor.rgb *= .62 + .42*dry;
    `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
      #include <opaque_fragment>
      gl_FragColor.a=.13+dry*.69;
    `,
      )
  }
  ribbon(scene, -6.3, 6.3, 0, mat, 2.1)
  const line = std(0xdadfe4, { roughness: 0.49, normalMap }),
    trim = std(yellow)
  for (const side of [-1, 1]) {
    const s = side * 4.84
    ribbon(scene, s - 0.075, s + 0.075, 0.009, line)
    ribbon(scene, side * 5.77 - 0.07, side * 5.77 + 0.07, 0.012, trim)
  }
  const marks = new Batch(),
    curb = new Batch(),
    walls = new Batch(),
    lights = new Batch()
  for (let d = 0; d < LAP; d += 2) {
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
        2.03 * (1 - side * p.curve * 5.27),
        p.yaw,
      )
      walls.box(d % 8 ? 0x454954 : 0x585c63, x, 0.38, z, 0.28, 0.8, ds + 0.02, yaw)
      walls.box(0x191c24, x, 0.78, z, 0.32, 0.09, ds + 0.02, yaw)
      if (d % 8 === 0) {
        walls.box(steel, x, 1.62, z, 0.07, 2.45, 0.07, yaw)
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
  const ads = paint(2048, 144, (c, w, h) => {
    c.fillStyle = '#111621'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffdb08'
    c.fillRect(0, 0, 630, h)
    chevrons(c, 24, 7, 8, ink, 72, 126)
    c.font = 'italic 900 102px Barlow'
    c.fillStyle = 'white'
    c.fillText('SIRKUIT', 706, 108)
    c.fillStyle = '#ffdb08'
    c.fillText('KILAT', 1120, 108)
    c.fillStyle = '#e9e9ea'
    c.fillRect(1500, 0, 548, h)
    c.fillStyle = '#141824'
    c.font = 'italic 900 79px Barlow'
    c.fillText('E–RACING', 1580, 102)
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
      [5.905, 0.085, 0.66, aMat, 10],
    ]) {
      const pos = [],
        uv = [],
        idx = []
      for (let d = 0; d <= LAP; d++) {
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
  const batch = new Batch(),
    lamps = new Batch(),
    start = [],
    arches = []
  const ridge = arena === 'B',
    accent = ridge ? '#25e4ff' : '#ffdc0f',
    title = ridge ? 'NEON' : 'SIRKUIT',
    subtitle = ridge ? 'RIDGE' : 'KILAT'
  const banner = paint(2048, 256, (c, w, h) => {
    c.fillStyle = '#10141b'
    c.fillRect(0, 0, w, h)
    c.fillStyle = accent
    c.fillRect(0, 0, 316, h)
    c.fillRect(w - 316, 0, 316, h)
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++) {
        c.fillStyle = (x + y) % 2 ? accent : '#18181b'
        c.fillRect(x * 64, y * 64, 64, 64)
        c.fillRect(w - (x + 1) * 64, y * 64, 64, 64)
      }
    c.font = 'italic 900 182px Barlow'
    c.fillStyle = '#ffffff'
    c.fillText(title, 408, 192)
    c.fillStyle = accent
    c.fillText(subtitle, 1140, 192)
  })
  const flag = paint(160, 640, (c, w, h) => {
    c.fillStyle = accent
    c.fillRect(0, 0, w, h)
    c.rotate(-Math.PI / 2)
    c.fillStyle = '#11141a'
    c.font = 'italic 900 148px Barlow'
    c.fillText('KILAT', -535, 127)
    chevrons(c, -180, 17, 2, '#11141a', 62, 118)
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
  for (const d of [0, 112, 309, 438]) {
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
    for (const y of [4.6, 6.44]) rim.box(new T.Color(2, 1.22, 0.15), t.x, y, t.z, 14, 0.04, 0.97, t.yaw)
    const f = track(d - 0.448)
    mesh(arch, new T.PlaneGeometry(13.96, 1.78), boards, f.x, 5.52, f.z).rotation.y = t.yaw
    if (!d) {
      sign.box(ink, t.x, 4.04, t.z, 3.5, 0.96, 0.72, t.yaw)
      for (let i = -1; i < 2; i++) {
        const a = track(-0.42, i * 1.06)
        const signal = mesh(arch, new T.CircleGeometry(0.363, 24), basic(0x2c1314), a.x, 4.03, a.z)
        signal.rotation.y = t.yaw
        start.push(signal)
      }
    }
    sign.build(arch, std(white), true)
    rim.build(arch, basic(white))
  }
  for (let d = 3; d < LAP; d += 13) {
    const s = d % 2 ? 1 : -1
    const t = track(d, 6.55 * s)
    if (Math.abs(t.curve) < 0.03) {
      batch.box(steel, t.x, 3, t.z, 0.062, 6, 0.062)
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
function port(scene, concrete, metal) {
  const far = new Batch(),
    lights = new Batch(),
    cargo = new Batch(),
    buildings = new Batch()
  const skyline = new Batch()
  const windows = paint(256, 512, (c, w, h) => {
    const rnd = seeded(1421)
    c.fillStyle = '#6b707b'
    c.fillRect(0, 0, w, h)
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 7; i++) {
        c.fillStyle = rnd() < 0.21 ? '#ffe8ad' : rnd() < 0.7 ? '#c9d7ea' : '#687785'
        c.fillRect(i * 36 + 3, j * 32 + 3, 31, 21)
      }
  })
  const water = mesh(
    scene,
    new T.PlaneGeometry(1500, 1500),
    std(0x305368, { metalness: 0.48, roughness: 0.21 }),
    0,
    -1.4,
    0,
  )
  water.rotation.x = -Math.PI / 2
  buildings.box(0x353842, 44, -0.78, 0, 104, 1.51, 260)
  buildings.box(0x343240, 66, -0.78, -3, 111, 1.5, 95)
  // Silhouettes of the industrial skyline and distant harbour lights.
  for (let i = 0; i < 270; i++) {
    const a = i * 0.142,
      r = 172 + rng() * 156,
      x = 50 + Math.cos(a) * r,
      z = Math.sin(a) * r
    const h = 6 + Math.pow(rng(), 3) * 48
    const w = 6 + rng() * 12
    skyline.box([0x566875, 0x45525f, 0x81878f, 0x505c6c][i % 4], x, h / 2 - 1, z, w, h, 8 + rng() * 9)
    if (h > 29) {
      far.box(steel, x, h, z, w * 0.65, 3, 7)
      if (i % 3 === 0) {
        far.box(steel, x, h + 3, z, 0.28, 8, 0.28)
        lights.box(new T.Color(4, 0.05, 0.03), x, h + 7, z, 0.73, 0.75, 0.73)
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
    new T.MeshLambertMaterial({ map: windows, emissiveMap: windows, emissive: 0x604d39 }),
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
