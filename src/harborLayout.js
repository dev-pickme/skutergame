import { arenaLap, track } from './track.js'

// Pure deterministic 2D/3D spatial layout & zero-clipping validator for Sirkuit Pelabuhan.
// No DOM/WebGL dependencies so unit tests can audit every structure mathematically.

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function pointInPolygon(x, z, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

function pointSegDistSq(px, pz, ax, az, bx, bz) {
  const vx = bx - ax,
    vz = bz - az
  const lenSq = vx * vx + vz * vz
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0
  const dx = px - (ax + vx * t),
    dz = pz - (az + vz * t)
  return dx * dx + dz * dz
}

export function distToPolygonEdge(x, z, poly) {
  let best = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d2 = pointSegDistSq(x, z, poly[j][0], poly[j][1], poly[i][0], poly[i][1])
    if (d2 < best) best = d2
  }
  return Math.sqrt(best)
}

// 2D Oriented Bounding Box corners (rot = Y-axis Three.js yaw: local +X -> (cos, -sin), local +Z -> (sin, cos))
export function obbCorners(o, expand = 0) {
  const hw = o.hw + expand,
    hd = o.hd + expand
  const c = Math.cos(o.rot || 0),
    s = Math.sin(o.rot || 0)
  // Three.js Euler(0, yaw, 0): x' = x*cos(yaw) + z*sin(yaw), z' = -x*sin(yaw) + z*cos(yaw)
  const ux = c * hw,
    uz = -s * hw
  const vx = s * hd,
    vz = c * hd
  return [
    [o.x - ux - vx, o.z - uz - vz],
    [o.x + ux - vx, o.z + uz - vz],
    [o.x + ux + vx, o.z + uz + vz],
    [o.x - ux + vx, o.z - uz + vz],
  ]
}

// Exact 2D Separating Axis Theorem (SAT) overlap test for two OBBs with optional clearance margin.
export function obbIntersects(a, b, margin = 0) {
  // Fast bounding-circle reject
  const ra = Math.hypot(a.hw, a.hd)
  const rb = Math.hypot(b.hw, b.hd)
  const dx = a.x - b.x,
    dz = a.z - b.z
  if (dx * dx + dz * dz > (ra + rb + margin) * (ra + rb + margin)) return false

  const ca = obbCorners(a, margin * 0.5)
  const cb = obbCorners(b, margin * 0.5)
  const axes = [
    [Math.cos(a.rot || 0), -Math.sin(a.rot || 0)],
    [Math.sin(a.rot || 0), Math.cos(a.rot || 0)],
    [Math.cos(b.rot || 0), -Math.sin(b.rot || 0)],
    [Math.sin(b.rot || 0), Math.cos(b.rot || 0)],
  ]
  for (const [ax, az] of axes) {
    let minA = Infinity,
      maxA = -Infinity
    for (const [px, pz] of ca) {
      const p = px * ax + pz * az
      if (p < minA) minA = p
      if (p > maxA) maxA = p
    }
    let minB = Infinity,
      maxB = -Infinity
    for (const [px, pz] of cb) {
      const p = px * ax + pz * az
      if (p < minB) minB = p
      if (p > maxB) maxB = p
    }
    if (maxA <= minB || maxB <= minA) return false
  }
  return true
}

// Check distance from an OBB to a point (exact in OBB local frame)
export function pointToObbDist(px, pz, o) {
  const dx = px - o.x,
    dz = pz - o.z
  const c = Math.cos(o.rot || 0),
    s = Math.sin(o.rot || 0)
  // Inverse of yaw rotation: lx = dx*cos - dz*sin, lz = dx*sin + dz*cos
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  const cx = Math.max(0, Math.abs(lx) - o.hw)
  const cz = Math.max(0, Math.abs(lz) - o.hd)
  return Math.hypot(cx, cz)
}

export function loopDelta(a, b, lap) {
  let d = (a - b) % lap
  if (d > lap * 0.5) d -= lap
  if (d < -lap * 0.5) d += lap
  return d
}

// Main concrete harbor peninsula polygon (CCW / simple closed loop) carefully hugging the 550m Sirkuit Pelabuhan
// while providing grounded working quay aprons on West (container berth), North (hairpin grandstand), East (sweeper), and South.
export const PENINSULA_POLY = [
  [-42, -104],
  [-18, -104],
  [-18, -125],
  [4, -148],
  [58, -148],
  [78, -116],
  [84, -64],
  [118, -38],
  [126, -4],
  [120, 32],
  [96, 62],
  [68, 98],
  [46, 124],
  [-6, 122],
  [-18, 102],
  [-18, 70],
  [-42, 70],
]

