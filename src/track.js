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
    [0, 105], [0, 45], [0, -25], [0, -95], [5, -124], [24, -144], [56, -148],
    [84, -134], [96, -104], [96, -68], [112, -46], [142, -32], [160, -8],
    [160, 32], [150, 76], [128, 112], [94, 134], [52, 138], [18, 132], [4, 120],
  ],
}

export const arenas = Object.freeze({
  A: Object.freeze({ id: 'A', name: 'Sirkuit Pelabuhan', short: 'PELABUHAN', color: '#37BD6B', length: 550, theme: 'harbor' }),
  B: Object.freeze({ id: 'B', name: 'New York City Night', short: 'NEW YORK NIGHT', color: '#F5B427', length: 820, theme: 'night' }),
})
export const arenaIds = Object.freeze(Object.keys(arenas))
const arenaKey = (id) => (Object.hasOwn(arenas, id) ? id : 'A')
export const arenaInfo = (id) => arenas[arenaKey(id ?? active)]
export const arenaLap = (id) => arenaInfo(id ?? active).length

function build(shape, length) {
  const curve = new CatmullRomCurve3(shape.map(([x, z]) => new Vector3(x, 0, z)), true)
  curve.arcLengthDivisions = Math.round(length * 8)
  const scale = length / curve.getLength()
  const path = Array.from({ length: length * 8 }, (_, i) => curve.getPointAt(i / (length * 8)).multiplyScalar(scale))
  const knot = (i) => path[mod(i, path.length)]
  const points = path.map(({ x, z }, i) => {
    const dir = knot(i + 4).clone().sub(knot(i - 4)).normalize()
    const a = knot(i).clone().sub(knot(i - 16)).normalize()
    const b = knot(i + 16).clone().sub(knot(i)).normalize()
    return { x, z, dx: dir.x, dz: dir.z, curve: (a.x * b.z - a.z * b.x) / 2 }
  })
  return { path, points, length }
}

const tracks = Object.fromEntries(arenaIds.map((id) => [id, build(shapes[id], arenas[id].length)]))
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
  const ix = mod(d * 8, data.path.length),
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
  return sample(tracks[active], d, side)
}
export function arenaTrack(id, d, side = 0) {
  return sample(tracks[arenaKey(id)], d, side)
}
export const bend = (d) => {
  const ix = mod(d * 8, points.length),
    i = Math.floor(ix),
    t = ix - i
  const a = points[i].curve,
    b = points[(i + 1) % points.length].curve
  return a + t * (b - a)
}
