import { CatmullRomCurve3, Vector3 } from 'three'

export const LAP = 550
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const mod = (v, n) => ((v % n) + n) % n

const shapes = {
  A: [
    [0, 72], [0, 26], [0, -32], [0, -80], [4, -95], [16, -105], [32, -106],
    [45, -96], [51, -82], [51, -59], [55, -46], [70, -35], [86, -22], [91, -9],
    [89, 5], [75, 27], [54, 56], [40, 78], [30, 91], [17, 94], [5, 87],
  ],
  B: [
    [0, 72], [0, 30], [-13, 9], [-43, 8], [-68, -7], [-71, -30], [-59, -49],
    [-31, -55], [-7, -44], [18, -55], [48, -63], [70, -49], [75, -23], [62, -2],
    [43, 12], [47, 35], [68, 53], [61, 76], [36, 88], [12, 91], [-4, 82],
  ],
}

export const arenas = Object.freeze({
  A: Object.freeze({ id: 'A', name: 'Sirkuit Dermaga', short: 'DERMAGA', color: '#ffdb08' }),
  B: Object.freeze({ id: 'B', name: 'Neon Ridge', short: 'NEON RIDGE', color: '#24e4ff' }),
})
export const arenaIds = Object.freeze(Object.keys(arenas))
const arenaKey = (id) => (arenas[String(id).toUpperCase()] ? String(id).toUpperCase() : 'A')
export const arenaInfo = (id) => arenas[arenaKey(id)]

function build(shape) {
  const curve = new CatmullRomCurve3(shape.map(([x, z]) => new Vector3(x, 0, z)), true)
  curve.arcLengthDivisions = 3500
  const scale = LAP / curve.getLength()
  const path = Array.from({ length: LAP * 4 }, (_, i) => curve.getPointAt(i / (LAP * 4)).multiplyScalar(scale))
  const knot = (i) => path[mod(i, path.length)]
  const points = path.map(({ x, z }, i) => {
    const dir = knot(i + 2).clone().sub(knot(i - 2)).normalize()
    const a = knot(i).clone().sub(knot(i - 8)).normalize()
    const b = knot(i + 8).clone().sub(knot(i)).normalize()
    return { x, z, dx: dir.x, dz: dir.z, curve: (a.x * b.z - a.z * b.x) / 2 }
  })
  return { path, points }
}

const tracks = Object.fromEntries(arenaIds.map((id) => [id, build(shapes[id])]))
let active = 'A'
export let path = tracks.A.path
let points = tracks.A.points

export function setArena(id) {
  const next = arenaKey(id)
  if (next === active) return active
  active = next
  path = tracks[next].path
  points = tracks[next].points
  return active
}
export const getArena = () => active

function sample(data, d, side = 0) {
  const ix = mod(d * 4, data.path.length),
    i = Math.floor(ix),
    t = ix - i
  const a = data.points[i],
    b = data.points[(i + 1) % data.points.length]
  const dx = a.dx + t * (b.dx - a.dx),
    dz = a.dz + t * (b.dz - a.dz)
  return {
    x: a.x + t * (b.x - a.x) - dz * side,
    z: a.z + t * (b.z - a.z) + dx * side,
    dx,
    dz,
    yaw: Math.atan2(-dx, -dz),
    curve: a.curve + t * (b.curve - a.curve),
  }
}

export function track(d, side = 0) {
  return sample({ path, points }, d, side)
}
export function arenaTrack(id, d, side = 0) {
  return sample(tracks[arenaKey(id)], d, side)
}
export const bend = (d) => points[mod(Math.round(d * 4), points.length)].curve
