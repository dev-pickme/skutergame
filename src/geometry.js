import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const box = new T.BoxGeometry()
const tube = new T.CylinderGeometry(1, 1, 1, 12)
const chamferUnit = (() => {
  const s = new T.Shape()
  const a = 0.36, b = 0.5
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(b, -a); s.lineTo(b, a)
  s.lineTo(a, b); s.lineTo(-a, b); s.lineTo(-b, a); s.lineTo(-b, -a); s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.rotateX(Math.PI / 2)
  g.center()
  return g
})()
const octUnit = new T.CylinderGeometry(0.5, 0.5, 1, 8)
const roundUnit = new T.CylinderGeometry(0.5, 0.5, 1, 20)
const wedgeUnit = (() => {
  const s = new T.Shape()
  s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, 0.12); s.lineTo(-0.5, 0.5); s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.center()
  return g
})()
// Sloped concrete Jersey barrier cross-section unit (extruded along Z length 1.0)
const jerseyUnit = (() => {
  const s = new T.Shape()
  s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5)
  s.lineTo(0.42, -0.26); s.lineTo(0.24, -0.08); s.lineTo(0.20, 0.5)
  s.lineTo(-0.20, 0.5); s.lineTo(-0.24, -0.08); s.lineTo(-0.42, -0.26); s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.center()
  return g
})()
// Galvanized corrugated W-beam Armco guardrail rail cross-section
const armcoUnit = (() => {
  const s = new T.Shape()
  s.moveTo(-0.5, -0.5); s.lineTo(0.25, -0.5); s.lineTo(0.5, -0.25); s.lineTo(0.15, 0.0)
  s.lineTo(0.5, 0.25); s.lineTo(0.25, 0.5); s.lineTo(-0.5, 0.5); s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.center()
  return g
})()
// Flat-deck flared Panamax ocean ship bow (top deck stays flush level +Y=0.5 while prow tapers & rakes forward to -Z)
const shipBowUnit = (() => {
  const g = new T.BufferGeometry()
  // Back stern-join quad (z = +0.5): top (-0.5,0.5),(0.5,0.5), bottom (-0.38,-0.5),(0.38,-0.5)
  // Front raked stem prow edge (z = -0.5): stemhead (0,0.5), stemfoot (0,-0.32)
  const v = [
    -0.5,  0.5,  0.5, // 0 back-top-left
     0.5,  0.5,  0.5, // 1 back-top-right
     0.38,-0.5,  0.5, // 2 back-bot-right
    -0.38,-0.5,  0.5, // 3 back-bot-left
     0.0,  0.5, -0.5, // 4 prow-top
     0.0, -0.25,-0.46,// 5 prow-bot
  ]
  const ix = [
    0, 4, 1,       // flat foredeck top
    0, 3, 5,  0, 5, 4, // flared port hull plate
    1, 4, 5,  1, 5, 2, // flared starboard hull plate
    3, 2, 5,       // rising keel forefoot
    0, 1, 2,  0, 2, 3, // back join cap
  ]
  const pos = [], norm = [], uv = []
  const va = new T.Vector3(), vb = new T.Vector3(), vc = new T.Vector3(), n = new T.Vector3()
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3
    va.set(v[a], v[a + 1], v[a + 2])
    vb.set(v[b], v[b + 1], v[b + 2])
    vc.set(v[c], v[c + 1], v[c + 2])
    n.subVectors(vb, va).cross(vc.clone().sub(va)).normalize()
    for (const p of [va, vb, vc]) {
      pos.push(p.x, p.y, p.z)
      norm.push(n.x, n.y, n.z)
      uv.push(p.x + 0.5, p.z + 0.5)
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return g
})()
const unitGeos = {
  round: roundUnit,
  oct: octUnit,
  wedge: wedgeUnit,
  chamfer: chamferUnit,
  jersey: jerseyUnit,
  armco: armcoUnit,
  bow: shipBowUnit,
  beam: new T.CylinderGeometry(0.08, 0.5, 1, 18, 1, true),
}

export function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export const std = (color, props = {}) => new T.MeshStandardMaterial({ color, ...props })
export const basic = (color, props = {}) => new T.MeshBasicMaterial({ color, ...props })
export function paint(w, h, fn, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  fn(c.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(c)
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}

// Convert a grayscale canvas heightmap into a seamless tangent-space RGB normal map texture.
export function heightCanvasToNormal(srcCanvas, strength = 2.6, repeatX = 1, repeatY = repeatX) {
  const w = srcCanvas.width,
    h = srcCanvas.height
  const src = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')
  const dst = ctx.createImageData(w, h)
  const d = dst.data
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength
      const nx = -dx,
        ny = -dy,
        nz = 1
      const inv = 1 / Math.hypot(nx, ny, nz)
      const k = (y * w + x) * 4
      d[k] = Math.round((nx * inv * 0.5 + 0.5) * 255)
      d[k + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255)
      d[k + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255)
      d[k + 3] = 255
    }
  }
  ctx.putImageData(dst, 0, 0)
  const tex = new T.CanvasTexture(out)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 8
  return tex
}

