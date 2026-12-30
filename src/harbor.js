import * as T from 'three'
import { arenaLap, clamp, track } from './track.js'
import {
  V,
  Batch,
  mesh,
  paint,
  std,
  basic,
  facadeMaps,
  getEnvironmentNormals,
  createVolumetricBeamMaterial,
} from './geometry.js'
import { buildHarborLayout } from './harborLayout.js'

const white = 0xe6e8e9,
  ink = 0x141820,
  yellow = 0xffd513,
  steel = 0x5c6574,
  galvanized = 0x8e98a6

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
  const uvAttr = new T.Float32BufferAttribute(uv, 2)
  g.setAttribute('uv', uvAttr)
  g.setAttribute('uv1', uvAttr)
  g.setIndex(ix)
  g.computeVertexNormals()
  const m = mesh(scene, g, mat)
  m.receiveShadow = true
  return m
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

function makeSponsorBoardTex(kind) {
  if (kind === 'SKUTERRAN') {
    const accent = '#37BD6B'
    return paint(2048, 256, (c, w, h) => {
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
      const title = 'SKUTER',
        subtitle = 'RAN'
      const x = (w - c.measureText(title + subtitle).width) / 2
      c.fillStyle = '#FEFFFF'
      c.fillText(title, x, 192)
      c.fillStyle = accent
      c.fillText(subtitle, x + c.measureText(title).width, 192)
    })
  }
  if (kind === 'IKLAN DISINI MURAH') {
    const accent = '#F5B427'
    return paint(2048, 256, (c, w, h) => {
      const grad = c.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, '#0D121B')
      grad.addColorStop(0.5, '#151E2E')
      grad.addColorStop(1, '#0D121B')
      c.fillStyle = grad
      c.fillRect(0, 0, w, h)
      c.fillStyle = accent
      c.fillRect(0, 0, w, 14)
      c.fillRect(0, h - 14, w, 14)
      chevrons(c, 34, 48, 3, accent, 58, 160)
      chevrons(c, w - 242, 48, 3, accent, 58, 160)
      c.font = 'italic 900 134px Barlow'
      const p1 = 'IKLAN DISINI ',
        p2 = 'MURAH'
      const total = c.measureText(p1 + p2).width
      const sx = (w - total) / 2
      c.fillStyle = '#FFFFFF'
      c.fillText(p1, sx, 166)
      c.fillStyle = accent
      c.fillText(p2, sx + c.measureText(p1).width, 166)
      c.font = '700 28px Barlow'
      c.fillStyle = 'rgba(225,235,248,0.78)'
      c.textAlign = 'center'
      c.fillText('SLOT PROMOSI ARENA · HUBUNGI ADMIN', w / 2, 218)
    })
  }
  // SPACE AVAILABLE
  const accent = '#37BD6B'
  return paint(2048, 256, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, '#0B0F14')
    grad.addColorStop(0.5, '#111A22')
    grad.addColorStop(1, '#0B0F14')
    c.fillStyle = grad
    c.fillRect(0, 0, w, h)
    c.fillStyle = accent
    c.fillRect(0, 0, w, 14)
    c.fillRect(0, h - 14, w, 14)
    chevrons(c, 34, 48, 3, accent, 58, 160)
    chevrons(c, w - 242, 48, 3, accent, 58, 160)
    c.font = 'italic 900 144px Barlow'
    const p1 = 'SPACE ',
      p2 = 'AVAILABLE'
    const total = c.measureText(p1 + p2).width
    const sx = (w - total) / 2
    c.fillStyle = '#FEFFFF'
    c.fillText(p1, sx, 168)
    c.fillStyle = accent
    c.fillText(p2, sx + c.measureText(p1).width, 168)
    c.font = '700 28px Barlow'
    c.fillStyle = 'rgba(215,240,226,0.78)'
    c.textAlign = 'center'
    c.fillText('ADVERTISING BANNER · SIRKUIT PELABUHAN', w / 2, 218)
  })
}

function makeFlagTex(kind) {
  const isPromo = kind === 'IKLAN DISINI MURAH'
  const bg = isPromo ? '#F5B427' : '#37BD6B'
  const fg = '#0B0E14'
  const text = isPromo ? 'IKLAN DISINI MURAH' : 'SPACE AVAILABLE'
  return paint(160, 640, (c, w, h) => {
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    c.fillStyle = fg
    c.fillRect(0, 0, 14, h)
    c.fillRect(w - 14, 0, 14, h)
    c.save()
    c.rotate(-Math.PI / 2)
    c.fillStyle = fg
    c.font = isPromo ? 'italic 900 54px Barlow' : 'italic 900 62px Barlow'
    c.textAlign = 'left'
    c.fillText(text, -616, 102, 452)
    chevrons(c, -152, 26, 2, fg, 54, 108)
    c.restore()
  })
}