// Attached concrete deep-water finger piers for East & North-East STS gantry cranes + South-West Lighthouse spit
export const FINGER_PIERS = [
  // East Deep-Water Container Pier (attached to East seawall at x=122..152)
  { id: 'pier-east', x: 136, z: -6, hw: 16, hd: 40, rot: 0 },
  // North-East Cargo Pier (attached cleanly north-east of the chicane)
  { id: 'pier-ne', x: 102, z: -96, hw: 20, hd: 22, rot: 0 },
  // South-West Lighthouse Breakwater Platform & Causeway
  { id: 'pier-lighthouse', x: -34, z: 118, hw: 12, hd: 12, rot: 0.25 },
  { id: 'causeway-lighthouse', x: -24, z: 110, hw: 9, hd: 3.5, rot: -0.55 },
  // South-West Harbor Master / Tugboat Timber & Concrete Jetty
  { id: 'pier-marina', x: -25, z: 82, hw: 7.5, hd: 3.2, rot: 0 },
]

// Distant coastal waterfront embankments / land peninsulas so every skyline high-rise stands on real land (never open water)
export const DISTANT_LANDS = [
  // Far East-Southeast Financial District Peninsula
  { id: 'land-east', x: 265, z: 45, hw: 78, hd: 165, rot: 0.14 },
  // Far North-East City Shoreline (strictly behind bridge z <= -230)
  { id: 'land-ne', x: 135, z: -295, hw: 155, hd: 58, rot: -0.06 },
  // Far North-West Port Headland (strictly behind bridge z <= -230)
  { id: 'land-nw', x: -195, z: -292, hw: 130, hd: 56, rot: 0.08 },
  // Far West Industrial Breakwater Shore
  { id: 'land-west', x: -255, z: 35, hw: 65, hd: 155, rot: -0.08 },
  // Far South Bay Island Promontory
  { id: 'land-south', x: 45, z: 278, hw: 155, hd: 55, rot: 0.04 },
]

export const BRIDGE_Z = -205

export function onAnyLandDeck(x, z, inset = 0) {
  if (pointInPolygon(x, z, PENINSULA_POLY)) {
    if (inset <= 0 || distToPolygonEdge(x, z, PENINSULA_POLY) >= inset) return true
  }
  for (const p of FINGER_PIERS) {
    if (pointToObbDist(x, z, { ...p, hw: Math.max(0.2, p.hw - inset), hd: Math.max(0.2, p.hd - inset) }) <= 1e-6) {
      return true
    }
  }
  return false
}

export function onDistantLand(x, z, inset = 4) {
  for (const land of DISTANT_LANDS) {
    if (pointToObbDist(x, z, { ...land, hw: land.hw - inset, hd: land.hd - inset }) <= 1e-6) return true
  }
  return false
}