let sharedMaps
function makeHeightCanvas(w, h, fn) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  fn(c.getContext('2d'), w, h)
  return c
}
export function getEnvironmentNormals() {
  if (sharedMaps) return sharedMaps
  // 1. Poured concrete slab joints + subtle aggregate pits
  const concH = makeHeightCanvas(512, 512, (c, w, h) => {
    const img = c.createImageData(w, h)
    const d = img.data
    let s = 1847
    for (let i = 0; i < w * h; i++) {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0
      const x = i % w,
        y = (i / w) | 0
      const fine = (s >>> 24) / 255
      const blot = Math.sin(x * 0.049) * Math.cos(y * 0.049) * 0.25 + 0.5
      const val = Math.round((0.55 + fine * 0.24 + blot * 0.21) * 255)
      const k = i * 4
      d[k] = d[k + 1] = d[k + 2] = Math.max(0, Math.min(255, val))
      d[k + 3] = 255
    }
    c.putImageData(img, 0, 0)
    c.strokeStyle = 'rgb(42,42,42)'
    c.lineWidth = 4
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
  // 2. Industrial corrugated shipping container / cladding ribs
  const corrH = makeHeightCanvas(256, 256, (c, w, h) => {
    const img = c.createImageData(w, h)
    const d = img.data
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const wave = Math.sin((x / w) * Math.PI * 24) * 0.44 + 0.5
        const dent = Math.sin((y / h) * Math.PI * 16 + x * 0.12) * 0.06
        const v = Math.round(Math.max(0, Math.min(255, (wave + dent) * 255)))
        const k = (y * w + x) * 4
        d[k] = d[k + 1] = d[k + 2] = v
        d[k + 3] = 255
      }
    }
    c.putImageData(img, 0, 0)
  })
  // 3. Directional brushed structural steel & aluminum trim
  const metalH = makeHeightCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#808080'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y++) {
      const v = 114 + Math.round(Math.sin(y * 1.85) * 22 + Math.cos(y * 4.7) * 12)
      c.fillStyle = `rgb(${v},${v},${v})`
      c.fillRect(0, y, w, 1)
    }
  })
  // 4. Concrete track curb / serrated rumble shoulder relief
  const curbH = makeHeightCanvas(256, 256, (c, w, h) => {
    c.fillStyle = '#b4b4b4'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 32) {
      const g = c.createLinearGradient(0, y, 0, y + 32)
      g.addColorStop(0, '#464646')
      g.addColorStop(0.22, '#e4e4e4')
      g.addColorStop(0.82, '#cfcfcf')
      g.addColorStop(1, '#585858')
      c.fillStyle = g
      c.fillRect(0, y, w, 32)
    }
  })
  sharedMaps = {
    concreteNormal: heightCanvasToNormal(concH, 2.5, 4),
    quayNormal: heightCanvasToNormal(concH, 2.9, 0.06),
    corrugatedNormal: heightCanvasToNormal(corrH, 2.8, 3, 1),
    metalNormal: heightCanvasToNormal(metalH, 1.55, 4),
    curbNormal: heightCanvasToNormal(curbH, 2.4, 2),
  }
  return sharedMaps
}