export function road(scene, asphalt, arena = 'A', opts = {}) {
  const lap = arenaLap(arena)
  const [map, normalMap, arm] = asphalt
  const envNorm = getEnvironmentNormals()
  const isNightCity = Boolean(opts.cityNight)
  const roadUniforms = { uWetness: { value: isNightCity ? 0.25 : 0 }, uTime: { value: 0 } }
  const mat = std(0x6c7079, {
    map,
    normalMap,
    roughnessMap: arm,
    aoMap: arm,
    aoMapIntensity: 0.78,
    normalScale: new T.Vector2(1.08, 1.08),
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.35,
  })
  // Weathered aggregate tarmac: cracks, tar seams, rubbered racing grooves, oil stains & dynamic rain puddles
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = roadUniforms.uWetness
    shader.uniforms.uTime = roadUniforms.uTime
    shader.vertexShader =
      'varying vec3 vRoadW;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRoadW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform float uWetness;\nuniform float uTime;\nvarying vec3 vRoadW;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      vec2 wp = vRoadW.xz;
      float region = texture2D(roughnessMap, vRoughnessMapUv * vec2(.36, .21)).g;
      float detail = texture2D(roughnessMap, vRoughnessMapUv * .85).g;
      float grainTonality = smoothstep(.32, .78, region * .62 + detail * .38);
      float uLane = abs(fract(vRoughnessMapUv.x / 2.1) - 0.5) * 2.0;
      float rubberGroove = exp(-pow((uLane - 0.34) * 3.8, 2.0)) * 0.16;
      float crackWave = abs(sin(wp.x * 1.35 + sin(wp.y * 1.15) * 1.7) * cos(wp.y * 1.28 - wp.x * 0.85));
      float crackLine = smoothstep(0.012, 0.002, crackWave) * smoothstep(0.54, 0.78, region);
      float oilPatch = smoothstep(0.72, 0.94, sin(wp.x * 0.21 + 1.3) * cos(wp.y * 0.19 - 0.7) * 0.5 + 0.5) * 0.10;
      float puddleNoise = sin(wp.x * 0.14 + wp.y * 0.09) * 0.42 + cos(wp.x * 0.29 - wp.y * 0.24) * 0.35 + (detail - 0.5) * 0.45;
      float puddleMask = smoothstep(0.55 - uWetness * 0.72, 0.72 - uWetness * 0.62, puddleNoise) * smoothstep(0.05, 0.35, uWetness);
      float damp = clamp(uWetness * 0.85 + puddleMask * 0.35, 0.0, 1.0);
      float dryRough = mix(.82, .96, grainTonality) * (.86 + .14 * roughnessFactor) - rubberGroove * 0.08 - oilPatch * 0.08;
      float wetRough = mix(mix(dryRough, 0.26, damp), 0.055, puddleMask);
      roughnessFactor = clamp(wetRough + crackLine * 0.08, 0.05, 0.98);
      diffuseColor.rgb *= (.76 + .20 * grainTonality) * (1.0 - rubberGroove - oilPatch) * mix(1.0, 0.58, damp * 0.75 + puddleMask * 0.25);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.045, 0.052), crackLine * 0.48);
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
        guardrails.bar(steel, V(x, 0.84, z), V(x, 2.86, z), 0.042)
        if (d % 16 === 0) lights.box(new T.Color(4, 1.25, 0.2), x, 2.89, z, 0.12, 0.16, 0.12)
      }
      if (d % 4 === 0 && d < 175) {
        const m = track(d, side * 3.26)
        marks.box(0xc4bdbc, m.x, 0.011, m.z, 0.08, 0.008, 1.18, m.yaw)
      }
    }
  }
  // Starting grid boxes & start/finish line checkers (+ NYC double-yellow avenue centerline markings for City Night)
  if (isNightCity) {
    for (let d = 18; d < lap - 18; d += 5) {
      const m = track(d, 0)
      marks.box(0xf5b427, m.x, 0.011, m.z, 0.14, 0.008, 2.2, m.yaw)
    }
    for (let c = -4; c <= 4; c++) {
      const cw = track(4.2, c * 1.05)
      marks.box(0xd8dde4, cw.x, 0.011, cw.z, 0.52, 0.009, 2.2, cw.yaw)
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

  marks.build(scene, std(0xffffff, { roughness: 0.72 }))
  curb.build(scene, std(0xffffff, { roughness: 0.56, normalMap: envNorm.curbNormal, normalScale: new T.Vector2(0.88, 0.88) }))
  walls.build(scene, std(0xffffff, { roughness: 0.78, normalMap: envNorm.concreteNormal, normalScale: new T.Vector2(0.76, 0.76) }), true)
  guardrails.build(
    scene,
    std(0xffffff, { roughness: 0.32, metalness: 0.78, normalMap: envNorm.metalNormal, normalScale: new T.Vector2(0.45, 0.45), envMapIntensity: 1.3 }),
    true,
  )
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
  // Alternating motorsport trackside barrier ads: SPACE AVAILABLE / IKLAN DISINI MURAH
  const ads = paint(2048, 154, (c, w, h) => {
    c.fillStyle = '#0B0E13'
    c.fillRect(0, 0, w / 2, h)
    c.fillStyle = '#121824'
    c.fillRect(w / 2, 0, w / 2, h)
    chevrons(c, 20, 26, 3, '#37BD6B', 44, 102)
    c.font = 'italic 900 94px Barlow'
    c.fillStyle = '#FEFFFF'
    c.textAlign = 'center'
    c.fillText('SPACE AVAILABLE', w * 0.30, 112, 760)
    chevrons(c, w / 2 + 20, 26, 3, '#F5B427', 44, 102)
    c.fillStyle = '#F5B427'
    c.fillText('IKLAN DISINI MURAH', w * 0.80, 112, 760)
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
  const aMat = std(0xffffff, { map: ads, side: T.DoubleSide, roughness: 0.58, metalness: 0.08 })
  for (const side of [-1, 1]) {
    for (const [x, lo, h, m, rep] of [
      [6.11, 0.86, 1.96, fMat, 0.17],
      [5.905, 0.10, 0.66, aMat, 11.0],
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
  return {
    roadMat: mat,
    setWetness(wet, now) {
      roadUniforms.uWetness.value = wet
      roadUniforms.uTime.value = now
      mat.envMapIntensity = 0.35 + wet * 1.15
    },
  }
}

export function signage(scene, layout, opts = {}) {
  const envNorm = getEnvironmentNormals()
  const batch = new Batch(),
    lamps = new Batch(),
    beams = new Batch(),
    start = [],
    arches = []

  const boardMats = {
    SKUTERRAN: std(0xffffff, {
      map: makeSponsorBoardTex('SKUTERRAN'),
      emissiveMap: null,
      emissive: 0x3b4240,
      roughness: 0.40,
      metalness: 0.16,
    }),
    'IKLAN DISINI MURAH': std(0xffffff, {
      map: makeSponsorBoardTex('IKLAN DISINI MURAH'),
      emissiveMap: null,
      emissive: 0x423a2c,
      roughness: 0.42,
      metalness: 0.15,
    }),
    'SPACE AVAILABLE': std(0xffffff, {
      map: makeSponsorBoardTex('SPACE AVAILABLE'),
      emissiveMap: null,
      emissive: 0x2f4038,
      roughness: 0.42,
      metalness: 0.15,
    }),
  }
  for (const m of Object.values(boardMats)) m.emissiveMap = m.map

  const flagMats = {
    'IKLAN DISINI MURAH': std(0xffffff, {
      map: makeFlagTex('IKLAN DISINI MURAH'),
      emissiveMap: null,
      emissive: 0x524834,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.95,
      roughness: 0.72,
    }),
    'SPACE AVAILABLE': std(0xffffff, {
      map: makeFlagTex('SPACE AVAILABLE'),
      emissiveMap: null,
      emissive: 0x385242,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.95,
      roughness: 0.72,
    }),
  }
  for (const m of Object.values(flagMats)) m.emissiveMap = m.map

  for (const { d, label } of layout.archSpecs) {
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
    // Overhead box-truss beam + refined multi-fin floodlight housing banks + overhead light shafts
    sign.box(ink, t.x, 5.51, t.z, 14.2, 1.88, 0.92, t.yaw)
    sign.box(0x232934, t.x, 6.58, t.z, 13.6, 0.22, 0.75, t.yaw)
    for (let lx = -5; lx <= 5; lx += 2.5) {
      const lp = track(d - 0.55, lx)
      sign.box(ink, lp.x, 6.86, lp.z, 0.62, 0.26, 0.32, t.yaw, -0.22)
      lamps.box(new T.Color(3.4, 3.1, 2.7), lp.x, 6.76, lp.z, 0.52, 0.14, 0.22, t.yaw, -0.22)
    }
    for (const lx of [-4.0, 0, 4.0]) {
      const gp = track(d - 1.15, lx)
      beams.unit('beam', 0xfff0d4, gp.x, 3.44, gp.z, 3.8, 6.65, 3.8, t.yaw, -0.16, 0)
    }
    const rimCol =
      label === 'IKLAN DISINI MURAH'
        ? new T.Color(0.96, 0.71, 0.15).multiplyScalar(2.1)
        : new T.Color(0.22, 0.74, 0.42).multiplyScalar(2.2)
    for (const y of [4.6, 6.44]) rim.box(rimCol, t.x, y, t.z, 14.2, 0.045, 0.98, t.yaw)

    const bMat = boardMats[label] || boardMats['SPACE AVAILABLE']
    // Textured front AND back faces so trackside/aerial cameras never see a blank black slab
    const front = track(d - 0.475)
    mesh(arch, new T.PlaneGeometry(13.96, 1.78), bMat, front.x, 5.52, front.z).rotation.y = t.yaw
    const back = track(d + 0.475)
    mesh(arch, new T.PlaneGeometry(13.96, 1.78), bMat, back.x, 5.52, back.z).rotation.y = t.yaw + Math.PI

    if (!d) {
      sign.box(ink, t.x, 4.04, t.z, 4.35, 0.96, 0.78, t.yaw)
      for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
        const a = track(-0.44, offset * 0.94)
        const hood = track(-0.56, offset * 0.94)
        sign.unit('round', 0x1e222b, a.x, 4.03, a.z, 0.78, 0.22, 0.78, t.yaw, Math.PI * 0.5)
        sign.unit('round', 0x11151d, hood.x, 4.03, hood.z, 0.84, 0.16, 0.84, t.yaw, Math.PI * 0.5)
        const signal = mesh(arch, new T.CircleGeometry(0.31, 36), basic(0x2c1314), a.x, 4.03, a.z - 0.02)
        signal.rotation.y = t.yaw
        start.push(signal)
      }
    }
    sign.build(arch, std(white, { roughness: 0.42, metalness: 0.58, normalMap: envNorm.metalNormal, normalScale: new T.Vector2(0.35, 0.35) }), true)
    rim.build(arch, basic(white))
  }

  // Strictly non-clipping trackside flags (IKLAN DISINI MURAH / SPACE AVAILABLE) + refined cobra-head LED poles & volumetric light shafts
  for (const st of layout.poleStations) {
    const { d, s, hasFlag, flagVariant, hasLamp } = st
    const t = track(d, 6.55 * s)
    if (hasFlag) {
      batch.bar(galvanized, V(t.x, 0, t.z), V(t.x, 6.1, t.z), 0.036)
      const v = track(d, 7.12 * s)
      const flagMesh = mesh(
        scene,
        new T.PlaneGeometry(1.14, 4.22, 6, 4),
        flagMats[flagVariant] || flagMats['SPACE AVAILABLE'],
        v.x,
        3.84,
        v.z,
      )
      flagMesh.rotation.set(0.035, t.yaw + s * 0.32, -0.05)
    }
    if (hasLamp) {
      const a = track(d, 6.95 * s),
        mid = track(d, 6.35 * s),
        b = track(d, 4.95 * s),
        bc = track(d, 4.52 * s)
      batch.box(0x1f252e, a.x, 0.04, a.z, 0.52, 0.08, 0.52, t.yaw)
      batch.box(0x2a303a, a.x, 0.25, a.z, 0.36, 0.5, 0.36, t.yaw)
      batch.bar(galvanized, V(a.x, 0.4, a.z), V(a.x, 7.45, a.z), 0.082)
      batch.bar(galvanized, V(a.x, 7.45, a.z), V(mid.x, 8.05, mid.z), 0.064)
      batch.bar(galvanized, V(mid.x, 8.05, mid.z), V(b.x, 8.16, b.z), 0.052)
      batch.box(0x222732, b.x, 8.14, b.z, 0.96, 0.14, 0.46, t.yaw)
      batch.box(0x141820, b.x, 8.23, b.z, 0.72, 0.06, 0.36, t.yaw)
      lamps.box(new T.Color(5, 4.5, 3.35), b.x, 8.06, b.z, 0.84, 0.06, 0.36, t.yaw)
      const coneCol = opts.cityNight ? (d % 32 === 0 ? 0xddefff : 0xffdf9e) : 0xffe4b4
      beams.unit('beam', coneCol, bc.x, 4.11, bc.z, 4.2, 7.9, 4.2, t.yaw, 0, -0.11 * s)
    }
  }
  batch.build(
    scene,
    std(0xffffff, { roughness: 0.34, metalness: 0.74, normalMap: envNorm.metalNormal, normalScale: new T.Vector2(0.4, 0.4) }),
    true,
  )
  const lampMesh = lamps.build(scene, basic(0xffffff))
  const beamMat = createVolumetricBeamMaterial({ color: 0xffffff, intensity: 0.22, softness: 1.25, vertexColors: true })
  const beamMesh = beams.list.length ? beams.build(scene, beamMat, false, false) : null
  if (beamMesh) beamMesh.renderOrder = 2
  return { signals: start, arches, lampMesh, beamMesh, beamMat, boardMats }
}

function addCoastalNature(scene, layout) {
  const windU = { uTime: { value: 0 }, uWind: { value: 1 } }
  const trunks = new Batch()
  const fronds = new Batch()
  const shrubs = new Batch()
  const rocks = new Batch()

  for (const [idx, palm] of layout.palms.entries()) {
    const { x: px, z: pz, height: h, leanX, leanZ } = palm
    // Sculpted concrete promenade planter ring with dark topsoil cap
    rocks.unit('oct', 0x525864, px, 0.22, pz, 1.68, 0.46, 1.68, idx * 0.4)
    rocks.unit('oct', 0x342c24, px, 0.42, pz, 1.44, 0.08, 1.44, idx * 0.4)
    let cx = px,
      cy = 0.4,
      cz = pz
    const segs = 6
    for (let s = 0; s < segs; s++) {
      const t1 = (s + 1) / segs
      const nx = px + leanX * t1 * t1
      const ny = 0.4 + h * t1
      const nz = pz + leanZ * t1 * t1
      const rad = 0.21 * (1 - t1 * 0.44)
      trunks.bar(s % 2 ? 0x675544 : 0x574638, V(cx, cy, cz), V(nx, ny, nz), rad)
      cx = nx
      cy = ny
      cz = nz
    }
    // Crownshaft + coconut cluster + 9 naturally arched wind-swaying fronds (max radius 2.3m -> 100% clear of track fence!)
    trunks.unit('round', 0x456338, cx, cy - 0.12, cz, 0.34, 0.55, 0.34)
    for (let c = 0; c < 3; c++) {
      const ca = c * 2.1 + idx
      trunks.unit('round', 0x5b4428, cx + Math.cos(ca) * 0.18, cy - 0.22, cz + Math.sin(ca) * 0.18, 0.16, 0.18, 0.16)
    }
    for (let f = 0; f < 9; f++) {
      const ang = (f / 9) * Math.PI * 2 + idx * 0.8
      const fLen = 2.05 + (f % 3) * 0.18
      const lift = f % 3 === 0 ? 0.62 : 0.42
      const mx = cx + Math.cos(ang) * fLen * 0.56
      const my = cy + lift
      const mz = cz + Math.sin(ang) * fLen * 0.56
      const ex = cx + Math.cos(ang) * fLen
      const ey = cy - 0.46 - (f % 2) * 0.16
      const ez = cz + Math.sin(ang) * fLen
      const leafCol = f % 3 === 0 ? 0x2b5b30 : f % 3 === 1 ? 0x386d37 : 0x447c3e
      fronds.bar(leafCol, V(cx, cy, cz), V(mx, my, mz), 0.18, true)
      fronds.bar(leafCol, V(mx, my, mz), V(ex, ey, ez), 0.13, true)
    }
    // Lush layered tropical shrubs in planter
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + idx * 0.7
      shrubs.unit(
        'oct',
        k % 2 ? 0x2c5930 : 0x3d703b,
        px + Math.cos(a) * 0.46,
        0.58,
        pz + Math.sin(a) * 0.46,
        0.64,
        0.48,
        0.64,
        a,
      )
    }
  }

  // Coastal seawall granite riprap breakwater boulders (strictly outside seawall & piers!)
  for (const b of layout.boulders) {
    rocks.unit(
      'oct',
      b.dark ? 0x444952 : 0x565c66,
      b.x,
      -1.08,
      b.z,
      b.sz * 1.25,
      b.sz * 0.85,
      b.sz * 1.35,
      b.yaw,
    )
  }

  if (trunks.list.length) trunks.build(scene, std(0xffffff, { roughness: 0.9, metalness: 0.02 }), true, true)
  const foliageMat = std(0xffffff, { roughness: 0.70, metalness: 0.02, side: T.DoubleSide })
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windU.uTime
    shader.uniforms.uWind = windU.uWind
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayH = clamp((position.y - 3.2) * 0.20, 0.0, 1.0);
        float gust = sin(uTime * 1.85 + position.x * 0.12 + position.z * 0.11) * 0.14 * uWind;
        float flutter = cos(uTime * 4.2 + position.x * 0.5 - position.z * 0.4) * 0.04 * uWind;
        transformed.x += (gust + flutter) * swayH;
        transformed.z += (gust * 0.7 - flutter) * swayH;`,
      )
  }
  if (fronds.list.length) fronds.build(scene, foliageMat, true, true)
  if (shrubs.list.length) shrubs.build(scene, std(0xffffff, { roughness: 0.84, metalness: 0.0 }), true, true)
  if (rocks.list.length) rocks.build(scene, std(0xffffff, { roughness: 0.88, metalness: 0.04 }), false, true)

  // Floating animated harbor channel buoys + blinking maritime beacons (validated open water!)
  const buoys = []
  const buoyGeo = new T.CylinderGeometry(0.42, 0.70, 1.65, 10)
  const beaconGeo = new T.SphereGeometry(0.18, 10, 8)
  for (const [i, b] of layout.buoys.entries()) {
    const g = new T.Group()
    g.position.set(b.x, -1.1, b.z)
    mesh(g, buoyGeo, std(b.red ? 0xb83024 : 0x24824a, { roughness: 0.45, metalness: 0.35 }), 0, 0.55, 0)
    const ledMat = basic(b.red ? new T.Color(5, 0.35, 0.2) : new T.Color(0.3, 5, 1.4))
    mesh(g, beaconGeo, ledMat, 0, 1.65, 0)
    scene.add(g)
    buoys.push({ g, ledMat, phase: i * 1.4, red: b.red })
  }

  // Gliding coastal seabirds circling gracefully high above the harbor cranes
  const birds = []
  const wingGeo = new T.BoxGeometry(0.65, 0.04, 0.22)
  const birdMat = std(0xeef2f6, { roughness: 0.65 })
  for (let i = 0; i < 8; i++) {
    const g = new T.Group()
    const lw = mesh(g, wingGeo, birdMat, -0.32, 0, 0)
    const rw = mesh(g, wingGeo, birdMat, 0.32, 0, 0)
    scene.add(g)
    birds.push({
      g,
      lw,
      rw,
      cx: -14 + (i % 3) * 38,
      cz: -45 + i * 18,
      r: 24 + (i % 4) * 11,
      y: 28 + (i % 3) * 7,
      spd: 0.24 + (i % 3) * 0.05,
      ph: i * 0.9,
    })
  }

  return {
    update(now, wind = 1) {
      windU.uTime.value = now
      windU.uWind.value = wind
      for (const b of buoys) {
        b.g.position.y = -1.1 + Math.sin(now * 1.6 + b.phase) * 0.14
        b.g.rotation.z = Math.sin(now * 1.3 + b.phase) * 0.11
        b.g.rotation.x = Math.cos(now * 1.1 + b.phase) * 0.08
        const pulse = Math.sin(now * 3.2 + b.phase) > 0.35 ? 1 : 0.12
        b.ledMat.color.setRGB(
          (b.red ? 5.0 : 0.3) * pulse,
          (b.red ? 0.35 : 5.0) * pulse,
          (b.red ? 0.2 : 1.4) * pulse,
        )
      }
      for (const bird of birds) {
        const a = now * bird.spd + bird.ph
        const x = bird.cx + Math.cos(a) * bird.r
        const z = bird.cz + Math.sin(a) * bird.r
        bird.g.position.set(x, bird.y + Math.sin(a * 2.1) * 1.4, z)
        bird.g.rotation.y = -a
        const flap = Math.sin(now * 5.8 + bird.ph * 2) * 0.38
        bird.lw.rotation.z = flap
        bird.rw.rotation.z = -flap
      }
    },
  }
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

function quaySlabTexture() {
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = '#484e59'
    c.fillRect(0, 0, w, h)
    // Weathered poured concrete slab expansion joints + tire/salt aggregate noise
    for (let i = 0; i < 4200; i++) {
      const x = (i * 197) % w,
        y = (i * 353) % h
      const v = 64 + ((i * 29) % 24)
      c.fillStyle = `rgb(${v},${v + 3},${v + 7})`
      c.fillRect(x, y, 2, 2)
    }
    c.strokeStyle = 'rgba(20,24,30,0.45)'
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
    c.strokeStyle = 'rgba(130,138,150,0.16)'
    c.lineWidth = 2
    for (let k = 0; k < 4; k++) {
      const p = (k * w) / 4 + 3
      c.beginPath()
      c.moveTo(p, 0)
      c.lineTo(p, h)
      c.stroke()
    }
  })
}

// Local-to-world point helper using Three.js Y-yaw rotation
function localPt(cx, cz, rot, u, y, v, scale = 1) {
  const cs = Math.cos(rot),
    sn = Math.sin(rot)
  return V(cx + (u * cs + v * sn) * scale, y * scale, cz + (v * cs - u * sn) * scale)
}

export function addGrandstand(gs, buildings, far, farMetal, lights, scene, boardMats) {
  const { x, z, rot, tiers = 6, faceSouth, faceEast, banner } = gs
  // Local frame where +X is the FRONT (facing the track) and Z is length
  let yaw = rot
  let len = gs.hd * 2 - 1.0
  let dep = gs.hw * 2 - 0.8
  if (faceSouth) {
    // Rotate so local +X faces +Z (South into north hairpin)
    yaw = rot - Math.PI / 2
    len = gs.hw * 2 - 1.0
    dep = gs.hd * 2 - 0.8
  } else if (faceEast) {
    yaw = rot
  } else {
    // Default faces WEST (-X toward main straight)
    yaw = rot + Math.PI
  }
  const boxL = (batch, u, y, v, w, h, d, col, rx = 0, rz = 0) => {
    const p = localPt(x, z, yaw, u, y, v)
    batch.box(col, p.x, p.y, p.z, w, h, d, yaw, rx, rz)
  }

  // Ground concrete concourse plinth (embedded cleanly to y=-0.06 so zero hairline gap!) + rear masonry wall
  boxL(buildings, -0.4, 0.37, 0, dep - 0.4, 0.86, len, 0x454b57)
  boxL(buildings, -dep * 0.46, 3.6, 0, 0.55, 6.6, len, 0x363c48)
  for (const s of [-1, 1]) {
    boxL(buildings, -0.4, 2.7, s * (len * 0.49), dep - 0.6, 4.6, 0.45, 0x3e4552)
  }
  // Stepped concrete seating tiers + alternating modern stadium seats + safety aisle stairs
  const seatCols = [0x222936, 0xd8dfe6, 0x267e4a, 0x222936, 0x2a3342, 0xd59d28]
  for (let t = 0; t < tiers; t++) {
    const f = t / Math.max(1, tiers - 1)
    const u = dep * 0.36 - f * (dep * 0.72)
    const y = 1.05 + t * 0.66
    boxL(buildings, u, y - 0.18, 0, dep * 0.16 + 0.15, 0.46, len - 0.8, 0x565d6a)
    boxL(far, u + 0.12, y + 0.22, 0, 0.48, 0.34, len - 1.4, seatCols[t % seatCols.length])
  }
  // Bright yellow aisle stairways aligned precisely to seating terrace slope
  const stairSlope = -Math.atan2((tiers - 1) * 0.66, dep * 0.72)
  for (const stV of [-len * 0.26, 0, len * 0.26]) {
    boxL(far, 0, 1.08 + (tiers - 1) * 0.33, stV, Math.hypot(dep * 0.74, (tiers - 1) * 0.66), 0.16, 1.15, 0xd4a62a, 0, stairSlope)
  }
  // Front safety railing
  boxL(farMetal, dep * 0.44, 1.45, 0, 0.08, 0.9, len - 0.6, galvanized)

  // Sweeping cantilevered steel truss roof canopy + structural back steel columns + stadium floodlights
  const roofH = 2.6 + tiers * 0.68 + 1.5
  const colCount = Math.max(4, Math.round(len / 7.2))
  for (let i = 0; i < colCount; i++) {
    const v = -len * 0.46 + (i / (colCount - 1)) * (len * 0.92)
    const pBot = localPt(x, z, yaw, -dep * 0.46, 0.6, v)
    const pTop = localPt(x, z, yaw, -dep * 0.46, roofH + 0.4, v)
    const pFront = localPt(x, z, yaw, dep * 0.44, roofH + 1.25, v)
    farMetal.bar(0x28303d, pBot, pTop, 0.22, true)
    farMetal.bar(galvanized, pTop, pFront, 0.16, true)
    farMetal.bar(0x98a4b2, localPt(x, z, yaw, -dep * 0.46, roofH - 1.2, v), localPt(x, z, yaw, dep * 0.15, roofH + 0.95, v), 0.11, true)
  }
  // Angled roof deck + dark front fascia + stadium LED floodlight strip
  boxL(far, -0.05, roofH + 0.88, 0, dep + 0.6, 0.24, len + 0.6, 0xd8dde4, 0, 0.11)
  boxL(buildings, dep * 0.47, roofH + 1.15, 0, 0.22, 0.72, len + 0.6, 0x161b24)
  for (let i = 0; i < colCount; i++) {
    const v = -len * 0.42 + (i / (colCount - 1)) * (len * 0.84)
    boxL(lights, dep * 0.45, roofH + 0.65, v, 0.26, 0.14, 0.85, new T.Color(3.6, 3.3, 2.8))
  }
  // Crisp sponsor banner mounted flush along the front canopy fascia!
  const bMat = boardMats[banner] || boardMats['SPACE AVAILABLE']
  const bp = localPt(x, z, yaw, dep * 0.495, roofH + 1.15, 0)
  const bPlane = mesh(scene, new T.PlaneGeometry(Math.min(len * 0.82, 22), 0.66), bMat, bp.x, bp.y, bp.z)
  bPlane.rotation.y = yaw + Math.PI / 2
}

export function addPitComplex(pit, buildings, cargo, farMetal, glass, lights, scene, boardMats) {
  const { x, z, bays = 8 } = pit
  const length = pit.hd * 2 - 1.0 // 48m
  const coreW = 8.4
  // Ground floor structural masonry pit hall + upper VIP Paddock Club + aerodynamic cantilevered overhang
  buildings.box(0x4c5360, x + 0.4, 2.9, z, coreW, 5.8, length)
  buildings.box(0x232934, x + 0.2, 6.85, z, coreW + 0.8, 2.2, length + 0.4)
  buildings.box(0xdbe0e6, x - 0.35, 8.2, z, coreW + 2.4, 0.36, length + 1.4, 0, 0, 0.045)
  // Dark metallic fascia along canopy front edge
  buildings.box(0x161b24, x - 5.1, 8.12, z, 0.22, 0.86, length + 1.4)
  // Rooftop mechanical HVAC chillers, cooling fans & satellite communications array
  for (let u = -18; u <= 18; u += 12) {
    farMetal.box(galvanized, x + 1.8, 8.65, z + u, 1.8, 0.72, 2.4)
    farMetal.box(0x2d3440, x + 1.8, 9.05, z + u, 1.4, 0.14, 1.8)
  }
  const bayPitch = (length - 3) / bays
  for (let i = 0; i < bays; i++) {
    const bz = z - (length - 3) * 0.5 + (i + 0.5) * bayPitch
    // Concrete bay dividing pilasters + recessed ribbed dark garage doors + warm LED ceiling strips
    buildings.box(0x636b78, x - 3.85, 2.0, bz - bayPitch * 0.5, 0.34, 4.0, 0.36)
    cargo.box(0x222633, x - 3.80, 1.82, bz, 0.12, 3.62, bayPitch - 0.58)
    // Glazed Paddock Club VIP lounge windows with vertical aluminum mullions
    glass.box(0x1a354d, x - 4.22, 6.82, bz, 0.10, 1.62, bayPitch - 0.34)
    farMetal.box(0x161b24, x - 4.25, 6.82, bz - bayPitch * 0.5, 0.14, 1.82, 0.14)
    // Interior bay work light & vibrant yellow safety lintel beam
    lights.box(new T.Color(2.5, 2.05, 1.25), x - 3.96, 3.66, bz, 0.12, 0.08, bayPitch - 0.9)
    buildings.box(0xf5b427, x - 3.98, 4.06, bz, 0.24, 0.24, bayPitch)
    // Canopy support truss diagonal struts
    farMetal.bar(galvanized, V(x - 3.8, 5.8, bz - bayPitch * 0.5), V(x - 5.0, 7.9, bz - bayPitch * 0.5), 0.085, true)
  }
  // Twin crisp sponsor fascia banners on the Pit Building roof overhang (facing track!)
  for (const [offZ, kind] of [
    [-11.5, 'SPACE AVAILABLE'],
    [11.5, 'IKLAN DISINI MURAH'],
  ]) {
    const p = mesh(scene, new T.PlaneGeometry(18.5, 0.78), boardMats[kind], x - 5.24, 8.12, z + offZ)
    p.rotation.y = -Math.PI / 2
  }
}

export function addRaceControlTower(rc, buildings, far, farMetal, glass, lights) {
  const { x, z } = rc
  // Architectural tapered concrete core + stair glazing + cantilevered 360-deg panoramic control room!
  buildings.box(0x4b5360, x, 6.4, z, 6.2, 12.8, 7.2)
  buildings.box(0x363d49, x - 2.6, 6.4, z, 1.4, 12.8, 7.8)
  // Vertical smoked glass stairwell ribbon facing track
  glass.box(0x1b364f, x - 3.32, 6.2, z, 0.12, 10.6, 2.4)
  // Mid-level steward balcony & safety handrail
  buildings.box(0x2a313e, x, 12.6, z, 8.4, 0.55, 9.4)
  farMetal.box(galvanized, x - 4.1, 13.35, z, 0.08, 0.95, 9.2)
  farMetal.box(galvanized, x + 4.1, 13.35, z, 0.08, 0.95, 9.2)
  // Cantilevered panoramic raked glass Race Control Room (y = 13.0..16.8m)
  buildings.box(0x1e2430, x, 13.4, z, 7.6, 1.1, 8.6)
  glass.box(0x1b3d59, x, 15.25, z, 7.9, 2.55, 8.9)
  // Warm illuminated control room interior ceiling strip visible behind glass
  lights.box(new T.Color(2.4, 2.1, 1.45), x - 3.7, 16.2, z, 0.3, 0.18, 7.6)
  // Corner mullions around panoramic glazing
  for (const sx of [-3.98, 0, 3.98]) {
    for (const sz of [-4.48, 0, 4.48]) {
      if (sx === 0 && sz === 0) continue
      farMetal.box(0x151a24, x + sx, 15.25, z + sz, 0.18, 2.7, 0.18)
    }
  }
  // Overhanging aerodynamic cantilevered roof + rooftop broadcast communications mast + red aviation beacon
  buildings.box(0xd8dde4, x - 0.3, 16.95, z, 9.4, 0.45, 10.4)
  far.box(0x262d3a, x + 1.0, 17.65, z, 3.6, 1.05, 4.4) // rooftop equipment housing
  farMetal.bar(galvanized, V(x + 1.0, 18.1, z), V(x + 1.0, 25.5, z), 0.16)
  farMetal.box(0xd5dbe2, x - 1.4, 18.5, z - 2.0, 1.2, 0.18, 1.2, 0, 0.5, 0.2) // microwave dish
  lights.box(new T.Color(4.5, 0.12, 0.08), x + 1.0, 25.7, z, 0.44, 0.44, 0.44)
  // Vertical digital Race Timing Pylon on north-west corner facing main straight
  buildings.box(0x12161f, x - 3.6, 6.8, z - 4.4, 1.2, 11.4, 1.2)
  for (let k = 0; k < 7; k++) {
    lights.box(
      k === 0 ? new T.Color(0.3, 2.8, 1.2) : new T.Color(2.4, 2.1, 1.5),
      x - 4.22,
      2.6 + k * 1.35,
      z - 4.4,
      0.08,
      0.52,
      0.86,
    )
  }
}

function addPavilionsAndTrucks(pavilions, buildings, far, farMetal, glass, lights) {
  for (const p of pavilions) {
    const { x, z, rot, kind } = p
    if (kind === 'pavilion') {
      const w = p.hw * 2 - 0.8,
        d = p.hd * 2 - 0.8
      // Concrete hospitality deck + dark steel frame + glass lounge wall + bright white peaked tensile roof!
      buildings.box(0x4a515d, x, 0.2, z, w, 0.4, d, rot)
      glass.box(0x1d3b54, x, 1.9, z, w - 0.8, 3.0, d - 0.8, rot)
      lights.box(new T.Color(2.2, 1.85, 1.2), x, 3.2, z, w - 1.6, 0.12, d - 1.6, rot)
      for (const sx of [-w * 0.46, w * 0.46])
        for (const sz of [-d * 0.46, d * 0.46]) {
          const c = localPt(x, z, rot, sx, 0, sz)
          farMetal.bar(0x252c38, V(c.x, 0.3, c.z), V(c.x, 3.65, c.z), 0.14, true)
        }
      // Crisp white pitched architectural membrane canopy
      far.box(0xeaeef2, x, 3.85, z, w + 0.4, 0.28, d + 0.4, rot)
      far.unit('wedge', 0xf3f6f8, x, 4.65, z, w * 0.92, 1.45, d * 0.92, rot)
    } else if (kind === 'ob-truck') {
      // Broadcast TV Outside-Broadcast (OB) semi-trailer + cab + rooftop dual satellite uplink dishes
      const boxL = (batch, u, y, v, w, h, d, col, rx = 0, rz = 0) => {
        const pt = localPt(x, z, rot, u, y, v)
        batch.box(col, pt.x, pt.y, pt.z, w, h, d, rot, rx, rz)
      }
      boxL(far, 0, 2.25, -0.8, 2.6, 3.1, 10.6, 0xe2e6ec)
      boxL(far, 0, 2.25, -0.8, 2.66, 0.45, 10.65, 0x267e4a) // green broadcast stripe
      boxL(far, 0, 1.95, 5.75, 2.45, 2.6, 2.3, 0x283242) // tractor cab
      boxL(glass, 0, 2.35, 6.92, 2.2, 0.95, 0.1, 0x162b3e) // windshield
      for (const wz of [-4.6, -3.2, 4.4, 6.2])
        for (const wx of [-1.22, 1.22]) boxL(farMetal, wx, 0.52, wz, 0.34, 0.96, 0.96, 0x1a1e26)
      // Twin parabolic broadcast satellite dishes on roof
      for (const dz of [-3.5, 1.8]) {
        const base = localPt(x, z, rot, 0, 3.8, dz)
        farMetal.bar(galvanized, V(base.x, 3.8, base.z), V(base.x, 4.75, base.z), 0.1)
        far.unit('round', 0xf0f3f6, base.x, 5.05, base.z, 1.55, 0.24, 1.55, rot, 0.52)
      }
    } else if (kind === 'marshal') {
      // Trackside Medical & Race Marshal Command Cabin
      buildings.box(0xe6eaef, x, 1.65, z, 5.8, 3.3, 7.2, rot)
      far.box(0xc83228, x, 2.85, z, 5.9, 0.42, 7.3, rot) // medical red stripe
      far.box(0x28303d, x, 3.45, z, 6.6, 0.28, 8.0, rot)
      glass.box(0x1b3750, x, 1.75, z, 5.9, 1.15, 3.2, rot)
      lights.box(new T.Color(4.0, 0.35, 0.25), x, 3.78, z, 0.42, 0.28, 0.42, rot)
    }
  }
}

function addShip(s, far, farMetal, cargo, glass, lights) {
  const { x, z, rot, hull, accent } = s
  const boxL = (batch, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.box(col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  const unitL = (batch, kind, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.unit(kind, col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  const hullLen = s.hd * 2 - 22 // parallel midbody + 22m flared bow
  const midZ = 5
  const bowZ = midZ - hullLen * 0.5 - 11
  const sternZ = midZ + hullLen * 0.5

  // Main parallel midbody hull + flared raked bow + red anti-fouling boot-top + white deck coaming
  boxL(far, 0, 1.5, midZ, 16.8, 5.2, hullLen, hull)
  unitL(far, 'bow', 0, 1.5, bowZ, 16.6, 5.2, 22, hull)
  boxL(far, 0, -0.5, midZ, 17.1, 1.8, hullLen + 0.2, accent)
  unitL(far, 'bow', 0, -0.5, bowZ + 0.2, 16.8, 1.8, 21.8, accent)
  boxL(far, 0, 4.25, midZ, 17.2, 0.36, hullLen + 0.4, 0xdce0e5)

  // Terraced 5-deck white accommodation bridge house aft + cantilevered bridge wings + funnel + radar mast
  const bridgeZ = sternZ - 8
  boxL(far, 0, 6.4, bridgeZ, 14.5, 4.6, 11.2, 0xeeedea)
  boxL(far, 0, 9.9, bridgeZ, 13.4, 2.7, 9.4, 0xf4f4f1)
  boxL(far, 0, 12.5, bridgeZ - 0.5, 18.2, 1.8, 4.6, 0xf7f7f5) // bridge wings
  boxL(glass, 0, 12.6, bridgeZ - 2.9, 16.0, 0.95, 0.25, 0x132638) // navigation bridge windows
  boxL(far, 0, 12.1, bridgeZ + 3.8, 3.8, 4.4, 4.5, accent) // funnel
  boxL(far, 0, 14.6, bridgeZ + 3.8, 4.0, 1.0, 4.7, 0x181c24)
  const mastA = localPt(x, z, rot, 0, 13.4, bridgeZ - 0.5)
  const mastB = localPt(x, z, rot, 0, 21.4, bridgeZ - 0.5)
  farMetal.bar(galvanized, mastA, mastB, 0.16)
  lights.box(new T.Color(3.5, 3.5, 3.2), mastB.x, mastB.y + 0.2, mastB.z, 0.42, 0.42, 0.42)

  // Stacked deck corrugated container bays strictly ahead of the aft bridge house
  const bayCols = [0xad4f34, 0x26588a, 0x1b6475, 0xc77728, 0xd8dfe6]
  const bayCount = Math.max(4, Math.floor((hullLen - 18) / 7.4))
  for (let i = 0; i < bayCount; i++) {
    const vz = midZ - hullLen * 0.42 + i * 7.3
    if (vz > bridgeZ - 8.5) break
    for (const [ri, row] of [-4.2, 0, 4.2].entries()) {
      const tiers = (i + ri) % 3 === 0 ? 2 : 1
      for (let t = 0; t < tiers; t++) {
        boxL(cargo, row, 5.4 + t * 2.55, vz, 3.3, 2.5, 6.8, bayCols[(i * 3 + ri + t) % bayCols.length])
      }
    }
  }
}

function addTugboat(tug, far, farMetal, glass, lights) {
  const { x, z, rot } = tug
  const boxL = (batch, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.box(col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  const unitL = (batch, kind, u, y, v, w, h, d, col) => {
    const pt = localPt(x, z, rot, u, y, v)
    batch.unit(kind, col, pt.x, pt.y, pt.z, w, h, d, rot)
  }
  // Sturdy navy/orange harbor tugboat hull + rubber tire fenders + panoramic wheelhouse + twin funnels
  boxL(far, 0, 0.2, 1.2, 5.6, 2.2, 10.6, 0x1d2b3b)
  unitL(far, 'bow', 0, 0.2, -5.8, 5.5, 2.2, 3.8, 0x1d2b3b)
  boxL(far, 0, 1.4, 1.0, 5.8, 0.35, 11.0, 0xd44b24) // orange sheer strake
  // Black cylindrical bow & side rubber fenders
  for (const fv of [-3.2, 0.2, 3.6])
    for (const fu of [-2.9, 2.9]) boxL(farMetal, fu, 0.65, fv, 0.36, 0.9, 1.1, 0x181c24)
  // White deckhouse + panoramic bridge + twin red exhaust funnels + mast
  boxL(far, 0, 2.55, 0.4, 4.1, 2.1, 5.6, 0xf2f4f6)
  boxL(far, 0, 4.3, 0.0, 3.2, 1.65, 3.4, 0xf7f8fa)
  boxL(glass, 0, 4.45, -1.72, 2.8, 0.82, 0.12, 0x142c40)
  for (const fu of [-0.95, 0.95]) boxL(far, fu, 4.2, 2.2, 0.68, 2.2, 0.72, 0xc83a24)
  const ma = localPt(x, z, rot, 0, 5.1, 0.0)
  const mb = localPt(x, z, rot, 0, 8.6, 0.0)
  farMetal.bar(galvanized, ma, mb, 0.09)
  lights.box(new T.Color(4.0, 3.8, 2.8), mb.x, mb.y + 0.15, mb.z, 0.28, 0.28, 0.28)
}

function addLighthouse(lm, scene, buildings, far, farMetal, glass, lights) {
  const { x, z } = lm
  // Heavy octagonal masonry base + alternating red/white coastal maritime lighthouse shaft + gallery + lantern!
  buildings.unit('oct', 0x525864, x, 1.2, z, 7.6, 2.5, 7.6)
  const segs = 6
  for (let i = 0; i < segs; i++) {
    const f0 = i / segs
    const dia = 5.4 * (1 - f0 * 0.34)
    const y = 2.4 + i * 3.2 + 1.6
    far.unit('oct', i % 2 === 0 ? 0xeef1f5 : 0xc63526, x, y, z, dia, 3.22, dia)
  }
  const topY = 2.4 + segs * 3.2
  // Cantilevered watch gallery deck + open perimeter handrail + glass Fresnel lantern room + red cupola dome
  buildings.unit('oct', 0x2a313e, x, topY + 0.35, z, 5.2, 0.72, 5.2)
  for (let r = 0; r < 8; r++) {
    const a = (r / 8) * Math.PI * 2 + Math.PI / 8
    const b = ((r + 1) / 8) * Math.PI * 2 + Math.PI / 8
    const rx1 = x + Math.cos(a) * 2.35,
      rz1 = z + Math.sin(a) * 2.35
    const rx2 = x + Math.cos(b) * 2.35,
      rz2 = z + Math.sin(b) * 2.35
    farMetal.bar(galvanized, V(rx1, topY + 0.68, rz1), V(rx1, topY + 1.55, rz1), 0.06)
    farMetal.bar(galvanized, V(rx1, topY + 1.52, rz1), V(rx2, topY + 1.52, rz2), 0.055)
  }
  glass.unit('round', 0x264b68, x, topY + 2.25, z, 3.1, 2.4, 3.1)
  lights.unit('round', new T.Color(4.8, 4.2, 2.6), x, topY + 2.25, z, 1.35, 1.35, 1.35)
  far.unit('oct', 0xc63526, x, topY + 3.9, z, 3.4, 1.2, 3.4)
  farMetal.bar(galvanized, V(x, topY + 4.4, z), V(x, topY + 7.2, z), 0.1)

  // Rotating volumetric lighthouse beacon beam (Fresnel edge fade)
  const beaconGroup = new T.Group()
  beaconGroup.position.set(x, topY + 2.25, z)
  const coneGeo = new T.CylinderGeometry(0.32, 4.4, 54, 20, 1, true)
  coneGeo.rotateZ(-Math.PI / 2)
  coneGeo.translate(27, 0, 0)
  const beamMat = createVolumetricBeamMaterial({ color: 0xffe9a8, intensity: 0.22, softness: 1.45, vertexColors: false })
  mesh(beaconGroup, coneGeo, beamMat)
  const cone2 = mesh(beaconGroup, coneGeo, beamMat)
  cone2.rotation.y = Math.PI
  scene.add(beaconGroup)
  return { beaconGroup, beamMat }
}

function port(scene, concrete, metal, layout, boardMats) {
  const far = new Batch(),
    farMetal = new Batch(),
    lights = new Batch(),
    beams = new Batch(),
    cargo = new Batch(),
    buildings = new Batch(),
    glass = new Batch(),
    skyline = new Batch()
  const envNorm = getEnvironmentNormals()
  const facade = facadeMaps(1421, false)
  const wave = waterNormal()
  wave.repeat.set(64, 64)
  const wave2 = waterNormal()
  wave2.repeat.set(42, 42)
  const quayTex = quaySlabTexture()
  quayTex.anisotropy = 8
  quayTex.repeat.set(0.06, 0.06)

  const waterMat = new T.MeshPhysicalMaterial({
    color: 0x16394c,
    metalness: 0.28,
    roughness: 0.12,
    clearcoat: 0.96,
    clearcoatRoughness: 0.08,
    normalMap: wave,
    normalScale: new T.Vector2(0.56, 0.56),
    bumpMap: wave2,
    bumpScale: 0.06,
    envMapIntensity: 1.9,
  })
  const water = mesh(scene, new T.PlaneGeometry(1600, 1600), waterMat, 0, -1.4, 0)
  water.rotation.x = -Math.PI / 2

  // 1. Custom Extruded Reinforced-Concrete Harbor Peninsula Deck (hugging the 550m circuit cleanly!)
  const penShape = new T.Shape()
  layout.peninsulaPoly.forEach(([px, pz], idx) => {
    if (idx === 0) penShape.moveTo(px, -pz)
    else penShape.lineTo(px, -pz)
  })
  penShape.closePath()
  const penGeo = new T.ExtrudeGeometry(penShape, { depth: 1.70, bevelEnabled: false })
  penGeo.rotateX(-Math.PI / 2)
  penGeo.translate(0, -1.72, 0) // Top surface sits cleanly at y = -0.02 (0 z-fight with y = 0 track!)
  const penMesh = mesh(
    scene,
    penGeo,
    std(0x88909c, {
      map: quayTex,
      normalMap: envNorm.quayNormal,
      normalScale: new T.Vector2(0.84, 0.84),
      roughness: 0.84,
      metalness: 0.05,
      envMapIntensity: 0.72,
    }),
  )
  penMesh.receiveShadow = true

  // Perimeter concrete quay coping seawall + mooring bollards + marine fenders along EVERY peninsula edge
  for (let i = 0; i < layout.peninsulaPoly.length; i++) {
    const [ax, az] = layout.peninsulaPoly[i]
    const [bx, bz] = layout.peninsulaPoly[(i + 1) % layout.peninsulaPoly.length]
    const dx = bx - ax,
      dz = bz - az
    const segLen = Math.hypot(dx, dz)
    const yaw = Math.atan2(dx, dz)
    const mx = (ax + bx) * 0.5,
      mz = (az + bz) * 0.5
    // Raised concrete seawall coping curb (top at y=+0.18m, strictly along outer quay perimeter)
    buildings.box(0x5c6370, mx, -0.42, mz, 0.92, 1.24, segLen + 0.35, yaw)
    // Yellow-black harbor quay edge safety stripe
    far.box(0xd9a724, mx, 0.21, mz, 0.34, 0.03, segLen, yaw)
    // Periodic mooring bollards & dark rubber marine fenders along deep-water berth walls
    const count = Math.max(1, Math.floor(segLen / 18))
    const isWestQuay = Math.abs(ax - -42) < 1 && Math.abs(bx - -42) < 1
    for (let k = 1; k <= count; k++) {
      const t = k / (count + 1)
      const px = ax + dx * t,
        pz = az + dz * t
      far.box(0x232832, px, 0.42, pz, 0.36, 0.46, 0.36, yaw)
      far.box(0x232832, px, 0.66, pz, 0.54, 0.14, 0.26, yaw)
      if (isWestQuay) {
        far.box(0x1f242e, px - 0.56, -0.75, pz, 0.38, 0.72, 3.4, yaw)
      }
    }
  }

  // Attached Concrete Deep-Water Finger Piers (top stepped 3cm below main deck at y=-0.05 to guarantee ZERO z-fighting!)
  for (const pier of layout.fingerPiers) {
    const isMarina = pier.id === 'pier-marina'
    buildings.box(
      isMarina ? 0x5c4b3b : 0x434955,
      pier.x,
      -0.90,
      pier.z,
      pier.hw * 2,
      1.70,
      pier.hd * 2,
      pier.rot,
    )
    // Yellow safety quay coping on East & NE industrial cargo piers
    if (!isMarina && pier.id !== 'causeway-lighthouse') {
      far.box(0xd9a724, pier.x + pier.hw - 0.3, -0.02, pier.z, 0.34, 0.04, pier.hd * 2 - 0.4, pier.rot)
      // Marine rubber fenders along ship-facing East Pier wall
      if (pier.id === 'pier-east') {
        for (let fz = pier.z - pier.hd + 8; fz <= pier.z + pier.hd - 8; fz += 14) {
          far.box(0x1f242e, pier.x + pier.hw + 0.25, -0.75, fz, 0.38, 0.72, 3.2)
          far.box(0x232832, pier.x + pier.hw - 0.4, 0.22, fz, 0.36, 0.46, 0.36)
        }
      }
    }
  }

  // Embedded heavy steel STS crane railway tracks on West Quay & East Cargo Pier (directly under crane bogie wheels!)
  for (const rx of [-36.8, -26.2]) {
    farMetal.box(0x3a424e, rx, 0.01, -12, 0.28, 0.08, 152)
  }
  for (const rx of [132.7, 143.3]) {
    farMetal.box(0x3a424e, rx, -0.02, -8, 0.28, 0.08, 66)
  }

  // Paved Pit Lane Apron + Infield Paddock Asphalt Plaza + Service Road Markings (y = -0.008, flush above -0.02 quay!)
  const apronMat = std(0x323741, { roughness: 0.86, metalness: 0.04 })
  const pitApron = mesh(scene, new T.PlaneGeometry(9.4, 78), apronMat, 11.4, -0.008, 32)
  pitApron.rotation.x = -Math.PI / 2
  pitApron.receiveShadow = true
  const paddockPlaza = mesh(scene, new T.PlaneGeometry(34, 58), apronMat, 42, -0.008, 32)
  paddockPlaza.rotation.x = -Math.PI / 2
  paddockPlaza.receiveShadow = true
  // Pit lane yellow safety stripe & painted paddock service lane markings
  far.box(0xd9a724, 9.2, -0.002, 32, 0.16, 0.01, 74)
  far.box(0xd5dce2, 27.6, -0.002, 32, 0.14, 0.01, 52)
  far.box(0xd5dce2, 42.0, -0.002, 22, 28.0, 0.01, 0.14)

  // 2. Distant Coastal Waterfront Embankments / Landmasses so EVERY skyline skyscraper stands on real ground!
  for (const land of layout.distantLands) {
    buildings.box(0x3a414d, land.x, 0.1, land.z, land.hw * 2, 3.2, land.hd * 2, land.rot)
    buildings.box(0x525a68, land.x, 1.78, land.z, land.hw * 2 - 1.5, 0.24, land.hd * 2 - 1.5, land.rot)
  }

  // 3. Elevated Sculpted Diamond-Pylon Cable-Stayed Harbor Bridge over the Northern Bay
  {
    const bz = layout.bridgeZ
    far.box(0x323947, -35, 19.2, bz, 540, 2.0, 12.2)
    far.box(0x4b5465, -35, 20.6, bz + 5.7, 540, 1.0, 0.5)
    far.box(0x4b5465, -35, 20.6, bz - 5.7, 540, 1.0, 0.5)
    far.box(0x636c7a, -35, 20.4, bz, 540, 0.75, 0.45)
    for (const px of [-150, -20, 110]) {
      buildings.box(0x4d535f, px, -0.4, bz, 10.5, 4.4, 18.5)
      for (const s of [-1, 1]) {
        far.bar(0x636b78, V(px, 1.4, bz + s * 7.8), V(px, 24, bz + s * 6.4), 1.9, true)
        far.bar(0x68707d, V(px, 24, bz + s * 6.4), V(px, 80, bz + s * 1.4), 1.5, true)
      }
      far.box(0x636b78, px, 46, bz, 2.8, 2.4, 8.8)
      far.box(0x636b78, px, 75, bz, 2.6, 3.0, 4.4)
      far.bar(0x68707d, V(px, 76.5, bz), V(px, 86, bz), 0.35)
      lights.box(new T.Color(4.5, 0.14, 0.08), px, 86.4, bz, 0.7, 0.7, 0.7)
      for (let dx = 16; dx <= 60; dx += 11) {
        for (const s of [-1, 1]) {
          farMetal.bar(0xadb5c2, V(px, 73 - dx * 0.18, bz), V(px + s * dx, 20.1, bz), 0.095, true)
        }
      }
    }
    for (let x = -280; x <= 210; x += 26) {
      farMetal.box(0x282f3b, x, 22.8, bz, 0.24, 5.4, 0.24)
      lights.box(new T.Color(3.4, 2.6, 1.6), x, 25.6, bz, 0.5, 0.24, 0.85)
    }
  }

  // 4. Distant Waterfront City Skyline (100% grounded on DISTANT_LANDS & 0 overlap!)
  for (const tw of layout.skylineTowers) {
    const baseY = 1.6
    skyline.shapedTower(tw.shape, tw.tint, tw.x, baseY + tw.h / 2, tw.z, tw.w, tw.h, tw.d, tw.rot)
    if (tw.hasSetback) {
      skyline.shapedTower(
        tw.setbackWedge ? 'wedge' : tw.shape,
        tw.tint,
        tw.x,
        baseY + tw.h + tw.setbackH / 2,
        tw.z,
        tw.w * 0.68,
        tw.setbackH,
        tw.d * 0.68,
        tw.rot,
      )
      far.box(steel, tw.x, baseY + tw.h + tw.setbackH, tw.z, tw.w * 0.44, 2.1, tw.d * 0.44, tw.rot)
      if (tw.hasCrown) {
        far.box(0x2a313c, tw.x + tw.w * 0.12, baseY + tw.h + tw.setbackH + 1.1, tw.z, tw.w * 0.16, 1.4, tw.d * 0.16, tw.rot)
      }
      if (tw.hasMast) {
        const top = baseY + tw.h + tw.setbackH + 1.0
        farMetal.bar(galvanized, V(tw.x, top, tw.z), V(tw.x, top + 8.5, tw.z), 0.15)
        lights.box(new T.Color(4.2, 0.08, 0.04), tw.x, top + 8.6, tw.z, 0.68, 0.68, 0.68)
      }
    }
  }

  // 5. Main Pit Garage Complex, Architectural Race Control Tower, 3 Covered Grandstands, Hospitality & OB Trucks
  addPitComplex(layout.pitComplex, buildings, cargo, farMetal, glass, lights, scene, boardMats)
  addRaceControlTower(layout.raceControl, buildings, far, farMetal, glass, lights)
  for (const gs of layout.grandstands) {
    addGrandstand(gs, buildings, far, farMetal, lights, scene, boardMats)
  }
  addPavilionsAndTrucks(layout.pavilions, buildings, far, farMetal, glass, lights)

  // 6. Organized Intermodal Corrugated Shipping Container Yard (with white Reefers + locking bars + corner castings)
  for (const st of layout.containers) {
    // Painted yellow yard slot footprint border beneath each container stack
    far.box(0xc89a22, st.x, 0.004, st.z, 2.75, 0.01, 12.0)
    for (let k = 0; k < st.tiers; k++) {
      const y = 1.32 + k * 2.64
      const clr = st.colors[k % st.colors.length]
      const isReefer = clr === 0xdce2e8
      cargo.box(clr, st.x, y, st.z, 2.55, 2.62, 11.74)
      for (let l = -14; l <= 14; l += 2) cargo.box(clr, st.x - 1.285, y, st.z + l * 0.39, 0.048, 2.46, 0.16)
      for (const s of [-1, 1]) {
        cargo.box(galvanized, st.x + s * 0.77, y, st.z + 5.9, 0.055, 2.53, 0.045)
        cargo.box(clr, st.x, y + s * 1.25, st.z + 5.9, 2.52, 0.09, 0.049)
      }
      if (isReefer) {
        // Refrigerated unit stainless compressor housing on front bulkhead
        farMetal.box(0x88929f, st.x, y - 0.1, st.z - 5.91, 1.85, 1.75, 0.12)
        far.box(0x202733, st.x, y + 0.32, st.z - 5.97, 1.4, 0.52, 0.06)
      } else {
        cargo.box(white, st.x - 0.89, y + 0.88, st.z + 5.91, 0.38, 0.24, 0.033)
      }
    }
  }

  // 7. Industrial High-Mast Port Floodlight Towers + volumetric shafts
  for (const m of layout.floodMasts) {
    const h = m.height || 22
    buildings.unit('oct', 0x454c58, m.x, 0.45, m.z, 1.6, 0.9, 1.6)
    farMetal.bar(galvanized, V(m.x, 0.8, m.z), V(m.x, h, m.z), 0.22)
    farMetal.box(0x252c38, m.x, h + 0.2, m.z, 3.8, 0.55, 1.1)
    for (const lx of [-1.35, -0.45, 0.45, 1.35]) {
      lights.box(new T.Color(4.4, 4.0, 3.2), m.x + lx, h - 0.12, m.z, 0.58, 0.24, 0.82)
    }
    beams.unit('beam', 0xffebcc, m.x, h * 0.5, m.z + 1.2, 8.2, h, 8.2, 0, -0.14, 0)
  }

  // 8. Hero Grounded Panamax Ship-to-Shore (STS) Maritime Gantry Cranes (wheels strictly on concrete & rails!)
  for (const cr of layout.cranes) {
    const { x, z, rot, size, hoistColor } = cr
    const p = (u, y, v) => localPt(x, z, rot, u, y, v, size)
    const bar = (a, b, r, c = 0xc34f24, targetBatch = far) => targetBatch.bar(c, p(...a), p(...b), r * size, true)
    const boxAt = (u, y, v, w, h, d, c, targetBatch = far) => {
      const wpos = p(u, y, v)
      targetBatch.box(c, wpos.x, wpos.y, wpos.z, w * size, h * size, d * size, rot)
    }
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        // Tapered portal legs resting squarely on bogie wheel trucks seated onto steel rails (y=-0.04)
        bar([s * 6.0, 0.35, k * 5.8], [s * 3.7, 18.2, k * 2.0], 1.10)
        bar([s * 5.9, 3.2, k * 5.2], [s * 3.7, 16.0, -k * 2.0], 0.36)
        boxAt(s * 6.0, 0.58, k * 5.8, 2.2, 1.28, 3.4, 0x262b34, farMetal)
        boxAt(s * 6.0, 0.28, k * 5.8, 2.4, 0.45, 3.8, 0xe8b423, far) // yellow safety bumper skirts
      }
      // Horizontal rail sill beam connecting front & rear bogies
      bar([s * 6.0, 0.9, -5.8], [s * 6.0, 0.9, 5.8], 0.65)
      // Cantilever main twin box-girders + upper tension chords + diagonal web bracing
      bar([-18, 18.2, s * 1.65], [34, 18.2, s * 1.65], 0.82)
      bar([-18, 19.9, s * 1.65], [34, 19.9, s * 1.65], 0.36)
      for (let i = -16; i < 32; i += 2.4) bar([i, 18.2, s * 1.65], [i + 2.4, 19.9, s * 1.65], 0.16)
      bar([-9, 18.2, s * 1.65], [-3, 30.8, s * 0.92], 0.70)
      bar([2, 18.2, s * 1.65], [-3, 30.8, s * 0.92], 0.70)
      for (const u of [-16, 13, 32]) bar([-3, 30.8, s * 0.92], [u, 19.2, s * 1.65], 0.10, ink, farMetal)
      // Trolley hoist cables suspending 40ft container cleanly at u=18
      bar([18, 18.2, s * 1.2], [18, 10.6, s * 0.85], 0.105, ink, farMetal)
      bar([-5, 5.2, s * 4.8], [5, 5.2, s * 4.8], 0.70)
    }
    boxAt(-11.5, 20.6, 0, 7.6, 2.8, 4.2, 0xeaece9, far)
    boxAt(15.5, 16.5, 2.2, 2.4, 1.9, 1.9, 0x1b344a, glass)
    boxAt(18.0, 10.6, 0, 1.6, 0.7, 3.6, yellow, farMetal)
    boxAt(18.0, 8.6, 0, 2.6, 2.6, 11.6, hoistColor || 0x26588a, cargo)
    const pos = p(-3, 30.8, 0)
    lights.box(new T.Color(4.2, 0.08, 0.02), pos.x, pos.y, pos.z, 0.36, 0.36, 0.36)
  }

  // 9. Moored Deep-Water Container Ships, Harbor Tugboat & South-West Breakwater Lighthouse!
  for (const s of layout.ships) addShip(s, far, farMetal, cargo, glass, lights)
  for (const tug of layout.tugboats) addTugboat(tug, far, farMetal, glass, lights)
  const lighthouseCtrl = layout.landmarks.length
    ? addLighthouse(layout.landmarks[0], scene, buildings, far, farMetal, glass, lights)
    : null

  const skylineMat = std(0xffffff, {
    map: facade.map,
    roughnessMap: facade.roughnessMap,
    emissiveMap: facade.emissiveMap,
    normalMap: facade.normalMap,
    normalScale: new T.Vector2(0.88, 0.88),
    emissive: 0xffffff,
    emissiveIntensity: 0.58,
    roughness: 0.85,
    metalness: 0.28,
    envMapIntensity: 1.45,
  })
  skyline.build(scene, skylineMat, false, false)
  far.build(
    scene,
    std(0xffffff, { roughness: 0.60, metalness: 0.24, normalMap: envNorm.concreteNormal, normalScale: new T.Vector2(0.32, 0.32), envMapIntensity: 1.05 }),
    false,
    true,
  )
  farMetal.build(
    scene,
    std(0xffffff, { roughness: 0.32, metalness: 0.80, normalMap: envNorm.metalNormal, normalScale: new T.Vector2(0.55, 0.55), envMapIntensity: 1.35 }),
    false,
    false,
  )
  glass.build(scene, std(0xffffff, { roughness: 0.10, metalness: 0.78, envMapIntensity: 1.85 }), false, false)

  const agedCargoMat = std(0xffffff, {
    map: metal,
    normalMap: envNorm.corrugatedNormal,
    normalScale: new T.Vector2(0.95, 0.95),
    roughness: 0.50,
    metalness: 0.46,
    envMapIntensity: 1.15,
  })
  const stone = std(0xffffff, {
    roughness: 0.66,
    metalness: 0.06,
    map: concrete,
    normalMap: envNorm.concreteNormal,
    normalScale: new T.Vector2(0.85, 0.85),
  })
  for (const mat of [agedCargoMat, stone])
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor.rgb*=mix(vec3(.62),texture2D(map,vMapUv).rgb*1.75,.65);',
      )
    }
  cargo.build(scene, agedCargoMat, true)
  buildings.build(scene, stone, true)
  const portLightMesh = lights.build(scene, basic(0xffffff))
  const portBeamMat = createVolumetricBeamMaterial({ color: 0xffffff, intensity: 0.20, softness: 1.25, vertexColors: true })
  const portBeamMesh = beams.list.length ? beams.build(scene, portBeamMat, false, false) : null
  if (portBeamMesh) portBeamMesh.renderOrder = 2

  return {
    updatePort(now, env) {
      const wind = env?.wind ?? 1
      wave.offset.set(now * 0.013 * wind, now * 0.008 * wind)
      wave2.offset.set(-now * 0.009 * wind, now * 0.011 * wind)
      const night = env?.night ?? 0
      const wet = env?.wetness ?? 0
      const haze = clamp((env?.fogDensity ?? 0.003) / 0.007, 0.25, 1.0)
      const vol = env?.volumetric ?? 1
      skylineMat.emissiveIntensity = 0.42 + night * 1.45 + wet * 0.22
      waterMat.color.setRGB(0.085 - night * 0.055, 0.225 - night * 0.145, 0.30 - night * 0.16)
      waterMat.roughness = 0.12 + wet * 0.07
      portLightMesh.material.color.setScalar(0.85 + night * 0.65)
      portBeamMat.uniforms.uTime.value = now
      portBeamMat.uniforms.uIntensity.value = (0.065 + night * 0.22 + haze * 0.12 + wet * 0.10) * vol
      if (lighthouseCtrl) {
        lighthouseCtrl.beaconGroup.rotation.y = now * 0.72
        lighthouseCtrl.beamMat.uniforms.uTime.value = now
        lighthouseCtrl.beamMat.uniforms.uIntensity.value = (0.14 + night * 0.26 + wet * 0.10) * Math.max(0.35, vol)
      }
    },
  }
}

export function harbor(scene, asphalt, concrete, metal, arena = 'A') {
  const layout = buildHarborLayout(arena)
  const roadCtrl = road(scene, asphalt, arena)
  const signs = signage(scene, layout)
  const portCtrl = port(scene, concrete, metal, layout, signs.boardMats)
  const nature = addCoastalNature(scene, layout)
  return {
    signals: signs.signals,
    arches: signs.arches,
    lampMesh: signs.lampMesh,
    update(now, env) {
      const wet = env?.wetness ?? 0
      const wind = env?.wind ?? 1
      const night = env?.night ?? 0
      const haze = Math.min(1, Math.max(0.2, (env?.fogDensity ?? 0.003) / 0.007))
      const vol = env?.volumetric ?? 1
      roadCtrl.setWetness(wet, now)
      portCtrl.updatePort(now, env)
      nature.update(now, wind)
      if (signs.lampMesh) signs.lampMesh.material.color.setScalar(0.8 + night * 0.8 + wet * 0.2)
      if (signs.beamMat) {
        signs.beamMat.uniforms.uTime.value = now
        signs.beamMat.uniforms.uIntensity.value = (0.06 + night * 0.22 + haze * 0.12 + wet * 0.10) * vol
      }
    },
  }
}