export function buildHarborLayout(arena = 'A') {
  const lap = arenaLap(arena)
  const rnd = seeded(2026)

  // Sample track centerline every 1.0m for exact clearance checks
  const trackSamples = []
  for (let d = 0; d < lap; d += 1) {
    const p = track(d, 0)
    trackSamples.push({ d, x: p.x, z: p.z, yaw: p.yaw, curve: p.curve })
  }

  // Pit waiting bay exclusion zone (waiting scooters stand at d=10..16, side=+7.3)
  const pitWaitBoxes = [
    { x: 6.8, z: 68.7, hw: 3.4, hd: 7.5, rot: 0 },
  ]

  const minTrackDistForObb = (obb) => {
    let best = Infinity
    for (const s of trackSamples) {
      const dist = pointToObbDist(s.x, s.z, obb)
      if (dist < best) best = dist
    }
    return best
  }

  const obbCornersOnLand = (obb, inset = 0.8) => {
    for (const [cx, cz] of obbCorners(obb, 0)) {
      if (!onAnyLandDeck(cx, cz, inset)) return false
    }
    return onAnyLandDeck(obb.x, obb.z, inset)
  }

  const registry = []
  const tryPlace = (spec, { minTrack = 10.6, margin = 0.9, requireLand = false, requireWater = false, landInset = 0.8, allowSkyline = false } = {}) => {
    const obb = { x: spec.x, z: spec.z, hw: spec.hw, hd: spec.hd, rot: spec.rot || 0 }
    if (minTrackDistForObb(obb) < minTrack) return false
    for (const pb of pitWaitBoxes) {
      if (obbIntersects(obb, pb, 1.0)) return false
    }
    // Never clip Northern Cable-Stayed Bridge corridor (except bridge piers themselves)
    if (spec.kind !== 'bridge-pier') {
      const bridgeObb = { x: -35, z: BRIDGE_Z, hw: 285, hd: 11.5, rot: 0 }
      if (obbIntersects(obb, bridgeObb, 4.0)) return false
    }
    if (requireLand && !obbCornersOnLand(obb, landInset)) return false
    if (requireWater) {
      // Every corner + center must be strictly in open water outside the peninsula & finger piers
      for (const [cx, cz] of [...obbCorners(obb, 2.2), [obb.x, obb.z]]) {
        if (onAnyLandDeck(cx, cz, 0)) return false
      }
    }
    if (allowSkyline && !onDistantLand(obb.x, obb.z, Math.max(obb.hw, obb.hd) + 2)) return false

    for (const existing of registry) {
      // Allow cranes' elevated booms to overhang moored container ships (height > 17m vs ship cargo 9m),
      // while checking strict non-overlap for EVERY solid footprint!
      const isBoomShip =
        (spec.kind === 'crane-boom' && existing.kind === 'ship') ||
        (spec.kind === 'ship' && existing.kind === 'crane-boom')
      if (isBoomShip) continue
      const pairMargin = Math.max(margin, existing.margin || 0.6)
      if (obbIntersects(obb, existing, pairMargin)) return false
    }
    const entry = { ...spec, rot: spec.rot || 0, margin }
    registry.push(entry)
    return true
  }

  // 1. Bridge Piers (grounded in northern bay under bridge)
  const bridgePiers = [
    { id: 'bridge-pier-w', kind: 'bridge-pier', x: -150, z: BRIDGE_Z, hw: 7.5, hd: 11, rot: 0 },
    { id: 'bridge-pier-e', kind: 'bridge-pier', x: -20, z: BRIDGE_Z, hw: 7.5, hd: 11, rot: 0 },
    { id: 'bridge-pier-far-e', kind: 'bridge-pier', x: 110, z: BRIDGE_Z, hw: 7.5, hd: 11, rot: 0 },
  ]
  for (const bp of bridgePiers) tryPlace(bp, { minTrack: 20, margin: 2.0 })

  // 2. Main Pit Garage Complex (facing WEST toward the start/finish straight with generous 8m pit apron)
  const pitComplex = {
    id: 'pit-main',
    kind: 'pit',
    x: 20.5,
    z: 24,
    hw: 5.5, // includes cantilevered canopy overhang (building core 4.3m)
    hd: 24.5, // 49m long
    rot: 0,
    bays: 8,
  }
  tryPlace(pitComplex, { minTrack: 12.2, margin: 1.4, requireLand: true })

  // 3. Architectural Glazed Race Control & Timing Tower (right across from start grid & finish line!)
  const raceControl = {
    id: 'race-control',
    kind: 'race-control',
    x: 20.5,
    z: 59,
    hw: 4.8,
    hd: 5.6,
    rot: 0,
  }
  tryPlace(raceControl, { minTrack: 12.5, margin: 1.6, requireLand: true })

  // 4. Multi-Tier Covered Spectator Grandstands (3 key viewing zones)
  const grandstands = []
  const grandstandSpecs = [
    // Main West-Straight Inner Grandstand (faces west toward the high-speed straight)
    { id: 'gs-west', kind: 'grandstand', x: 19.5, z: -42, hw: 5.8, hd: 21.5, rot: 0, tiers: 7, banner: 'SPACE AVAILABLE' },
    // North Hairpin Outer Grandstand (faces south into the dramatic hairpin apex)
    { id: 'gs-north', kind: 'grandstand', x: 31, z: -138.5, hw: 18.5, hd: 5.5, rot: 0, faceSouth: true, tiers: 6, banner: 'IKLAN DISINI MURAH' },
    // East Sweeper Inner Grandstand (angled parallel to the fast eastern curve)
    { id: 'gs-east', kind: 'grandstand', x: 76, z: -4, hw: 5.8, hd: 16.5, rot: -0.18, faceEast: true, tiers: 6, banner: 'IKLAN DISINI MURAH' },
  ]
  for (const gs of grandstandSpecs) {
    if (tryPlace(gs, { minTrack: 11.4, margin: 1.6, requireLand: true })) grandstands.push(gs)
  }

  // 5. Infield Hospitality Pavilions & Broadcast TV Compound (OB Trucks + Tensile VIP Tents)
  const pavilions = []
  for (const spec of [
    { id: 'pav-1', kind: 'pavilion', x: 37.5, z: 32, hw: 6.2, hd: 7.5, rot: 0 },
    { id: 'pav-2', kind: 'pavilion', x: 37.5, z: 12, hw: 6.2, hd: 7.5, rot: 0 },
    { id: 'pav-3', kind: 'pavilion', x: 52.5, z: 30, hw: 5.5, hd: 6.5, rot: -0.52 },
    { id: 'ob-truck-1', kind: 'ob-truck', x: 35.5, z: 54, hw: 2.2, hd: 7.2, rot: 0.12 },
    { id: 'ob-truck-2', kind: 'ob-truck', x: 43.0, z: 52, hw: 2.2, hd: 6.8, rot: 0.12 },
    { id: 'medical-unit', kind: 'marshal', x: 25.0, z: 78.5, hw: 3.6, hd: 4.5, rot: 0.45 },
  ]) {
    if (tryPlace(spec, { minTrack: 11.2, margin: 1.4, requireLand: true })) pavilions.push(spec)
  }

  // 6. Grounded Panamax Ship-to-Shore (STS) Gantry Cranes (ALL 4 bogie wheels strictly on concrete quay/piers!)
  // Every crane boom is positioned directly over the moored vessels' flat cargo bays (well clear of aft bridge houses!)
  const cranes = []
  const craneSpecs = [
    // West Deep-Water Terminal Berth (rails at x=-31.5, booms reach WEST over ship-w1 & ship-w2 cargo bays)
    { id: 'crane-w1', x: -31.5, z: -58, rot: Math.PI, size: 0.88, hoistColor: 0x26588a },
    { id: 'crane-w2', x: -31.5, z: -28, rot: Math.PI, size: 0.90, hoistColor: 0xb64628 },
    { id: 'crane-w3', x: -31.5, z: 40, rot: Math.PI, size: 0.88, hoistColor: 0x1b6475 },
    // East Deep-Water Cargo Finger Pier (rails at x=138, booms reach EAST over ship-e1 cargo bays)
    { id: 'crane-e1', x: 138, z: -24, rot: 0, size: 0.86, hoistColor: 0xc96a24 },
    { id: 'crane-e2', x: 138, z: 4, rot: 0, size: 0.88, hoistColor: 0x245a88 },
    // North-East Cargo Finger Pier (boom reaches EAST-NORTHEAST over loading zone)
    { id: 'crane-ne', x: 103, z: -96, rot: 0.35, size: 0.84, hoistColor: 0x1f6b5c },
  ]
  for (const c of craneSpecs) {
    const portalObb = {
      id: c.id,
      kind: 'crane',
      x: c.x,
      z: c.z,
      hw: 7.4 * c.size,
      hd: 7.4 * c.size,
      rot: c.rot,
      size: c.size,
      hoistColor: c.hoistColor,
    }
    const boomCenterU = 8.0 * c.size
    const bx = c.x + boomCenterU * Math.cos(c.rot)
    const bz = c.z - boomCenterU * Math.sin(c.rot)
    const boomObb = {
      id: c.id + '-boom',
      kind: 'crane-boom',
      parentId: c.id,
      x: bx,
      z: bz,
      hw: 26.5 * c.size,
      hd: 3.8 * c.size,
      rot: c.rot,
    }
    // Boom must NEVER invade track corridor (minTrack >= 11.5m) or hit any already-placed building/crane
    if (minTrackDistForObb(boomObb) < 11.5) continue
    if (registry.some((r) => r.kind !== 'ship' && obbIntersects(boomObb, r, 0.8))) continue
    // Check portal base is solidly on concrete deck with safe track distance
    if (!tryPlace(portalObb, { minTrack: 16.0, margin: 1.5, requireLand: true, landInset: 0.4 })) continue
    registry.push({ ...boomObb, margin: 0.8 })
    cranes.push(c)
  }

  // 7. Moored Deep-Water Ocean Container Vessels & Harbor Tugboat (strictly in open water >= 4m outside quay wall!)
  const ships = []
  const shipSpecs = [
    // West Terminal Berth North Ship (aft bridge at z=-11; cargo bays z=-62..-18 directly under crane-w1 & crane-w2)
    { id: 'ship-w1', kind: 'ship', x: -57, z: -38, hw: 9.2, hd: 41, rot: 0, hull: 0x1e2c3d, accent: 0x9c321e },
    // West Terminal Berth South Ship (rot=PI -> aft bridge at z=+25; cargo bays z=+34..+74 under crane-w3)
    { id: 'ship-w2', kind: 'ship', x: -57, z: 52, hw: 9.2, hd: 36, rot: Math.PI, hull: 0x1c3544, accent: 0xb24322 },
    // East Pier Deep-Water Vessel (aft bridge at z=+21; cargo bays z=-30..+12 directly under crane-e1 & crane-e2)
    { id: 'ship-e1', kind: 'ship', x: 168, z: -6, hw: 9.2, hd: 41, rot: 0, hull: 0x222c38, accent: 0x8d2d1d },
    // Distant South-East Shipping Channel Vessel
    { id: 'ship-se', kind: 'ship', x: 138, z: 122, hw: 9.2, hd: 38, rot: -0.42, hull: 0x1e2937, accent: 0xa23a22 },
  ]
  for (const s of shipSpecs) {
    if (tryPlace(s, { minTrack: 26, margin: 3.0, requireWater: true })) ships.push(s)
  }

  // Harbor Patrol / Tugboat moored neatly in the South-West Marina Basin alongside pier-marina
  const tugboats = []
  const tugSpec = { id: 'tug-sw', kind: 'tugboat', x: -37.5, z: 91, hw: 3.4, hd: 8.2, rot: 0.28 }
  if (tryPlace(tugSpec, { minTrack: 22, margin: 2.0, requireWater: true })) tugboats.push(tugSpec)

  // 8. Coastal Harbor Lighthouse & Vessel Traffic Control (VTC) Tower on South-West Breakwater Spit
  const landmarks = []
  const lighthouseSpec = { id: 'lighthouse-sw', kind: 'lighthouse', x: -34, z: 118, hw: 4.5, hd: 4.5, rot: 0 }
  if (tryPlace(lighthouseSpec, { minTrack: 24, margin: 2.0, requireLand: true, landInset: 1.5 })) {
    landmarks.push(lighthouseSpec)
  }

  // 9. Organized Intermodal Shipping Container Yard (clean parallel terminal blocks with driving aisles!)
  // Every single stack is OBB-validated against track, pit complex, grandstands, pavilions, and cranes.
  const containers = []
  const containerPalette = [0xa43b24, 0x245685, 0x1a6274, 0xb65826, 0x4b5664, 0xc77728, 0xdce2e8] // includes white reefers
  const yardBlocks = [
    // Infield North-Central Container Terminal (clean parallel rows with 5m central aisle!)
    { cols: [31.5, 35.5, 42.5, 46.5], zs: [-92, -78.5, -65, -51.5, -38, -24.5, -11], maxH: 3 },
    // Infield East-Central Container Block (south of chicane, west of East grandstand)
    { cols: [56, 60.2, 64.4], zs: [-26, -12.5, 1, 14.5], maxH: 3 },
    // West Working Terminal Yard Staging (behind cranes, safely west of west promenade x <= -19.5)
    { cols: [-22.5, -26.5], zs: [-92, -78.5, -43, -8, 12, 26, 56], maxH: 2 },
    // North-East Finger Pier Container Staging
    { cols: [88, 92.2], zs: [-108, -94.5, -81], maxH: 2 },
    // East Pier Staging behind East STS Cranes
    { cols: [125.5], zs: [-38, -10, 18], maxH: 2 },
  ]
  let cIdx = 0
  for (const block of yardBlocks) {
    for (const x of block.cols) {
      for (const z of block.zs) {
        // Leave occasional realistic yard gaps / reach-stacker spaces
        if (rnd() < 0.14) continue
        const spec = {
          id: 'cont-' + cIdx++,
          kind: 'container',
          x,
          z,
          hw: 1.32,
          hd: 5.95,
          rot: 0,
          tiers: 1 + Math.floor(rnd() * block.maxH),
          colors: [
            containerPalette[Math.floor(rnd() * containerPalette.length)],
            containerPalette[Math.floor(rnd() * containerPalette.length)],
            containerPalette[Math.floor(rnd() * containerPalette.length)],
          ],
        }
        if (tryPlace(spec, { minTrack: 11.4, margin: 0.75, requireLand: true, landInset: 1.0 })) {
          containers.push(spec)
        }
      }
    }
  }

  // 10. High-Mast Port Floodlight Towers (illuminating container yard & paddock, strictly OBB-validated)
  const floodMasts = []
  for (const [i, [x, z]] of [
    [29, -92],
    [51, -68],
    [51, -18],
    [66, 16],
    [52, 44],
    [-21, -54],
    [-21, 18],
    [125, -40],
    [125, 24],
    [14, -138],
    [50, -138],
  ].entries()) {
    const spec = { id: 'mast-' + i, kind: 'flood-mast', x, z, hw: 1.2, hd: 1.2, rot: 0, height: 22 }
    if (tryPlace(spec, { minTrack: 11.5, margin: 1.2, requireLand: true, landInset: 1.2 })) {
      floodMasts.push(spec)
    }
  }

  // 11. Coastal Palms & Promenade Planter Islands
  // Frond radius is 2.4m; requiring minTrack >= 10.9m + hw=hd=2.45m means outer frond tips stay >= 8.45m
  // from track centerline (well clear of 6.12m catch fence & 6.95m light poles — ZERO leaf clipping!).
  const palms = []
  const palmCandidates = [
    // West Coastal Waterfront Promenade (at x=-13.8, cleanly between track -7m and crane back-reach -17.5m!)
    [-13.8, -98], [-13.8, -76], [-13.8, -42], [-13.8, -4], [-13.8, 16], [-13.8, 56], [-13.8, 78], [-13.8, 96],
    // South & South-East Waterfront Promenade
    [2, 117], [18, 118], [38, 119], [58, 100], [74, 80], [88, 60], [104, 40], [116, 16], [118, -18], [108, -46],
    // North Promenade & Paddock Boulevards
    [-4, -136], [10, -142], [54, -142], [70, -118], [76, -86],
    // Infield Paddock Landscaping Islands
    [27.5, 42], [27.5, 10], [27.5, -14], [47.5, 38], [46, 2], [65, 36], [56, 62], [32, 70], [18, 86],
  ]
  for (const [i, [x, z]] of palmCandidates.entries()) {
    const spec = {
      id: 'palm-' + i,
      kind: 'palm',
      x,
      z,
      hw: 2.35,
      hd: 2.35,
      rot: i * 0.5,
      height: 6.0 + (i % 4) * 0.95,
      leanX: Math.sin(i * 2.1) * 0.42,
      leanZ: Math.cos(i * 1.7) * 0.42,
    }
    if (tryPlace(spec, { minTrack: 9.8, margin: 0.7, requireLand: true, landInset: 1.4 })) {
      palms.push(spec)
    }
  }

  // 12. Floating Harbor Channel Navigation Buoys (strictly in open water, clear of piers, ships & bridge!)
  const buoys = []
  for (const [i, [x, z, red]] of [
    [-76, -86, true],
    [-82, -8, false],
    [-74, 72, true],
    [-58, 134, false],
    [136, 68, true],
    [164, -76, false],
    [66, -172, true],
  ].entries()) {
    const spec = { id: 'buoy-' + i, kind: 'buoy', x, z, hw: 1.5, hd: 1.5, rot: 0, red }
    if (tryPlace(spec, { minTrack: 24, margin: 4.0, requireWater: true })) buoys.push(spec)
  }

  // 13. Distant Waterfront City Skyline Towers (every tower strictly grounded on DISTANT_LANDS & zero overlap!)
  const skylineTowers = []
  const skylinePalette = [0xa8b5c4, 0x8e99a8, 0xc4c9d0, 0x9aa8b8, 0x7e8c9e]
  const skylineAttempts = 460
  for (let i = 0; i < skylineAttempts; i++) {
    const land = DISTANT_LANDS[i % DISTANT_LANDS.length]
    const lx = (rnd() * 2 - 1) * (land.hw - 12)
    const lz = (rnd() * 2 - 1) * (land.hd - 12)
    const c = Math.cos(land.rot),
      s = Math.sin(land.rot)
    const x = land.x + lx * c + lz * s
    const z = land.z - lx * s + lz * c
    const w = 9 + rnd() * 11
    const d = 9 + rnd() * 10
    const distFromCenter = Math.hypot(x - 45, z)
    const h = 14 + Math.pow(rnd(), 1.95) * (distFromCenter < 290 ? 64 : 82)
    const kind = i % 5 === 0 ? 'round' : i % 5 === 1 ? 'oct' : 'chamfer'
    const yaw = land.rot + (i % 2) * (Math.PI * 0.5)
    const spec = {
      id: 'sky-' + i,
      kind: 'skyline',
      shape: kind,
      x,
      z,
      hw: w * 0.5,
      hd: d * 0.5,
      w,
      d,
      h,
      rot: yaw,
      tint: skylinePalette[i % skylinePalette.length],
      hasSetback: h > 28,
      setbackH: 7 + rnd() * 16,
      setbackWedge: i % 3 === 0,
      hasCrown: i % 2 === 0,
      hasMast: h > 34 && i % 3 === 0,
    }
    if (tryPlace(spec, { minTrack: 65, margin: 3.4, allowSkyline: true })) {
      skylineTowers.push(spec)
    }
  }

  // 14. Trackside Gantry Arches & Non-Clipping Pole/Flag Stations
  const archDs = [0, Math.round(lap * 0.22), Math.round(lap * 0.48), Math.round(lap * 0.76)]
  const archSpecs = archDs.map((d, idx) => ({
    d,
    // ONLY the Start/Finish gate (d === 0) displays SKUTERRAN!
    // All other overhead arches alternate IKLAN DISINI MURAH / SPACE AVAILABLE.
    label: d === 0 ? 'SKUTERRAN' : idx % 2 === 1 ? 'IKLAN DISINI MURAH' : 'SPACE AVAILABLE',
  }))

  const poleStations = []
  let flagIdx = 0
  for (let d = 5; d < lap; d += 14) {
    // Never place poles or flags within +-8.5m of any overhead gantry arch!
    if (archDs.some((ad) => Math.abs(loopDelta(d, ad, lap)) < 8.5)) continue
    const s = Math.floor(d / 14) % 2 === 0 ? 1 : -1
    const base = track(d, 6.95 * s)
    const flagPos = track(d, 7.12 * s)
    // Skip flags inside waiting pit scooter bay (d in [5..22] on inner right side s=+1)
    const inPitWait = s > 0 && d >= 5 && d <= 22
    // Verify pole & flag do not clip another track section on tight hairpins or any environment object
    const poleObb = { x: base.x, z: base.z, hw: 0.45, hd: 0.45, rot: base.yaw }
    const flagObb = { x: flagPos.x, z: flagPos.z, hw: 0.7, hd: 0.7, rot: base.yaw }
    const hitsEnv = registry.some((r) => obbIntersects(poleObb, r, 0.35) || obbIntersects(flagObb, r, 0.35))
    if (hitsEnv) continue

    const hasFlag = !inPitWait && Math.abs(base.curve) < 0.022
    const flagVariant = flagIdx % 2 === 0 ? 'IKLAN DISINI MURAH' : 'SPACE AVAILABLE'
    if (hasFlag) flagIdx++
    poleStations.push({
      d,
      s,
      hasFlag,
      flagVariant,
      hasLamp: true,
    })
  }

  // 15. Coastal Granite Riprap Boulders along the Peninsula Outer Waterline (strictly outside seawall & piers!)
  const boulders = []
  for (let i = 0; i < PENINSULA_POLY.length; i++) {
    const [ax, az] = PENINSULA_POLY[i]
    const [bx, bz] = PENINSULA_POLY[(i + 1) % PENINSULA_POLY.length]
    const segLen = Math.hypot(bx - ax, bz - az)
    // Outward normal for CCW polygon (verified by checking test point not inside polygon)
    let nx = -(bz - az) / segLen,
      nz = (bx - ax) / segLen
    const mx = (ax + bx) * 0.5,
      mz = (az + bz) * 0.5
    if (pointInPolygon(mx + nx * 1.5, mz + nz * 1.5, PENINSULA_POLY)) {
      nx = -nx
      nz = -nz
    }
    // Skip main vertical working cargo berth wall (x=-42) where ships moor against rubber marine fenders
    if (Math.abs(ax - -42) < 1 && Math.abs(bx - -42) < 1) continue
    const steps = Math.max(1, Math.floor(segLen / 5.5))
    for (let k = 1; k < steps; k++) {
      const t = k / steps
      const rx = ax + (bx - ax) * t + nx * (1.85 + rnd() * 0.9)
      const rz = az + (bz - az) * t + nz * (1.85 + rnd() * 0.9)
      if (onAnyLandDeck(rx, rz, 0)) continue
      const sz = 1.05 + rnd() * 0.95
      const bObb = { x: rx, z: rz, hw: sz * 0.75, hd: sz * 0.75, rot: rnd() * Math.PI }
      if (registry.some((r) => obbIntersects(bObb, r, 1.0))) continue
      boulders.push({ x: rx, z: rz, sz, yaw: bObb.rot, dark: k % 2 === 0 })
    }
  }

  return {
    arena,
    lap,
    peninsulaPoly: PENINSULA_POLY,
    fingerPiers: FINGER_PIERS,
    distantLands: DISTANT_LANDS,
    bridgeZ: BRIDGE_Z,
    pitComplex,
    raceControl,
    grandstands,
    pavilions,
    cranes,
    ships,
    tugboats,
    landmarks,
    containers,
    floodMasts,
    palms,
    buoys,
    skylineTowers,
    archSpecs,
    poleStations,
    boulders,
    registry,
  }
}