// Fresnel-faded, axially-attenuated 3D volumetric light-cone ShaderMaterial (zero hard silhouette edges!)
export function createVolumetricBeamMaterial({
  color = 0xffe4b8,
  intensity = 0.24,
  softness = 1.65,
  vertexColors = false,
} = {}) {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(color) },
      uIntensity: { value: intensity },
      uSoftness: { value: softness },
      uTime: { value: 0 },
    },
    vertexColors,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 vBeamUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      #ifdef USE_COLOR
        varying vec3 vBeamCol;
      #endif
      void main() {
        vBeamUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        #ifdef USE_COLOR
          vBeamCol = color;
        #endif
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSoftness;
      uniform float uTime;
      varying vec2 vBeamUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      #ifdef USE_COLOR
        varying vec3 vBeamCol;
      #endif
      void main() {
        if (uIntensity <= 0.001) discard;
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewPos);
        // Smooth view-angle Fresnel edge fade so cone sides never show sharp polygon edges
        float ndv = abs(dot(n, v));
        float edgeFade = pow(clamp(ndv, 0.0, 1.0), uSoftness);
        // vBeamUv.y = 1.0 at lamp source, 0.0 at open cone base
        float lampIn = smoothstep(1.0, 0.94, vBeamUv.y);
        float tipFade = smoothstep(0.0, 0.28, vBeamUv.y);
        float axialFade = mix(tipFade, pow(clamp(vBeamUv.y, 0.0, 1.0), 0.95), 0.55) * lampIn;
        // Subtle drifting atmospheric haze turbulence inside the light beam
        float mist = 0.88 + 0.12 * sin(vWorldPos.x * 0.42 + vWorldPos.y * 0.85 - uTime * 1.1)
                             * cos(vWorldPos.z * 0.39 + uTime * 0.7);
        float distFade = smoothstep(0.6, 3.2, length(vViewPos));
        float alpha = edgeFade * axialFade * mist * distFade * uIntensity;
        vec3 tint = uColor;
        #ifdef USE_COLOR
          tint *= vBeamCol;
        #endif
        gl_FragColor = vec4(tint * alpha, alpha);
      }
    `,
  })
}
export function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const up = V(0, 1, 0)
export const align = (a, b) => new T.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize())

// Bake static pieces into one draw call per surface finish.
export class Batch {
  constructor() {
    this.list = []
  }
  add(src, c, p, s, q) {
    const g = src.clone()
    if (s) g.scale(s.x, s.y, s.z)
    if (q) g.applyQuaternion(q)
    g.translate(p.x, p.y, p.z)
    const colors = new Float32Array(g.attributes.position.count * 3),
      tint = new T.Color(c)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    this.list.push(g)
  }
  box(c, x, y, z, w, h, d, yaw = 0, rx = 0, rz = 0) {
    this.add(box, c, V(x, y, z), V(w, h, d), new T.Quaternion().setFromEuler(new T.Euler(rx, yaw, rz, 'YXZ')))
  }
  unit(kind, c, x, y, z, w, h, d, yaw = 0, rx = 0, rz = 0) {
    this.add(
      unitGeos[kind] || box,
      c,
      V(x, y, z),
      V(w, h, d),
      new T.Quaternion().setFromEuler(new T.Euler(rx, yaw, rz, 'YXZ')),
    )
  }
  // Map architectural facade UVs proportionally to world metres and keep roofs solid spandrel.
  tower(c, x, y, z, w, h, d, yaw = 0, tileW = 16, tileH = 34) {
    this.box(c, x, y, z, w, h, d, yaw)
    const uv = this.list.at(-1).attributes.uv
    for (let k = 0; k < uv.count; k++) {
      if (k >= 8 && k < 16) uv.setXY(k, 0.01, 0.01)
      else uv.setXY(k, (uv.getX(k) * (k < 8 ? d : w)) / tileW, (uv.getY(k) * h) / tileH)
    }
  }
  // Architectural chamfered, octagonal, cylindrical, or slanted-crown tower volumes.
  shapedTower(kind, c, x, y, z, w, h, d, yaw = 0, tileW = 16, tileH = 34) {
    const src = kind === 'round' ? roundUnit : kind === 'oct' ? octUnit : kind === 'wedge' ? wedgeUnit : chamferUnit
    this.add(src, c, V(x, y, z), V(w, h, d), new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0, 'YXZ')))
    const g = this.list.at(-1)
    const pos = g.attributes.position,
      norm = g.attributes.normal,
      uv = g.attributes.uv
    const perim = kind === 'round' ? Math.PI * ((w + d) * 0.5) : 2 * (w + d)
    for (let k = 0; k < uv.count; k++) {
      const ny = norm ? Math.abs(norm.getY(k)) : 0
      if (ny > 0.72) {
        uv.setXY(k, 0.01, 0.01)
      } else if (kind === 'round' || kind === 'oct') {
        const ang = Math.atan2(pos.getZ(k) - z, pos.getX(k) - x)
        uv.setXY(k, ((ang / (Math.PI * 2) + 0.5) * perim) / tileW, (pos.getY(k) - (y - h * 0.5)) / tileH)
      } else {
        const px = pos.getX(k) - x,
          pz = pos.getZ(k) - z
        uv.setXY(k, (px + pz) / tileW, (pos.getY(k) - (y - h * 0.5)) / tileH)
      }
    }
  }
  bar(c, a, b, r, flat = false) {
    this.add(flat ? box : tube, c, a.clone().lerp(b, 0.5), V(r, a.distanceTo(b), r), align(a, b))
  }
  build(parent, mat, cast = false, receive = true) {
    mat.vertexColors = true
    const hasNonIdx = this.list.some((g) => !g.index)
    const parts = hasNonIdx ? this.list.map((g) => (g.index ? g.toNonIndexed() : g)) : this.list
    const g = mergeGeometries(parts)
    const m = mesh(parent, g, mat)
    m.castShadow = cast
    m.receiveShadow = receive
    this.list = []
    return m
  }
}

export function glowTexture() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [r, a] of [
      [0, 1],
      [0.15, 0.6],
      [0.4, 0.18],
      [1, 0],
    ])
      g.addColorStop(r, 'rgba(255,255,255,' + a + ')')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}

// High-resolution procedural PBR architectural curtain-wall (diffuse mullions + glossy glass roughness + interior warm/cool lighting + deep window reveals).
export function facadeMaps(seed, night = true) {
  const rnd = seeded(seed)
  const w = 1024,
    h = 1024,
    cols = 24,
    rows = 32
  const cw = w / cols,
    rh = h / rows
  const color = document.createElement('canvas'),
    rough = document.createElement('canvas'),
    emit = document.createElement('canvas'),
    bump = document.createElement('canvas')
  for (const c of [color, rough, emit, bump]) {
    c.width = w
    c.height = h
  }
  const cc = color.getContext('2d'),
    rc = rough.getContext('2d'),
    ec = emit.getContext('2d'),
    bc = bump.getContext('2d')
  cc.fillStyle = night ? '#1d2637' : '#6f7987'
  cc.fillRect(0, 0, w, h)
  rc.fillStyle = '#c8c8c8'
  rc.fillRect(0, 0, w, h)
  ec.fillStyle = '#000000'
  ec.fillRect(0, 0, w, h)
  bc.fillStyle = '#d6d6d6'
  bc.fillRect(0, 0, w, h)

  for (let r = 0; r < rows; r++) {
    const floorLit = rnd() > (night ? 0.34 : 0.62)
    const warmFloor = rnd() < 0.56
    // Prominent horizontal spandrel floor beam every story & structural cornice every 8 stories
    const mechBand = r % 8 === 0
    cc.fillStyle = night ? (mechBand ? '#273348' : '#1b2434') : mechBand ? '#8892a1' : '#737d8c'
    cc.fillRect(0, r * rh, w, mechBand ? 7 : 3)
    rc.fillStyle = '#909090'
    rc.fillRect(0, r * rh, w, mechBand ? 7 : 3)
    bc.fillStyle = '#f4f4f4'
    bc.fillRect(0, r * rh, w, mechBand ? 7 : 3)

    for (let c = 0; c < cols; c++) {
      // Heavy architectural pier mullion every 4th column
      const heavyPier = c % 4 === 0
      const insetX = heavyPier ? 5 : 3.2
      const x = c * cw + insetX,
        y = r * rh + (mechBand ? 8 : 4.2),
        pw = cw - insetX * 1.8,
        ph = rh - (mechBand ? 10 : 6.2)
      const lit = !mechBand && floorLit && rnd() > (night ? 0.42 : 0.58)
      const blind = rnd()
      const tint = lit
        ? warmFloor
          ? '#fae0b4'
          : '#cbe4fc'
        : night
          ? '#10192b'
          : '#2d4561'
      const paneGrad = cc.createLinearGradient(x, y, x, y + ph)
      paneGrad.addColorStop(0, tint)
      paneGrad.addColorStop(0.55, night ? '#162238' : '#405b78')
      paneGrad.addColorStop(1, night ? '#0c1322' : '#24384e')
      cc.fillStyle = lit ? tint : paneGrad
      cc.fillRect(x, y, pw, ph)
      // Vertical window transom hairline
      cc.fillStyle = night ? 'rgba(12,18,30,0.48)' : 'rgba(30,45,62,0.28)'
      cc.fillRect(x + pw * 0.48, y, 2, ph)
      if (blind > 0.34) {
        cc.fillStyle = night ? 'rgba(8,12,22,0.34)' : 'rgba(22,32,46,0.22)'
        cc.fillRect(x, y, pw, ph * (0.20 + blind * 0.34))
      }
      rc.fillStyle = '#141414'
      rc.fillRect(x, y, pw, ph)
      bc.fillStyle = '#222222'
      bc.fillRect(x, y, pw, ph)
      if (lit) {
        const g = ec.createLinearGradient(x, y, x, y + ph)
        const hi = warmFloor ? (night ? '#ffe0aa' : '#ffd592') : night ? '#bee0fb' : '#d6ebff'
        const lo = warmFloor ? (night ? '#7a5027' : '#6c4928') : night ? '#3c5a80' : '#4d6c8d'
        g.addColorStop(0, hi)
        g.addColorStop(1, lo)
        ec.fillStyle = g
        ec.fillRect(x, y, pw, ph)
        if (blind > 0.45) {
          ec.fillStyle = 'rgba(0,0,0,0.42)'
          ec.fillRect(x, y, pw, ph * 0.36)
        }
      }
    }
  }
  const tex = (canvas, srgb = true) => {
    const t = new T.CanvasTexture(canvas)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    t.wrapS = t.wrapT = T.RepeatWrapping
    return t
  }
  return {
    map: tex(color, true),
    roughnessMap: tex(rough, false),
    emissiveMap: tex(emit, true),
    bumpMap: tex(bump, false),
    normalMap: heightCanvasToNormal(bump, 2.35, 1),
  }
}
