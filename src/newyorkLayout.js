import { arenaLap, arenaTrack } from './track.js'
import { obbIntersects, pointToObbDist, loopDelta } from './harborLayout.js'

// Pure deterministic 2D/3D spatial layout & zero-clipping validator for Arena B: New York City Night (820m).
// Zero DOM/WebGL dependencies so unit tests audit every building, billboard, taxi, tree, and pole mathematically.

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export const NYC_BRIDGE_Z = -245

export function buildNewYorkLayout(arena = 'B') {
  const lap = arenaLap(arena)
  const rnd = seeded(9091)

  const trackSamples = []
  for (let d = 0; d < lap; d += 1) {
    const p = arenaTrack(arena, d, 0)
    trackSamples.push({ d, x: p.x, z: p.z, yaw: p.yaw, curve: p.curve })
  }

  // Waiting pit scooters sit at d = 10..16, side = +7.3
  const pitWaitCenter = arenaTrack(arena, 13, 7.3)
  const pitWaitBoxes = [
    { x: pitWaitCenter.x, z: pitWaitCenter.z, hw: 3.6, hd: 8.0, rot: pitWaitCenter.yaw },
  ]

  const minTrackDistForObb = (obb) => {
    let best = Infinity
    for (const s of trackSamples) {
      const dist = pointToObbDist(s.x, s.z, obb)
      if (dist < best) best = dist
    }
    return best
  }

  const registry = []
  const tryPlace = (spec, { minTrack = 11.2, margin = 1.1 } = {}) => {
    const obb = { x: spec.x, z: spec.z, hw: spec.hw, hd: spec.hd, rot: spec.rot || 0 }
    if (minTrackDistForObb(obb) < minTrack) return false
    for (const pb of pitWaitBoxes) {
      if (obbIntersects(obb, pb, 1.2)) return false
    }
    if (spec.kind !== 'bridge-pier') {
      const bridgeObb = { x: 65, z: NYC_BRIDGE_Z, hw: 340, hd: 12.5, rot: 0 }
      if (obbIntersects(obb, bridgeObb, 4.0)) return false
    }
    for (const existing of registry) {
      const pairMargin = Math.max(margin, existing.margin || 0.8)
      if (obbIntersects(obb, existing, pairMargin)) return false
    }
    const entry = { ...spec, rot: spec.rot || 0, margin }
    registry.push(entry)
    return true
  }

  // 1. Suspension Bridge Towers across the Northern Manhattan Night Horizon
  for (const [idx, px] of [-95, 65, 225].entries()) {
    tryPlace({ id: 'ny-bridge-pier-' + idx, kind: 'bridge-pier', x: px, z: NYC_BRIDGE_Z, hw: 8, hd: 11, rot: 0 }, { minTrack: 24, margin: 2.0 })
  }

  // 2. Main NYC Pit Complex & Neon Broadcast Race Control Tower (facing Broadway straight x=0)
  const pitComplex = {
    id: 'ny-pit-main',
    kind: 'pit',
    x: 20.5,
    z: 36,
    hw: 5.5,
    hd: 24.5,
    rot: 0,
    bays: 8,
  }
  tryPlace(pitComplex, { minTrack: 12.2, margin: 1.8 })

  const raceControl = {
    id: 'ny-race-control',
    kind: 'race-control',
    x: 20.5,
    z: 74,
    hw: 4.8,
    hd: 5.8,
    rot: 0,
  }
  tryPlace(raceControl, { minTrack: 12.5, margin: 1.8 })

  // 3. Covered Urban Street-Circuit Spectator Grandstands (3 key Manhattan viewing zones)
  const grandstands = []
  for (const gs of [
    { id: 'ny-gs-west', kind: 'grandstand', x: 20.5, z: -42, hw: 5.8, hd: 21.5, rot: 0, tiers: 7, banner: 'SPACE AVAILABLE' },
    { id: 'ny-gs-north', kind: 'grandstand', x: 48, z: -177, hw: 19.5, hd: 5.6, rot: 0, faceSouth: true, tiers: 6, banner: 'IKLAN DISINI MURAH' },
    { id: 'ny-gs-east', kind: 'grandstand', x: 146, z: 22, hw: 5.8, hd: 18.0, rot: -0.04, faceEast: true, tiers: 6, banner: 'SPACE AVAILABLE' },
  ]) {
    if (tryPlace(gs, { minTrack: 11.4, margin: 2.0 })) grandstands.push(gs)
  }

  // 4. Iconic Hero NYC Landmarks: Empire State Art Deco Spire & Chrysler Sunburst Crown Tower!
  const landmarks = []
  for (const lm of [
    { id: 'empire-spire', kind: 'empire', x: 64, z: -30, hw: 16.5, hd: 16.5, h: 146, rot: 0, accent: 0x37bd6b },
    { id: 'chrysler-crown', kind: 'chrysler', x: 108, z: 54, hw: 14.0, hd: 14.0, h: 126, rot: 0.08, accent: 0xf5b427 },
  ]) {
    if (tryPlace(lm, { minTrack: 16.0, margin: 4.5 })) landmarks.push(lm)
  }

  // 5. Times Square Neon Media Towers (towering corner skyscrapers with massive glowing LED billboards facing the track!)
  const billboardVariants = ['IKLAN DISINI MURAH', 'SPACE AVAILABLE', 'NYC NIGHT', 'TIMES SQUARE']
  const mediaTowers = []
  const mediaCandidates = [
    // West Broadway Times Square Canyon (directly facing east toward main straight x=0!)
    { x: -24, z: 92, hw: 9.5, hd: 12.5, h: 74, face: 'east', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    { x: -24, z: 52, hw: 9.5, hd: 13.0, h: 86, face: 'east', b1: 'SPACE AVAILABLE', b2: 'TIMES SQUARE' },
    { x: -24, z: 10, hw: 9.5, hd: 13.0, h: 92, face: 'east', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    { x: -24, z: -32, hw: 9.5, hd: 12.5, h: 78, face: 'east', b1: 'SPACE AVAILABLE', b2: 'TIMES SQUARE' },
    { x: -24, z: -74, hw: 9.5, hd: 12.5, h: 88, face: 'east', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    { x: -22, z: -118, hw: 9.0, hd: 11.5, h: 68, face: 'east', b1: 'SPACE AVAILABLE', b2: 'TIMES SQUARE' },
    // Infield Broadway Corner & Midtown Plaza Neon Towers
    { x: 38, z: 108, hw: 9.5, hd: 10.5, h: 68, face: 'south', b1: 'SPACE AVAILABLE', b2: 'NYC NIGHT' },
    { x: 64, z: 106, hw: 10.0, hd: 11.0, h: 78, face: 'south', b1: 'IKLAN DISINI MURAH', b2: 'TIMES SQUARE' },
    { x: 60, z: 26, hw: 10.5, hd: 12.0, h: 84, face: 'west', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    { x: 74, z: -88, hw: 9.5, hd: 10.5, h: 74, face: 'east', b1: 'SPACE AVAILABLE', b2: 'TIMES SQUARE' },
    // East Avenue Outer Neon Wall (facing west toward the Park Ave backstretch!)
    { x: 196, z: -8, hw: 10.0, hd: 13.0, h: 82, face: 'west', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    { x: 196, z: 34, hw: 10.0, hd: 13.0, h: 90, face: 'west', b1: 'SPACE AVAILABLE', b2: 'TIMES SQUARE' },
    { x: 186, z: 80, hw: 9.5, hd: 12.0, h: 76, face: 'west', b1: 'IKLAN DISINI MURAH', b2: 'NYC NIGHT' },
    // South Broadway Entry Outer Neon Towers
    { x: 48, z: 174, hw: 12.0, hd: 9.5, h: 76, face: 'north', b1: 'SPACE AVAILABLE', b2: 'NYC NIGHT' },
    { x: 96, z: 172, hw: 11.5, hd: 9.5, h: 84, face: 'north', b1: 'IKLAN DISINI MURAH', b2: 'TIMES SQUARE' },
  ]
  for (const [idx, mt] of mediaCandidates.entries()) {
    const spec = {
      id: 'ny-media-' + idx,
      kind: 'media-tower',
      ...mt,
      rot: 0,
      tint: [0x2a3548, 0x222c3e, 0x343f54, 0x283244][idx % 4],
      neonCol: [0x00e5ff, 0xff2e88, 0xf5b427, 0x37bd6b][idx % 4],
    }
    if (tryPlace(spec, { minTrack: 12.2, margin: 2.2 })) mediaTowers.push(spec)
  }

  // 6. Manhattan Mid-Rise Brick Brownstones & Classic Lofts (with Rooftop Water Towers + Warm Ground Storefronts!)
  const midrises = []
  const midriseCandidates = [
    // Infield cross-avenue Manhattan blocks
    [42, 66, 8.5, 10.0, 26], [42, -4, 8.5, 11.0, 32], [44, -84, 9.0, 10.5, 28],
    [76, 68, 9.5, 10.5, 34], [98, 98, 9.0, 9.5, 28], [108, 6, 9.5, 11.0, 38],
    [106, -24, 8.5, 9.5, 30], [74, 4, 8.5, 9.5, 36],
    // Outer Manhattan avenues & side blocks
    [-22, 134, 9.0, 10.0, 30], [-48, 100, 10.0, 12.0, 46], [-48, 56, 10.0, 12.0, 52],
    [-48, 10, 10.0, 12.0, 58], [-48, -36, 10.0, 12.0, 48], [-48, -82, 10.0, 12.0, 44],
    [-46, -130, 10.0, 11.5, 38], [-10, -168, 10.0, 9.5, 34], [102, -166, 10.5, 9.5, 42],
    [136, -124, 10.5, 11.0, 48], [134, -84, 10.0, 11.0, 40], [176, -54, 10.0, 10.5, 44],
    [164, 128, 10.5, 10.5, 40], [130, 162, 11.0, 9.5, 36], [4, 168, 10.5, 9.5, 34],
  ]
  for (const [idx, [x, z, hw, hd, h]] of midriseCandidates.entries()) {
    const spec = {
      id: 'ny-mid-' + idx,
      kind: 'midrise',
      x,
      z,
      hw,
      hd,
      h,
      rot: 0,
      brick: idx % 3 !== 0,
      hasWaterTower: idx % 2 === 0,
      tint: [0x5a3d35, 0x483834, 0x3b4454, 0x62473a][idx % 4],
    }
    if (tryPlace(spec, { minTrack: 12.0, margin: 2.0 })) midrises.push(spec)
  }

  // 7. Classic NYC Yellow Checker Cabs parked cleanly on side streets & avenues (strictly clear of track barriers!)
  const taxis = []
  for (const [idx, [x, z, rot]] of [
    [-12.2, 72, Math.PI],
    [-12.2, 30, Math.PI],
    [-12.2, -12, Math.PI],
    [-12.2, -56, Math.PI],
    [-12.2, -98, Math.PI],
    [13.0, 102, 0],
    [13.0, -76, 0],
    [30, -138, Math.PI / 2],
    [68, -136, Math.PI / 2],
    [120, -68, -0.5],
    [186, 12, 0],
    [184, 58, 0.15],
    [72, 162, -Math.PI / 2],
    [26, 160, -Math.PI / 2],
  ].entries()) {
    const spec = { id: 'ny-taxi-' + idx, kind: 'taxi', x, z, hw: 1.05, hd: 2.35, rot }
    if (tryPlace(spec, { minTrack: 10.6, margin: 1.2 })) taxis.push(spec)
  }

  // 8. Iconic NYC Subway Entrance Kiosks (wrought-iron green rail + glowing green subway globes on sidewalks!)
  const subways = []
  for (const [idx, [x, z, rot]] of [
    [-11.8, 108, 0],
    [-11.8, 44, 0],
    [-11.8, -42, 0],
    [13.2, -6, Math.PI],
    [82, -112, Math.PI / 2],
    [154, 62, 0.25],
    [42, 128, -Math.PI / 2],
  ].entries()) {
    const spec = { id: 'ny-sub-' + idx, kind: 'subway', x, z, hw: 1.3, hd: 2.6, rot }
    if (tryPlace(spec, { minTrack: 10.6, margin: 1.2 })) subways.push(spec)
  }

  // 9. Central Park Edge & Manhattan Avenue Uplighted Urban Trees (strictly >= 10.5m from track centerline!)
  const trees = []
  const treeCandidates = [
    // Central Park South Uptown Sweeper Avenue
    [22, -124], [38, -132], [56, -134], [74, -126], [84, -108],
    [22, -166], [76, -164], [108, -142], [116, -98],
    // Midtown Boulevard Planters
    [28, 8], [28, -14], [32, 92], [86, 120], [116, 108], [134, 82], [148, -12],
    [-12.2, 84], [-12.2, -26], [-12.2, -84], [184, -30], [174, 102], [18, 152],
  ]
  for (const [idx, [x, z]] of treeCandidates.entries()) {
    const spec = { id: 'ny-tree-' + idx, kind: 'tree', x, z, hw: 2.2, hd: 2.2, rot: idx * 0.6, height: 5.8 + (idx % 3) * 1.1 }
    if (tryPlace(spec, { minTrack: 10.2, margin: 0.9 })) trees.push(spec)
  }

  // 10. Dense Illuminated Manhattan Night Skyline (360-degree outer high-rises, ZERO overlap!)
  const skylineTowers = []
  const skylineTints = [0x6e7d94, 0x5c6a80, 0x8290a6, 0x4e5c72, 0x76859b]
  for (let i = 0; i < 420; i++) {
    const ang = (i / 420) * Math.PI * 2 + rnd() * 0.08
    const rad = 185 + rnd() * 210
    const x = 75 + Math.cos(ang) * rad
    const z = -5 + Math.sin(ang) * rad
    const w = 11 + rnd() * 14
    const d = 11 + rnd() * 14
    const h = 24 + Math.pow(rnd(), 1.75) * 98
    const shape = i % 6 === 0 ? 'round' : i % 6 === 1 ? 'oct' : 'chamfer'
    const spec = {
      id: 'ny-sky-' + i,
      kind: 'skyline',
      shape,
      x,
      z,
      hw: w * 0.5,
      hd: d * 0.5,
      w,
      d,
      h,
      rot: (i % 2) * (Math.PI * 0.5),
      tint: skylineTints[i % skylineTints.length],
      hasSetback: h > 42,
      setbackH: 10 + rnd() * 22,
      setbackWedge: i % 3 === 0,
      hasSpire: h > 56 && i % 3 === 0,
      beaconCol: i % 4 === 0 ? 0x37bd6b : i % 4 === 1 ? 0x00d4ff : 0xff2222,
    }
    if (tryPlace(spec, { minTrack: 26, margin: 3.6 })) skylineTowers.push(spec)
  }

  // 11. 5 Overhead Gantry Arches (ONLY d=0 Finish Gate shows SKUTERRAN!) + Non-Clipping NYC Streetlamp/Flag Poles
  const archDs = [0, Math.round(lap * 0.2), Math.round(lap * 0.4), Math.round(lap * 0.62), Math.round(lap * 0.82)]
  const archSpecs = archDs.map((d, idx) => ({
    d,
    label: d === 0 ? 'SKUTERRAN' : idx % 2 === 1 ? 'IKLAN DISINI MURAH' : 'SPACE AVAILABLE',
  }))

  const poleStations = []
  let flagIdx = 0
  for (let d = 6; d < lap; d += 16) {
    if (archDs.some((ad) => Math.abs(loopDelta(d, ad, lap)) < 9.0)) continue
    const s = Math.floor(d / 16) % 2 === 0 ? 1 : -1
    const base = arenaTrack(arena, d, 6.95 * s)
    const flagPos = arenaTrack(arena, d, 7.12 * s)
    const inPitWait = s > 0 && d >= 5 && d <= 22
    const poleObb = { x: base.x, z: base.z, hw: 0.45, hd: 0.45, rot: base.yaw }
    const flagObb = { x: flagPos.x, z: flagPos.z, hw: 0.72, hd: 0.72, rot: base.yaw }
    if (registry.some((r) => obbIntersects(poleObb, r, 0.35) || obbIntersects(flagObb, r, 0.35))) continue
    const hasFlag = !inPitWait && Math.abs(base.curve) < 0.022
    const flagVariant = flagIdx % 2 === 0 ? 'IKLAN DISINI MURAH' : 'SPACE AVAILABLE'
    if (hasFlag) flagIdx++
    poleStations.push({ d, s, hasFlag, flagVariant, hasLamp: true })
  }

  return {
    arena,
    lap,
    bridgeZ: NYC_BRIDGE_Z,
    pitComplex,
    raceControl,
    grandstands,
    landmarks,
    mediaTowers,
    midrises,
    taxis,
    subways,
    trees,
    skylineTowers,
    archSpecs,
    poleStations,
    registry,
    billboardVariants,
  }
}

export function auditNewYorkLayout(arena = 'B') {
  const layout = buildNewYorkLayout(arena)
  const lap = layout.lap
  const trackSamples = []
  for (let d = 0; d < lap; d += 0.5) trackSamples.push(arenaTrack(arena, d, 0))

  const trackClips = []
  const envClips = []
  const poleArchClips = []
  let minTrackClearance = Infinity

  for (const item of layout.registry) {
    let best = Infinity
    for (const s of trackSamples) {
      const dist = pointToObbDist(s.x, s.z, item)
      if (dist < best) best = dist
    }
    if (best < minTrackClearance) minTrackClearance = best
    const req = item.kind === 'tree' ? 9.8 : 10.2
    if (best < req) trackClips.push({ id: item.id, kind: item.kind, dist: +best.toFixed(2) })
  }

  for (let i = 0; i < layout.registry.length; i++) {
    for (let j = i + 1; j < layout.registry.length; j++) {
      if (obbIntersects(layout.registry[i], layout.registry[j], 0.05)) {
        envClips.push({ a: layout.registry[i].id, b: layout.registry[j].id })
      }
    }
  }

  const archDs = layout.archSpecs.map((a) => a.d)
  for (const ps of layout.poleStations) {
    for (const ad of archDs) {
      if (Math.abs(loopDelta(ps.d, ad, lap)) < 8.5) {
        poleArchClips.push({ poleD: ps.d, archD: ad })
      }
    }
  }

  return {
    totalStructures: layout.registry.length,
    counts: {
      grandstands: layout.grandstands.length,
      landmarks: layout.landmarks.length,
      mediaTowers: layout.mediaTowers.length,
      midrises: layout.midrises.length,
      taxis: layout.taxis.length,
      subways: layout.subways.length,
      trees: layout.trees.length,
      skylineTowers: layout.skylineTowers.length,
      poles: layout.poleStations.length,
    },
    minTrackClearance: +minTrackClearance.toFixed(2),
    trackClips,
    envClips,
    poleArchClips,
    archLabels: layout.archSpecs.map((a) => ({ d: a.d, label: a.label })),
  }
}