// Programmatic auditor used in unit tests to guarantee 0 track clips, 0 object clips, and 0 floating structures!
export function auditHarborLayout(arena = 'A') {
  const layout = buildHarborLayout(arena)
  const lap = layout.lap
  const trackSamples = []
  for (let d = 0; d < lap; d += 0.5) trackSamples.push(track(d, 0))

  const trackClips = []
  const envClips = []
  const floatingStructures = []
  const groundedShips = []
  const skylineOffLand = []
  const poleArchClips = []
  const trackOffDeck = []

  // Verify every meter of track + outer barriers (+-7.2m) rests squarely on solid peninsula concrete!
  for (let d = 0; d < lap; d += 2) {
    for (const s of [-7.2, 0, 7.2]) {
      const p = track(d, s)
      if (!onAnyLandDeck(p.x, p.z, 0.2)) {
        trackOffDeck.push({ d, s, x: +p.x.toFixed(1), z: +p.z.toFixed(1) })
      }
    }
  }

  // Verify every registered structure clears the entire 550m track (barrier edge is 6.12m, poles 6.95m)
  let minTrackClearance = Infinity
  for (const item of layout.registry) {
    let best = Infinity
    for (const s of trackSamples) {
      const dist = pointToObbDist(s.x, s.z, item)
      if (dist < best) best = dist
    }
    if (best < minTrackClearance) minTrackClearance = best
    const req = item.kind === 'palm' ? 9.5 : 10.2
    if (best < req) trackClips.push({ id: item.id, kind: item.kind, dist: +best.toFixed(2) })

    // Verify grounded structures rest strictly on land deck
    if (['pit', 'race-control', 'grandstand', 'pavilion', 'ob-truck', 'marshal', 'crane', 'container', 'flood-mast', 'palm', 'lighthouse'].includes(item.kind)) {
      for (const [cx, cz] of obbCorners(item, 0)) {
        if (!onAnyLandDeck(cx, cz, 0)) {
          floatingStructures.push({ id: item.id, kind: item.kind, cx: +cx.toFixed(1), cz: +cz.toFixed(1) })
          break
        }
      }
    }
    // Verify ships, tugboats & buoys sit strictly in open water (never clipping seawall/piers!)
    if (['ship', 'tugboat', 'buoy'].includes(item.kind)) {
      for (const [cx, cz] of obbCorners(item, 0)) {
        if (onAnyLandDeck(cx, cz, 0)) {
          groundedShips.push({ id: item.id, kind: item.kind, cx: +cx.toFixed(1), cz: +cz.toFixed(1) })
          break
        }
      }
    }
    // Verify skyline towers sit strictly on distant coastal landmasses (never standing in open water!)
    if (item.kind === 'skyline') {
      if (!onDistantLand(item.x, item.z, 0)) {
        skylineOffLand.push({ id: item.id, x: +item.x.toFixed(1), z: +item.z.toFixed(1) })
      }
    }
  }

  // Verify ZERO pairwise 3D OBB overlaps across all registered environment structures!
  for (let i = 0; i < layout.registry.length; i++) {
    for (let j = i + 1; j < layout.registry.length; j++) {
      const a = layout.registry[i],
        b = layout.registry[j]
      // Skip a crane's own overhead boom paired with its own supporting portal legs
      if (a.parentId === b.id || b.parentId === a.id) continue
      // Overhead crane booms (+16m) intentionally overhang moored ships' flat cargo decks (+7m)
      const isBoomShip =
        (a.kind === 'crane-boom' && b.kind === 'ship') ||
        (a.kind === 'ship' && b.kind === 'crane-boom')
      if (isBoomShip) continue
      if (obbIntersects(a, b, 0.05)) {
        envClips.push({ a: a.id, b: b.id })
      }
    }
  }

  // Verify no pole/flag clips any overhead arch
  const archDs = layout.archSpecs.map((a) => a.d)
  for (const ps of layout.poleStations) {
    for (const ad of archDs) {
      if (Math.abs(loopDelta(ps.d, ad, lap)) < 8.0) {
        poleArchClips.push({ poleD: ps.d, archD: ad })
      }
    }
  }

  return {
    totalStructures: layout.registry.length,
    counts: {
      grandstands: layout.grandstands.length,
      pavilions: layout.pavilions.length,
      cranes: layout.cranes.length,
      ships: layout.ships.length,
      tugboats: layout.tugboats.length,
      containers: layout.containers.length,
      floodMasts: layout.floodMasts.length,
      palms: layout.palms.length,
      skylineTowers: layout.skylineTowers.length,
      poles: layout.poleStations.length,
      boulders: layout.boulders.length,
    },
    minTrackClearance: +minTrackClearance.toFixed(2),
    trackClips,
    envClips,
    floatingStructures,
    groundedShips,
    skylineOffLand,
    poleArchClips,
    trackOffDeck,
    archLabels: layout.archSpecs.map((a) => ({ d: a.d, label: a.label })),
  }
}
