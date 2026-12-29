import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const box = new T.BoxGeometry()
const tube = new T.CylinderGeometry(1, 1, 1, 10)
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
const roundUnit = new T.CylinderGeometry(0.5, 0.5, 1, 16)
const wedgeUnit = (() => {
  const s = new T.Shape()
  s.moveTo(-0.5, -0.5); s.lineTo(0.5, -0.5); s.lineTo(0.5, 0.12); s.lineTo(-0.5, 0.5); s.closePath()
  const g = new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.center()
  return g
})()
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
// Procedural PBR curtain-wall facade (albedo + roughness + interior glow) for lightweight realism.
export function facadeMaps(seed, night = true) {
  const rnd = seeded(seed)
  const w = 512,
    h = 512,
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
  cc.fillStyle = night ? '#1b2435' : '#68717e'
  cc.fillRect(0, 0, w, h)
  rc.fillStyle = '#bcbcbc'
  rc.fillRect(0, 0, w, h)
  ec.fillStyle = '#000000'
  ec.fillRect(0, 0, w, h)
  bc.fillStyle = '#d4d4d4'
  bc.fillRect(0, 0, w, h)
  for (let r = 0; r < rows; r++) {
    const floorLit = rnd() > (night ? 0.36 : 0.65)
    const warmFloor = rnd() < 0.52
    const band = r % 8 === 0
    if (band) {
      cc.fillStyle = night ? '#243045' : '#808997'
      cc.fillRect(0, r * rh, w, 3)
      rc.fillStyle = '#929292'
      rc.fillRect(0, r * rh, w, 3)
      bc.fillStyle = '#f2f2f2'
      bc.fillRect(0, r * rh, w, 3)
    }
    for (let c = 0; c < cols; c++) {
      const x = c * cw + 1.8,
        y = r * rh + 2.4,
        pw = cw - 3.6,
        ph = rh - 4.4
      const lit = floorLit && rnd() > (night ? 0.45 : 0.58)
      const blind = rnd()
      const tint = night
        ? lit
          ? warmFloor
            ? '#f7d8a6'
            : '#c0dcf7'
          : '#0e1627'
        : lit
          ? '#fae0b2'
          : '#2b4057'
      const paneGrad = cc.createLinearGradient(x, y, x, y + ph)
      paneGrad.addColorStop(0, tint)
      paneGrad.addColorStop(1, night ? '#101829' : '#3d526b')
      cc.fillStyle = lit ? tint : paneGrad
      cc.fillRect(x, y, pw, ph)
      if (blind > 0.32) {
        cc.fillStyle = night ? 'rgba(8,12,22,0.36)' : 'rgba(20,30,45,0.2)'
        cc.fillRect(x, y, pw, ph * (0.22 + blind * 0.32))
      }
      rc.fillStyle = '#181818'
      rc.fillRect(x, y, pw, ph)
      bc.fillStyle = '#282828'
      bc.fillRect(x, y, pw, ph)
      if (lit) {
        const g = ec.createLinearGradient(x, y, x, y + ph)
        const hi = warmFloor ? (night ? '#ffda9e' : '#ffd28e') : night ? '#b7dbf9' : '#d6ebff'
        const lo = warmFloor ? (night ? '#7f542b' : '#6c4928') : night ? '#3c5a80' : '#506f90'
        g.addColorStop(0, hi)
        g.addColorStop(1, lo)
        ec.fillStyle = g
        ec.fillRect(x, y, pw, ph)
        if (blind > 0.45) {
          ec.fillStyle = 'rgba(0,0,0,0.45)'
          ec.fillRect(x, y, pw, ph * 0.38)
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
  }
}
