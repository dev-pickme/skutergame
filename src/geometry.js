import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const box = new T.BoxGeometry()
const tube = new T.CylinderGeometry(1, 1, 1, 8)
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
  bar(c, a, b, r, flat = false) {
    this.add(flat ? box : tube, c, a.clone().lerp(b, 0.5), V(r, a.distanceTo(b), r), align(a, b))
  }
  build(parent, mat, cast = false, receive = true) {
    mat.vertexColors = true
    const g = mergeGeometries(this.list)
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
