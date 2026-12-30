import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { heightCanvasToNormal, getEnvironmentNormals } from './geometry.js'

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const clamp01 = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
const mixVec = (a, b, t) => a.clone().lerp(b, t)
const mixNum = (a, b, t) => a + (b - a) * t

// Two-bone IK in scooter coordinates. The pole determines the knee/elbow direction.
function limb(start, middle, end) {
  const a = middle.position.length(),
    b = end.position.length()
  const bindA = start.quaternion.clone(),
    bindB = middle.quaternion.clone()
  const axisA = middle.position.clone().normalize().applyQuaternion(bindA)
  const axisB = end.position.clone().normalize().applyQuaternion(bindB)
  const parent = new Quaternion(),
    joint = v(),
    dir = v(),
    plane = v()
  const first = v(),
    second = v(),
    delta = new Quaternion()
  return (target, pole) => {
    // Accumulate the chain up to the armature, ignoring the vehicle's world pose.
    joint.copy(start.position)
    parent.identity()
    for (let p = start.parent; p.isBone; p = p.parent) {
      joint.applyQuaternion(p.quaternion).add(p.position)
      parent.premultiply(p.quaternion)
    }
    dir.subVectors(target, joint)
    const d = Math.max(Math.abs(a - b) + 0.001, Math.min(dir.length(), a + b - 0.001))
    dir.normalize()
    const along = (a * a + d * d - b * b) / (2 * d)
    plane.copy(pole).addScaledVector(dir, -dir.dot(pole)).normalize()
    first.copy(dir).multiplyScalar(along).addScaledVector(plane, Math.sqrt(Math.max(0, a * a - along * along)))
    second.copy(dir).multiplyScalar(d).sub(first)
    first.normalize().applyQuaternion(parent.invert())
    start.quaternion.copy(delta.setFromUnitVectors(axisA, first)).multiply(bindA)
    second.normalize().applyQuaternion(parent).applyQuaternion(delta.copy(start.quaternion).invert())
    middle.quaternion.copy(delta.setFromUnitVectors(axisB, second)).multiply(bindB)
  }
}

function chainQuat(bone, out = new Quaternion()) {
  out.identity()
  for (let p = bone; p?.isBone; p = p.parent) out.premultiply(p.quaternion)
  return out
}

// Align the hand bone along the exact forearm axis with palm (+Z) facing palmDir.
function orientHand(hand, palmDir, foreQ, basis, targetQ) {
  chainQuat(hand.parent, foreQ)
  const fingerDir = v(0, 1, 0).applyQuaternion(foreQ).normalize()
  const palm = palmDir.clone().addScaledVector(fingerDir, -palmDir.dot(fingerDir))
  if (palm.lengthSq() < 1e-4) palm.set(0, 0, -1).addScaledVector(fingerDir, fingerDir.z)
  palm.normalize()
  const sideAxis = v().crossVectors(fingerDir, palm).normalize()
  basis.makeBasis(sideAxis, fingerDir, palm)
  targetQ.setFromRotationMatrix(basis)
  hand.quaternion.copy(foreQ).invert().multiply(targetQ)
}

function blendArms(a, b, t) {
  return {
    wrist: mixVec(a.wrist, b.wrist, t),
    pole: mixVec(a.pole, b.pole, t),
    palm: mixVec(a.palm, b.palm, t),
    curl: mixNum(a.curl, b.curl, t),
  }
}

// Compute non-monotonous multi-gesture celebration targets in armature space (-Z faces camera).
function podiumChoreography(rank, t) {
  const phase = (t + rank * 2.35) % 8.4
  const w1 = smooth((phase - 2.2) / 0.65)
  const w2 = smooth((phase - 5.0) / 0.65)
  const w3 = smooth((phase - 7.75) / 0.65)
  const sway = Math.sin(t * 1.45 + rank * 1.9)
  const micro = Math.sin(t * 3.8 + rank * 0.7)

  const hipDip =
    rank === 0 ? -0.025 * Math.max(0, Math.sin(phase * 1.15)) : -0.014 * Math.max(0, Math.sin(t * 2.6 + rank))
  const hipX = sway * 0.038
  const hipYaw = Math.PI + sway * 0.14 + (rank === 1 ? -0.1 * w1 * (1 - w2) : rank === 2 ? 0.1 * w1 * (1 - w2) : 0)
  const spinePitch = -0.04 + (rank === 0 ? 0.05 * Math.sin(t * 1.8) : 0.025 * Math.cos(t * 1.6 + rank))
  const spineRoll = sway * 0.06
  const spineYaw = Math.sin(t * 1.1 + rank * 2.1) * 0.15
  const headYaw = Math.sin(t * 0.95 + rank * 1.7) * 0.28 + (rank === 1 ? -0.22 * w1 * (1 - w2) : rank === 2 ? 0.22 * w1 * (1 - w2) : 0)
  const headPitch = 0.03 + Math.sin(t * 2.7 + rank) * 0.07

  const armFor = (s) => {
    const pump = Math.sin(t * 5.2 + (s > 0 ? 0 : 1.4) + rank)
    const waveX = Math.sin(t * 4.1 + rank) * 0.11
    const clapGap = 0.042 + 0.085 * Math.abs(Math.sin(t * 6.5))

    const fistUp = {
      wrist: v(s * (0.34 + 0.03 * pump), 1.98 + 0.08 * pump, -0.15 + 0.03 * micro),
      pole: v(s * 0.85, -0.25, -0.45),
      palm: v(-s * 0.25, -0.1, -0.95),
      curl: 0.94,
    }
    const waveHigh = {
      wrist: v(s * (0.42 + waveX * s), 1.98 + 0.04 * Math.cos(t * 4.1), -0.16),
      pole: v(s * 0.9, -0.2, -0.35),
      palm: v(-s * 0.15, 0.05, -0.98),
      curl: 0.14,
    }
    const sideRelax = {
      wrist: v(s * (0.27 + sway * 0.02), 1.19 + 0.02 * Math.sin(t * 2.2 + s), -0.01 - sway * 0.03 * s),
      pole: v(s * 0.65, -0.2, 0.72),
      palm: v(-s, -0.15, -0.18),
      curl: 0.34,
    }
    const hipRest = {
      wrist: v(s * 0.23, 1.24 + 0.01 * micro, -0.02),
      pole: v(s * 0.95, -0.12, 0.34),
      palm: v(-s, -0.35, -0.1),
      curl: 0.42,
    }
    const chestSalute = {
      wrist: v(-s * 0.04, 1.53 + 0.01 * micro, -0.14),
      pole: v(s * 0.85, -0.5, -0.2),
      palm: v(-s * 0.35, 0.1, 0.92),
      curl: 0.24,
    }
    const clapPose = {
      wrist: v(s * clapGap, 1.51 + 0.015 * micro, -0.24),
      pole: v(s * 0.8, -0.55, -0.25),
      palm: v(-s, 0.12, 0.05),
      curl: 0.2,
    }
    const wideV = {
      wrist: v(s * (0.45 + 0.03 * micro), 2.04 + 0.04 * Math.sin(t * 4.5), -0.14),
      pole: v(s * 0.9, -0.2, -0.4),
      palm: v(-s * 0.35, -0.1, -0.92),
      curl: 0.88,
    }

    if (rank === 0) {
      const s1 = fistUp
      const s2 = s > 0 ? waveHigh : hipRest
      const s3 = wideV
      return blendArms(blendArms(blendArms(s1, s2, w1), s3, w2), s1, w3)
    }
    if (rank === 1) {
      const s1 = s > 0 ? waveHigh : sideRelax
      const s2 = clapPose
      const s3 = s > 0 ? fistUp : hipRest
      return blendArms(blendArms(blendArms(s1, s2, w1), s3, w2), s1, w3)
    }
    const s1 = s < 0 ? fistUp : sideRelax
    const s2 = s < 0 ? waveHigh : chestSalute
    const s3 = s < 0 ? wideV : waveHigh
    return blendArms(blendArms(blendArms(s1, s2, w1), s3, w2), s1, w3)
  }

  return {
    hipX,
    hipY: 1.21 + hipDip,
    hipYaw,
    spinePitch,
    spineRoll,
    spineYaw,
    headYaw,
    headPitch,
    armFor,
  }
}

const badgeCache = new Map()
function createSuitBadges(number = 7) {
  const numStr = String(number ?? 7).padStart(2, '0')
  if (badgeCache.has(numStr)) return badgeCache.get(numStr)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, 512, 512)
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  // Upper chest/back banner (py: 1.265..1.375 -> canvas y ~ 95)
  c.fillStyle = '#ffffff'
  c.font = 'italic 900 48px Barlow, Arial, sans-serif'
  c.fillText('SPACE AVAILABLE', 256, 95, 452)

  // Mid white torso: crisp MotoGP race number + sub-label (canvas y ~ 252)
  c.fillStyle = '#0c1836'
  c.font = 'italic 900 84px Barlow, Arial, sans-serif'
  c.fillText(numStr, 256, 236, 260)
  c.font = 'italic 800 24px Barlow, Arial, sans-serif'
  c.fillStyle = '#182b52'
  c.fillText('SPACE AVAILABLE', 256, 286, 320)

  // Lower pelvis navy shield: stacked cleanly inside narrow waist panel (canvas y ~ 396 & 438)
  c.fillStyle = '#ffffff'
  c.font = 'italic 900 40px Barlow, Arial, sans-serif'
  c.fillText('SPACE', 256, 396, 260)
  c.font = 'italic 900 32px Barlow, Arial, sans-serif'
  c.fillText('AVAILABLE', 256, 438, 280)

  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  badgeCache.set(numStr, tex)
  return tex
}

let suitNormalTex, racerGeoCache
function getSuitNormalMap() {
  if (suitNormalTex) return suitNormalTex
  const w = 512,
    h = 512
  const src = document.createElement('canvas')
  src.width = w
  src.height = h
  const sc = src.getContext('2d')
  const img = sc.createImageData(w, h)
  const d = img.data
  let seed = 7331
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      // Fine organic kangaroo-leather pebble grain + secondary micro-pore crease texture
      const pebble =
        Math.sin(x * 0.34 + Math.sin(y * 0.28) * 1.8) * 0.42 +
        Math.cos(y * 0.38 - Math.cos(x * 0.25) * 1.6) * 0.42 +
        Math.sin(x * 0.85 + y * 0.85) * 0.14 +
        (((seed >>> 24) / 255) - 0.5) * 0.30
      const v = Math.max(0, Math.min(255, Math.round(128 + pebble * 54)))
      const k = (y * w + x) * 4
      d[k] = d[k + 1] = d[k + 2] = v
      d[k + 3] = 255
    }
  }
  sc.putImageData(img, 0, 0)
  suitNormalTex = heightCanvasToNormal(src, 2.6, 14)
  return suitNormalTex
}

function getRacerGearGeos() {
  if (racerGeoCache) return racerGeoCache
  racerGeoCache = {
    // AGV Pista GP RR rear aerodynamic helmet spoiler wing & endplates + chin intake scoop
    spoilerWing: new BoxGeometry(0.145, 0.014, 0.068),
    spoilerFin: new BoxGeometry(0.010, 0.036, 0.058),
    visorPod: new CylinderGeometry(0.016, 0.018, 0.012, 12),
    chinScoop: new BoxGeometry(0.052, 0.022, 0.026),
    // Brushed titanium external shoulder & elbow armor caps + knee slider puck
    shoulderCap: new CapsuleGeometry(0.028, 0.036, 6, 12),
    elbowCap: new CapsuleGeometry(0.019, 0.026, 6, 10),
    kneePuck: new BoxGeometry(0.026, 0.044, 0.014),
    // Aerodynamic MotoGP speed-hump hydration/telemetry pod
    humpBody: new CapsuleGeometry(0.044, 0.095, 6, 12),
    humpLed: new BoxGeometry(0.028, 0.008, 0.008),
  }
  racerGeoCache.visorPod.rotateZ(Math.PI / 2)
  return racerGeoCache
}

export function createRacer(template, color, number = 7) {
  const model = clone(template)
  const mesh = model.getObjectByName('Ch20')
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  const oldMat = mesh.material
  const suitMat = new MeshPhysicalMaterial({
    map: oldMat.map || null,
    normalMap: getSuitNormalMap(),
    normalScale: new Vector2(0.56, 0.56),
    roughness: 0.46,
    metalness: 0.08,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    iridescence: 0.72,
    iridescenceIOR: 1.55,
    envMapIntensity: 1.62,
  })
  mesh.material = suitMat
  suitMat.customProgramCacheKey = () => 'motogp-suit-aaa-v4'
  const tint = new Color(color)
  const suitBadge = createSuitBadges(number)
  const surfaceU = { uWetness: { value: 0 } }
  suitMat.onBeforeCompile = (shader) => {
    shader.uniforms.suitColor = { value: tint }
    shader.uniforms.suitBadge = { value: suitBadge }
    shader.uniforms.uWetness = surfaceU.uWetness
    shader.vertexShader =
      'varying vec3 vSuitPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSuitPos = position;',
      )
    shader.fragmentShader =
      'uniform vec3 suitColor;\nuniform sampler2D suitBadge;\nuniform float uWetness;\nvarying vec3 vSuitPos;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        float origLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float origMax = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        float origChroma = origMax - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float foldShade = mix(0.68, 1.16, clamp(origLum * 2.15, 0.0, 1.0));
        float px = vSuitPos.x, py = vSuitPos.y, pz = vSuitPos.z, ax = abs(px);

        // Micro perforated leather pores, 2x2 diagonal twill carbon weave, accordion Kevlar stretch ribs & double-stitch seams
        float pore = smoothstep(0.60, 0.90, abs(sin(px * 330.0) * sin(py * 330.0 + pz * 190.0)));
        float weave = sin((px + py + pz) * 520.0) * sin((px - py + pz) * 520.0);
        float ribWave = 0.5 + 0.5 * sin(py * 240.0);
        float stitchDash = step(0.45, fract((py + px) * 85.0));
        vec3 leatherWhite = vec3(0.86, 0.88, 0.92);
        vec3 darkNavy = vec3(0.018, 0.042, 0.125);
        vec3 carbonBlack = vec3(0.022, 0.026, 0.036) * (1.0 + weave * 0.24);
        vec3 kevlarMatte = vec3(0.042, 0.046, 0.056) * mix(0.76, 1.18, ribWave);
        vec3 sliderGrey = vec3(0.44, 0.48, 0.54);
        float visorArc = smoothstep(-0.045, 0.05, py - 1.62) * 0.38 + (1.0 - smoothstep(0.0, 0.13, ax)) * 0.46;
        // Multi-layer iridescent chrome-cobalt MotoGP mirror race visor
        vec3 visorCol = mix(
          mix(vec3(0.09, 0.22, 0.46), vec3(0.18, 0.68, 0.86), clamp(visorArc, 0.0, 1.0)),
          mix(vec3(0.92, 0.86, 0.72), suitColor * 0.95 + 0.15, 0.32),
          smoothstep(0.55, 0.95, visorArc + ax * 2.2)
        );

        vec3 col = leatherWhite;
        float visorMask = 0.0;
        float carbonMask = 0.0;
        float leatherMask = 1.0;
        float keepBright = 0.0;

        // Torso & back pattern (tailored white/navy/player kangaroo leather panels, accordion waist ribs & stitched seams)
        if (py >= 0.88 && py <= 1.52 && ax < 0.22) {
          float ribInner = mix(0.072, 0.136, smoothstep(1.03, 1.31, py));
          float ribOuter = ribInner + 0.030;
          if (py >= 1.275 && py <= 1.375 && ax < 0.168 && abs(pz) > 0.015) {
            col = darkNavy;
          } else if (py >= 1.222 + ax * 0.28 && py < 1.275 && ax < 0.162 && pz > 0.02) {
            col = suitColor;
          } else if (py < 1.135 && py >= 0.91 && ax < ribInner - 0.004) {
            col = darkNavy;
          } else if (py < 1.36 && ax >= ribInner && ax <= ribOuter) {
            col = suitColor;
          } else if (py >= 1.368 && py <= 1.385 && ax < 0.165) {
            col = leatherWhite;
          }
          if (py >= 0.93 && py < 1.145 && ax >= ribInner - 0.010 && ax < ribInner) {
            col = suitColor;
          }
          // Contrast double-stitched piping along rib leather seams
          if (abs(ax - ribInner) < 0.0032 || abs(ax - ribOuter) < 0.0032) {
            col = mix(col, vec3(0.95, 0.97, 1.0), 0.42 * stitchDash);
          }
          // Accordion Kevlar flex panel across lower lumbar back (py 0.96..1.08, pz < -0.04)
          if (pz < -0.045 && py >= 0.96 && py <= 1.08 && ax < 0.12) {
            col = kevlarMatte;
            leatherMask = 0.0;
          }
          // Perforated ventilation dimples on chest & upper abdomen
          if (pz > 0.025 && py >= 1.02 && py <= 1.26 && ax < 0.115) {
            col *= mix(1.0, 0.85, pore);
          }
          // Tapered aerodynamic carbon back hump base
          float humpW = mix(0.020, 0.066, smoothstep(1.26, 1.47, py));
          if (pz < -0.055 && ax < humpW && py >= 1.37 && py <= 1.488) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          if (py > 1.405) col = suitColor;
          if (py > 1.472 && ax < 0.095) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          if (py < 0.935 && ax < 0.068) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          // Metallic front zip seam
          if (pz > 0.03 && ax < 0.0046 && py >= 0.90 && py <= 1.475) {
            col = vec3(0.18, 0.21, 0.27);
            carbonMask = 1.0;
          }
          // Clean SPACE AVAILABLE badges & live race number on chest/back
          if (py >= 0.96 && py <= 1.40 && ax <= 0.14 && abs(pz) >= 0.028) {
            float bu = pz >= 0.0 ? (0.5 + px / 0.25) : (0.5 - px / 0.25);
            float bv = (py - 0.96) / 0.44;
            if (bu >= 0.0 && bu <= 1.0 && bv >= 0.0 && bv <= 1.0) {
              vec4 badge = texture2D(suitBadge, vec2(bu, bv));
              float show = (pz > 0.0 || py > 1.265 || py < 1.125) ? badge.a : 0.0;
              col = mix(col, badge.rgb, show);
              keepBright = max(keepBright, show);
            }
          }
        }

        // Arms, elbow accordion flex ribs, cuffs & carbon-knuckle racing gloves
        if (ax >= 0.175 && py > 1.22) {
          if (ax < 0.275 && py > 1.35) {
            col = ax > 0.245 ? leatherWhite : suitColor;
          } else if (ax < 0.625) {
            bool elbowFlex = ax > 0.35 && ax < 0.42 && pz < 0.0;
            bool armPanel = ax > 0.41 && py < 1.425 && pz > -0.028;
            col = elbowFlex ? kevlarMatte : (armPanel ? (py > 1.405 ? suitColor : leatherWhite) : carbonBlack);
            if (!armPanel && !elbowFlex) carbonMask = 1.0;
          } else if (ax < 0.688) {
            col = suitColor;
          } else {
            bool palmPad = origMax > 0.085 && origChroma < 0.045;
            bool cuffTrim = ax < 0.725 && pz > -0.015;
            col = cuffTrim ? suitColor : (palmPad ? sliderGrey * 0.72 : carbonBlack);
            carbonMask = cuffTrim ? 0.0 : 1.0;
          }
        }

        // Legs, perforated thigh leather, accordion knee flex, tarmac-scuffed knee sliders & titanium-toe race boots
        if (py < 0.905 && ax < 0.24) {
          if (py >= 0.578) {
            bool innerNavy = ax < 0.118 - (0.905 - py) * 0.14 && pz > -0.035;
            bool thighStripe = ax > 0.138 && py > 0.61 && py < 0.87;
            col = innerNavy ? darkNavy : (thighStripe ? suitColor : leatherWhite);
            if (!innerNavy && !thighStripe) col *= mix(1.0, 0.88, pore);
          } else if (py >= 0.505) {
            // Ribbed Kevlar above-knee flex gusset
            col = kevlarMatte;
            leatherMask = 0.0;
          } else if (py >= 0.405) {
            float kd = length(vec2((ax - 0.135) / 0.038, (py - 0.474) / 0.032));
            bool slider = kd < 1.0 && pz > 0.022;
            bool kneeCup = !slider && pz > 0.012 && py < 0.455 && ax > 0.115;
            // Realistic diagonal tarmac scuff abrasion marks on knee slider!
            float scuff = smoothstep(0.62, 0.92, sin((px * 260.0 + py * 410.0)) * 0.5 + 0.5);
            col = slider ? mix(sliderGrey, vec3(0.76, 0.78, 0.82), scuff * 0.45) : (kneeCup ? carbonBlack : suitColor);
            if (slider) keepBright = 1.0;
            if (kneeCup) carbonMask = 1.0;
          } else if (py >= 0.332) {
            col = suitColor;
          } else if (py >= 0.215) {
            col = carbonBlack;
            carbonMask = 1.0;
          } else {
            bool toeTitanium = py >= 0.034 && py < 0.095 && pz > 0.068 && ax > 0.095;
            bool soleOrCap = py < 0.034 || (py < 0.112 && pz > 0.052) || (py < 0.118 && pz < -0.082);
            col = toeTitanium ? vec3(0.72, 0.76, 0.82) : (soleOrCap ? carbonBlack : suitColor);
            if (soleOrCap || toeTitanium) carbonMask = 1.0;
          }
        }

        // AAA Gloss Clearcoat Carbon-Kevlar Full-Face Helmet + Player Racing Crown Stripes + Iridescent Mirror Visor!
        if (py > 1.52 && ax < 0.16) {
          leatherMask = 0.0;
          float browCurve = (py - 1.622) + ax * ax * 1.35;
          bool inVisor = abs(browCurve) < 0.044 && pz > 0.052 && ax < 0.128 && origMax < 0.045;
          bool gasket = !inVisor && abs(browCurve) < 0.051 && pz > 0.048 && ax < 0.135 && origMax < 0.045;
          bool chinVent = pz > 0.075 && ax < 0.028 && py > 1.542 && py < 1.572;
          bool airVent = pz < 0.04 && ax < 0.026 && py > 1.685 && py < 1.725;
          // Sweeping player-color aerodynamic racing livery stripes on helmet shell
          bool crownStripe = !inVisor && !gasket && !chinVent && ((ax > 0.024 && ax < 0.046 && py > 1.58) || (py > 1.555 && py < 1.578 && pz < 0.05));
          vec3 shellCarbon = vec3(0.024, 0.028, 0.038) * (1.0 + weave * 0.22);
          col = inVisor
            ? visorCol
            : (gasket || airVent || chinVent
              ? vec3(0.012, 0.015, 0.020)
              : (crownStripe ? mix(suitColor, vec3(1.0), 0.14) : shellCarbon));
          keepBright = 1.0;
          if (inVisor) visorMask = 1.0;
        }

        diffuseColor.rgb = col * mix(foldShade * mix(1.0, 0.93, pore * leatherMask), 1.0, keepBright);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        float onHelmetR = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.16) ? 1.0 : 0.0;
        float browCurveR = (vSuitPos.y - 1.622) + vSuitPos.x * vSuitPos.x * 1.35;
        float headVisorR = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.128 && vSuitPos.z > 0.052 && abs(browCurveR) < 0.044) ? 1.0 : 0.0;
        float carbonZoneR = (vSuitPos.y < 0.57 && vSuitPos.y > 0.50) ? 1.0 : 0.0;
        float suitRough = mix(0.50, 0.28, carbonZoneR) - uWetness * 0.24;
        roughnessFactor = clamp(mix(mix(suitRough, 0.11, onHelmetR), 0.035, headVisorR), 0.03, 0.95);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
        float browCurveM = (vSuitPos.y - 1.622) + vSuitPos.x * vSuitPos.x * 1.35;
        float visorMetal = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.128 && vSuitPos.z > 0.052 && abs(browCurveM) < 0.044) ? 1.0 : 0.0;
        float bootTi = (vSuitPos.y >= 0.034 && vSuitPos.y < 0.095 && vSuitPos.z > 0.068 && abs(vSuitPos.x) > 0.095) ? 1.0 : 0.0;
        metalnessFactor = mix(metalnessFactor, 0.94, max(visorMetal, bootTi));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        float sPy = vSuitPos.y, sPx = vSuitPos.x, sPz = vSuitPos.z, sAx = abs(sPx);
        float isFlexZone = ((sPz < -0.045 && sPy >= 0.96 && sPy <= 1.08 && sAx < 0.12) ||
                            (sPy >= 0.505 && sPy < 0.578 && sAx < 0.24) ||
                            (sAx > 0.35 && sAx < 0.42 && sPy > 1.22 && sPz < 0.0)) ? 1.0 : 0.0;
        float suitRelief = isFlexZone * sin(sPy * 240.0) * 0.55
          + (1.0 - isFlexZone) * step(sPy, 1.52) * smoothstep(0.60, 0.90, abs(sin(sPx * 330.0) * sin(sPy * 330.0 + sPz * 190.0))) * -0.18;
        vec3 dPosX = dFdx(vViewPosition);
        vec3 dPosY = dFdy(vViewPosition);
        vec3 r1 = cross(dPosY, normal);
        vec3 r2 = cross(normal, dPosX);
        float det = dot(dPosX, r1);
        if (abs(det) > 1e-6) {
          normal = normalize(normal - sign(det) * (dFdx(suitRelief) * r1 + dFdy(suitRelief) * r2) * 0.14);
        }`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
        float onHelmetP = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.16) ? 1.0 : 0.0;
        float browCurveP = (vSuitPos.y - 1.622) + vSuitPos.x * vSuitPos.x * 1.35;
        float visorIridP = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.128 && vSuitPos.z > 0.052 && abs(browCurveP) < 0.044) ? 1.0 : 0.0;
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(0.10 + uWetness * 0.65, 1.0, onHelmetP);
          material.clearcoatRoughness = clamp(mix(0.32 - uWetness * 0.22, 0.0525, onHelmetP) + geometryRoughness, 0.0525, 1.0);
        #endif
        #ifdef USE_IRIDESCENCE
          material.iridescence = visorIridP * 0.85;
        #endif`,
        )
  }
  const bone = (name) => mesh.skeleton.getBoneByName(name)
  const hips = bone('Hips'),
    spine = bone('Spine'),
    spine1 = bone('Spine1'),
    spine2 = bone('Spine2'),
    neck = bone('Neck'),
    head = bone('Head')

  // AAA 3D Bone-Attached MotoGP Hardware: Helmet Aero Spoiler & Chin Scoop, Visor Pivots, Shoulder/Elbow/Knee Sliders & Speed-Hump Pod!
  const gearGeos = getRacerGearGeos()
  const envNorm = getEnvironmentNormals()
  const gearCarbonMat = new MeshPhysicalMaterial({
    color: 0x161a24,
    normalMap: envNorm.corrugatedNormal,
    normalScale: new Vector2(0.18, 0.18),
    roughness: 0.24,
    metalness: 0.44,
    clearcoat: 0.88,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.55,
  })
  const gearTiMat = new MeshPhysicalMaterial({
    color: 0xc4cedb,
    normalMap: envNorm.metalNormal,
    normalScale: new Vector2(0.26, 0.26),
    roughness: 0.19,
    metalness: 0.92,
    clearcoat: 0.48,
    envMapIntensity: 1.85,
  })
  const gearAccentMat = new MeshPhysicalMaterial({
    color,
    roughness: 0.19,
    metalness: 0.48,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
  })
  const humpLedMat = new MeshBasicMaterial({ color: 0x37bd6b })

  if (head) {
    // AGV Pista GP RR-style rear aerodynamic carbon spoiler wing + twin vertical winglets + chin intake scoop
    const wing = new Mesh(gearGeos.spoilerWing, gearCarbonMat)
    wing.position.set(0, 0.168, -0.084)
    wing.rotation.x = 0.24
    wing.castShadow = true
    head.add(wing)
    const chin = new Mesh(gearGeos.chinScoop, gearCarbonMat)
    chin.position.set(0, 0.044, 0.098)
    chin.rotation.x = 0.18
    head.add(chin)
    for (const s of [-1, 1]) {
      const fin = new Mesh(gearGeos.spoilerFin, gearAccentMat)
      fin.position.set(s * 0.068, 0.160, -0.080)
      fin.rotation.x = 0.22
      head.add(fin)
      // Billet metallic visor quick-release pivot pods on left & right helmet temples
      const pod = new Mesh(gearGeos.visorPod, gearTiMat)
      pod.position.set(s * 0.102, 0.124, 0.022)
      head.add(pod)
    }
  }
  if (spine2) {
    // Sculpted aerodynamic back speed-hump hydration/telemetry pod nestled flush into upper back leather
    const hump = new Mesh(gearGeos.humpBody, gearCarbonMat)
    hump.position.set(0, 0.054, -0.082)
    hump.rotation.x = 0.16
    hump.scale.set(1.12, 0.96, 0.78)
    hump.castShadow = true
    spine2.add(hump)
    const led = new Mesh(gearGeos.humpLed, humpLedMat)
    led.position.set(0, 0.086, -0.116)
    spine2.add(led)
  }
  for (const [bName, s] of [
    ['LeftArm', 1],
    ['RightArm', -1],
  ]) {
    const ab = bone(bName)
    if (!ab) continue
    // Sculpted brushed-titanium MotoGP external shoulder slider cap hugging outer deltoid
    const cap = new Mesh(gearGeos.shoulderCap, gearTiMat)
    cap.position.set(0, 0.022, s * 0.004)
    cap.rotation.z = s * 0.35
    cap.scale.set(1.15, 0.92, 1.08)
    cap.castShadow = true
    ab.add(cap)
  }
  for (const [bName, s] of [
    ['LeftForeArm', 1],
    ['RightForeArm', -1],
  ]) {
    const fb = bone(bName)
    if (!fb) continue
    const elbow = new Mesh(gearGeos.elbowCap, gearTiMat)
    elbow.position.set(s * 0.012, 0.024, -0.036)
    elbow.rotation.x = 0.35
    elbow.scale.set(1.05, 0.9, 0.88)
    fb.add(elbow)
  }
  for (const [bName, s] of [
    ['LeftLeg', 1],
    ['RightLeg', -1],
  ]) {
    const lb = bone(bName)
    if (!lb) continue
    const puck = new Mesh(gearGeos.kneePuck, gearCarbonMat)
    puck.position.set(s * 0.024, 0.026, 0.044)
    puck.rotation.y = s * 0.32
    lb.add(puck)
  }
  // The imported rider faces +Z. The scooter travels along -Z.
  hips.rotation.y = Math.PI
  model.updateMatrixWorld(true)

  const invWorld = new Quaternion()
  const makeJoint = (b, minX, maxX, minY, maxY, minZ, maxZ) => {
    if (!b) return null
    b.getWorldQuaternion(invWorld).invert()
    return {
      b,
      bind: b.quaternion.clone(),
      axX: v(1, 0, 0).applyQuaternion(invWorld).normalize(),
      axY: v(0, 1, 0).applyQuaternion(invWorld).normalize(),
      axZ: v(0, 0, 1).applyQuaternion(invWorld).normalize(),
      minX, maxX, minY, maxY, minZ, maxZ,
      rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0,
    }
  }
  const clampRange = (val, lo, hi) => Math.min(hi, Math.max(lo, val))
  const stepJoint = (j, tx, ty, tz, k, damp, dt, ix = 0, iy = 0, iz = 0) => {
    if (!j) return
    j.vx = (j.vx + ((tx - j.rx) * k + ix) * dt) * Math.exp(-damp * dt)
    j.vy = (j.vy + ((ty - j.ry) * k + iy) * dt) * Math.exp(-damp * dt)
    j.vz = (j.vz + ((tz - j.rz) * k + iz) * dt) * Math.exp(-damp * dt)
    j.rx = clampRange(j.rx + j.vx * dt, j.minX, j.maxX)
    j.ry = clampRange(j.ry + j.vy * dt, j.minY, j.maxY)
    j.rz = clampRange(j.rz + j.vz * dt, j.minZ, j.maxZ)
  }
  const qx = new Quaternion(), qy = new Quaternion(), qz = new Quaternion(), ragQ = new Quaternion()
  const applyJoint = (j, blend = 1) => {
    if (!j) return
    qx.setFromAxisAngle(j.axX, j.rx)
    qy.setFromAxisAngle(j.axY, j.ry)
    qz.setFromAxisAngle(j.axZ, j.rz)
    ragQ.copy(j.bind).multiply(qx).multiply(qy).multiply(qz)
    if (blend >= 0.999) j.b.quaternion.copy(ragQ)
    else j.b.quaternion.slerp(ragQ, blend)
  }

  const jSpine = makeJoint(spine, -0.9, 1.0, -0.7, 0.7, -0.7, 0.7)
  const jSpine1 = makeJoint(spine1, -0.45, 0.55, -0.35, 0.35, -0.4, 0.4)
  const jSpine2 = makeJoint(spine2, -0.45, 0.55, -0.35, 0.35, -0.4, 0.4)
  const jNeck = makeJoint(neck, -0.5, 0.55, -0.55, 0.55, -0.45, 0.45)
  const jHead = makeJoint(head, -0.6, 0.6, -0.75, 0.75, -0.5, 0.5)
  const jHips = makeJoint(hips, -1.8, 1.8, -3.2, 3.2, -1.8, 1.8)

  const limbs = ['Left', 'Right'].map((side, i) => {
    const s = i ? 1 : -1
    const fingers = []
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      for (let j = 3; j >= 1; j--) {
        const joint = bone(side + 'Hand' + finger + j)
        if (!joint) continue
        const axis = v(0, 0, side === 'Left' ? 1 : -1)
          .applyQuaternion(joint.getWorldQuaternion(new Quaternion()).invert())
        fingers.push({ joint, axis, bind: joint.quaternion.clone(), angle: j === 1 ? 0.95 : 1.18 })
      }
    }
    for (let j = 3; j >= 1; j--) {
      const joint = bone(side + 'HandThumb' + j)
      if (!joint) continue
      const axis = v(s * 0.25, -0.88, 0.42)
        .normalize()
        .applyQuaternion(joint.getWorldQuaternion(new Quaternion()).invert())
      fingers.push({ joint, axis, bind: joint.quaternion.clone(), angle: j === 1 ? 0.22 : 0.48 })
    }
    const armB = bone(side + 'Arm'),
      shoulderB = bone(side + 'Shoulder'),
      foreB = bone(side + 'ForeArm'),
      handB = bone(side + 'Hand'),
      upLegB = bone(side + 'UpLeg'),
      legB = bone(side + 'Leg'),
      footB = bone(side + 'Foot')
    return {
      s,
      arm: limb(armB, foreB, handB),
      leg: limb(upLegB, legB, footB),
      foot: footB,
      hand: handB,
      jShoulder: makeJoint(shoulderB, -0.35, 0.35, -0.35, 0.35, -0.35, 0.35),
      footBind: footB.getWorldQuaternion(new Quaternion()),
      grip: new Quaternion()
        .setFromAxisAngle(v(1, 0, 0), -0.18)
        .multiply(new Quaternion().setFromAxisAngle(v(0, 1, 0), (s * Math.PI) / 2 - s * 0.08))
        .multiply(handB.getWorldQuaternion(new Quaternion())),
      fingers,
      jArm: makeJoint(armB, -1.6, 1.6, -1.8, 1.8, -1.6, 1.6),
      jFore: makeJoint(foreB, -0.5, 0.5, s < 0 ? -2.05 : -0.1, s < 0 ? 0.1 : 2.05, -0.5, 0.5),
      jUpLeg: makeJoint(upLegB, -1.65, 1.1, -0.8, 0.8, -1.35, 1.35),
      jLeg: makeJoint(legB, -2.15, -0.05, -0.35, 0.35, -0.45, 0.45),
      jFoot: makeJoint(footB, -0.7, 0.7, -0.4, 0.4, -0.5, 0.5),
    }
  })

  const foreQ = new Quaternion(),
    targetQ = new Quaternion(),
    fingerQ = new Quaternion(),
    basis = new Matrix4()

  let prevTurn = 0,
    prevFall = 0,
    sTurn = 0,
    sTuck = 0,
    sAcc = 0,
    sSteer = 0,
    sMount = 0,
    hipOffX = 0,
    hipOffY = 0,
    hipOffZ = 0,
    hipVx = 0,
    hipVy = 0,
    hipVz = 0
  const phaseSeed = (tint.r * 7.3 + tint.g * 11.7 + tint.b * 5.1) % 6.283
  const steerRotQ = new Quaternion()
  const yAxisV = v(0, 1, 0)
  const onDeckV = v(),
    footStartV = v(-0.23, 0.125, 0.02),
    footTargetV = v(),
    raceLegPoleV = v(),
    launchLegPoleV = v(-0.22, 0.15, -1),
    legPoleV = v(),
    armPoleV = v(),
    wristV = v()

  function pose(turn, tuck, bounce, rank = -1, time = 0, launch = 1, dt = 1 / 60, acc = 0, fall = 0, fallDir = 1, steer = 0) {
    const racing = rank < 0
    if (racing) {
      const stepDt = clampRange(dt || 1 / 60, 0.001, 0.05)
      // Organic muscular response smoothing (fluid anticipation & follow-through instead of rigid instant snapping)
      const bodyRate = 1 - Math.exp(-10.5 * stepDt)
      const tuckRate = 1 - Math.exp(-6.8 * stepDt)
      sTurn += (turn - sTurn) * bodyRate
      sTuck += (tuck - sTuck) * tuckRate
      sAcc += (acc - sAcc) * (1 - Math.exp(-8.0 * stepDt))
      sSteer += (steer - sSteer) * (1 - Math.exp(-12.5 * stepDt))
      const rawMount = smooth(launch)
      sMount += (rawMount - sMount) * (1 - Math.exp(-9.0 * stepDt))
      const mount = sMount

      // Progressive cornering flex: subtle natural hip/shoulder lean even in light curves, full MotoGP hang-off in tight corners
      const mildLean = clampRange(sTurn * 1.15 - sSteer * 0.42, -0.55, 0.55)
      const cornerAmt = smooth((Math.abs(sTurn) - 0.05) / 0.42)
      const leanDir = Math.sign(sTurn) * cornerAmt
      const bodyLean = leanDir * 0.78 + mildLean * 0.28

      // Subtle living athletic rhythm: breathing, grid anticipation glance, acceleration crouch & braking brace
      const idleAmt = 1 - mount
      const breath = Math.sin(time * 2.1 + phaseSeed) * 0.012
      const speedRhythm = Math.sin(time * 5.6 + phaseSeed) * 0.008 * mount * sTuck
      const idleGlance = Math.sin(time * 1.15 + phaseSeed * 1.7) * 0.22 * idleAmt
      const idleSway = Math.sin(time * 1.45 + phaseSeed) * 0.022 * idleAmt
      const brakeShift = clampRange(-sAcc / 5.2, 0, 1) * mount
      const accelShift = clampRange(sAcc / 7.0, 0, 1) * mount

      // Supple multi-segment spine/neck G-force spring-damper inertia (natural whip wave from hips -> chest -> head)
      const whip = clampRange((sTurn - prevTurn) / stepDt, -3.8, 3.8)
      prevTurn = sTurn
      const gPitch = clampRange(-sAcc * 0.042 + breath * 1.4, -0.26, 0.24)
      const gRoll = clampRange(whip * 0.052 + bodyLean * 0.14, -0.32, 0.32)
      stepJoint(jSpine1, gPitch * 0.58 + brakeShift * 0.08 - accelShift * 0.05, bodyLean * 0.08, gRoll * 0.55, 32, 6.4, stepDt)
      stepJoint(jSpine2, gPitch * 0.72 + speedRhythm * 2.2, bodyLean * 0.14 - sSteer * 0.08, gRoll * 0.65, 35, 6.6, stepDt)
      stepJoint(jNeck, -gPitch * 0.52, -bodyLean * 0.16 + sSteer * 0.12 + idleGlance * 0.35, -gRoll * 0.52, 40, 7.2, stepDt)

      // Natural dynamic weight transfer: crouch forward on throttle, slide back & straighten slightly under braking, hang inside on bends
      const straightPitch = -0.34 - sTuck * 0.45 - accelShift * 0.07 + brakeShift * 0.16
      const cornerPitch = -0.20 - sTuck * 0.18 + brakeShift * 0.10
      const pitch = mixNum(-0.12 + breath * 0.9, mixNum(straightPitch, cornerPitch, cornerAmt), mount)
      hips.rotation.set(
        (brakeShift * 0.05 - accelShift * 0.04) * mount,
        Math.PI + bodyLean * 0.12 - sSteer * 0.08,
        mixNum(0.04 + idleSway, bodyLean * 0.14, mount),
      )
      const seatX = mixNum(-0.028 + idleSway * 0.7, bodyLean * 0.24, mount)
      const seatY =
        mixNum(0.955 + breath * 0.55, 0.985 - sTuck * 0.095 * (1 - cornerAmt * 0.52) - cornerAmt * 0.055 + brakeShift * 0.032 - accelShift * 0.022, mount) +
        bounce +
        speedRhythm
      const seatZ = mixNum(0.055, 0.145 + sTuck * 0.055 - cornerAmt * 0.032 + brakeShift * 0.065 - accelShift * 0.035, mount)
      hips.position.set(seatX, seatY, seatZ)
      spine.rotation.set(-pitch, -bodyLean * 0.25 + sSteer * 0.12, bodyLean * 0.42 + idleSway * 0.8)
      // Head counter-rolls toward horizon & looks proactively into the upcoming apex
      head.rotation.set(
        pitch * (0.86 - 0.18 * cornerAmt) - cornerAmt * 0.08 - brakeShift * 0.08 + breath * 0.8,
        sSteer * 0.34 - bodyLean * 0.48 + idleGlance,
        -bodyLean * 0.44,
      )

      // Apply supple spine1/spine2/neck & clavicle shoulder articulation BEFORE IK so hands & feet remain physically locked on scooter
      applyJoint(jSpine1, 1)
      applyJoint(jSpine2, 1)
      applyJoint(jNeck, 1)
      for (const l of limbs) {
        if (!l.jShoulder) continue
        const insideS = clamp01(l.s * bodyLean)
        stepJoint(
          l.jShoulder,
          (accelShift * 0.08 - brakeShift * 0.12) * mount,
          l.s * (-sSteer * 0.18 - insideS * 0.14),
          l.s * (insideS * 0.16 - brakeShift * 0.06 + breath * 0.6),
          38,
          7.0,
          stepDt,
        )
        applyJoint(l.jShoulder, 1)
      }

      const cs = Math.cos(sSteer),
        sn = Math.sin(sSteer)
      steerRotQ.setFromAxisAngle(yAxisV, sSteer)

      for (const { s, arm, leg, foot, hand, footBind, grip, fingers } of limbs) {
        const inside = clamp01(s * bodyLean)
        const outside = clamp01(-s * bodyLean)
        const kneeSpring = (bounce + speedRhythm) * 0.35
        if (s < 0) onDeckV.set(-0.045 + s * 0.046 * inside, 0.319 + 0.016 * inside, -0.18)
        else onDeckV.set(0.048 + s * 0.046 * inside, 0.333 + 0.016 * inside, 0.24)
        if (s < 0 && mount < 1) {
          footTargetV.lerpVectors(footStartV, onDeckV, mount)
          footTargetV.y += Math.sin(mount * Math.PI) * 0.16
        } else {
          footTargetV.copy(onDeckV)
        }
        // Fluid knee absorption & progressive apex knee-out flare
        raceLegPoleV.set(
          s * (0.14 + 0.96 * inside) + bodyLean * 0.22 - s * 0.06 * outside,
          0.05 - 0.22 * inside + kneeSpring,
          -1,
        )
        if (s < 0 && mount < 1) legPoleV.lerpVectors(launchLegPoleV, raceLegPoleV, mount)
        else legPoleV.copy(raceLegPoleV)
        leg(footTargetV, legPoleV)
        foot.quaternion
          .copy(foot.parent.quaternion)
          .premultiply(foot.parent.parent.quaternion)
          .premultiply(hips.quaternion)
          .invert()
          .multiply(footBind)
        // Supple elbow drop & steering reach around handlebar pivot z = -0.485
        armPoleV.set(
          s * mixNum(0.28 + brakeShift * 0.08, inside > 0.08 ? 0.96 : 0.46, cornerAmt),
          mixNum(-0.96 - accelShift * 0.08, inside > 0.08 ? -0.62 : -0.28, cornerAmt),
          mixNum(0.18 + brakeShift * 0.12, inside > 0.08 ? 0.14 : 0.48, cornerAmt),
        )
        const wristLocalX = s * 0.266
        const wristLocalZ = 0.160
        const gx = wristLocalX * cs + wristLocalZ * sn
        const gz = -0.485 - wristLocalX * sn + wristLocalZ * cs
        wristV.set(gx, 1.242, gz)
        arm(wristV, armPoleV)
        hand.quaternion.copy(chainQuat(hand.parent, foreQ)).invert().multiply(steerRotQ).multiply(grip)
        for (const f of fingers) f.joint.quaternion.copy(f.bind).multiply(fingerQ.setFromAxisAngle(f.axis, f.angle))
      }

      // Full multi-joint ragdoll wipeout & recovery when collision/wall scrape triggers `fall > 0`
      const rag = smooth(fall * 1.65)
      if (fall > 0 && prevFall <= 0) {
        hipOffX = 0
        hipOffY = 0.08
        hipOffZ = 0
        hipVx = fallDir * 2.95
        hipVy = 2.85
        hipVz = 1.95
        if (jHips) {
          jHips.vx = 4.6
          jHips.vy = fallDir * 6.4
          jHips.vz = -fallDir * 7.2
        }
        if (jSpine) {
          jSpine.vx = 5.4
          jSpine.vz = fallDir * 4.5
        }
        if (jHead) {
          jHead.vx = -4.2
          jHead.vy = fallDir * 4.8
        }
        for (const l of limbs) {
          if (l.jArm) {
            l.jArm.vy = l.s * 6.2
            l.jArm.vz = -l.s * 5.8
          }
          if (l.jFore) l.jFore.vy = l.s * 7.2
          if (l.jUpLeg) {
            l.jUpLeg.vx = -4.6 - l.s * 1.4
            l.jUpLeg.vz = l.s * 4.8
          }
          if (l.jLeg) l.jLeg.vx = -7.6
          if (l.jFoot) l.jFoot.vx = 3.6
        }
      }
      prevFall = fall

      if (rag > 0.002) {
        const pull = (1 - smooth(fall * 1.15)) * 42 + 6
        hipVx = (hipVx - hipOffX * pull * stepDt) * Math.exp(-3.4 * stepDt)
        hipVy = (hipVy + (-15.2 - hipOffY * pull) * stepDt) * Math.exp(-2.6 * stepDt)
        hipVz = (hipVz - hipOffZ * pull * stepDt) * Math.exp(-3.4 * stepDt)
        hipOffX = clampRange(hipOffX + hipVx * stepDt, -1.05, 1.05)
        hipOffY = clampRange(hipOffY + hipVy * stepDt, 0.28 - seatY, 0.92)
        hipOffZ = clampRange(hipOffZ + hipVz * stepDt, -0.5, 0.85)
        let groundBounce = 0
        if (seatY + hipOffY <= 0.29 && hipVy < 0) {
          hipVy = Math.abs(hipVy) * 0.42
          hipVx *= 0.72
          hipVz *= 0.72
          groundBounce = 1
        }
        hips.position.set(seatX + hipOffX * rag, Math.max(0.28, seatY + hipOffY * rag), seatZ + hipOffZ * rag)
        const looseK = mixNum(38, 7.5, clamp01(fall * 1.1))
        stepJoint(jHips, 0.9 * fallDir, fallDir * 1.4, -fallDir * 1.25, looseK, 4.1, stepDt, groundBounce * 2.4, fallDir * groundBounce * 3.1, -fallDir * groundBounce * 2.8)
        stepJoint(jSpine, 0.45, fallDir * 0.25, fallDir * 0.4, looseK * 1.1, 4.4, stepDt, groundBounce * 3.2, 0, fallDir * groundBounce * 2.2)
        stepJoint(jSpine1, 0.22, fallDir * 0.15, fallDir * 0.25, looseK * 1.2, 4.5, stepDt)
        stepJoint(jSpine2, 0.22, -fallDir * 0.12, fallDir * 0.25, looseK * 1.2, 4.5, stepDt)
        stepJoint(jNeck, -0.25, fallDir * 0.3, -fallDir * 0.25, looseK * 1.3, 4.6, stepDt)
        stepJoint(jHead, -0.35, fallDir * 0.45, -fallDir * 0.35, looseK * 1.3, 4.6, stepDt, -groundBounce * 4.0)
        applyJoint(jHips, rag)
        applyJoint(jSpine, rag)
        applyJoint(jSpine1, rag)
        applyJoint(jSpine2, rag)
        applyJoint(jNeck, rag)
        applyJoint(jHead, rag)
        for (const l of limbs) {
          stepJoint(l.jArm, Math.sin(time * 9 + l.s) * 0.55, l.s * (0.65 + Math.cos(time * 7 + l.s) * 0.45), -l.s * (0.45 + Math.sin(time * 6 + l.s) * 0.4), looseK, 3.8, stepDt, 0, groundBounce * l.s * 3.2, -groundBounce * l.s * 3.2)
          stepJoint(l.jFore, 0, l.s * (1.25 + Math.cos(time * 10 + l.s) * 0.45), 0, looseK * 1.1, 4.0, stepDt)
          stepJoint(l.jUpLeg, -0.65 + Math.cos(time * 8 + l.s) * 0.45, l.s * 0.2, l.s * (0.55 + Math.sin(time * 7 - l.s) * 0.3), looseK, 3.9, stepDt, -groundBounce * 2.8)
          stepJoint(l.jLeg, -1.15 - Math.abs(Math.sin(time * 11 - l.s)) * 0.55, 0, 0, looseK * 1.1, 4.1, stepDt)
          stepJoint(l.jFoot, 0.35, 0, l.s * 0.2, looseK * 1.2, 4.4, stepDt)
          applyJoint(l.jArm, rag)
          applyJoint(l.jFore, rag)
          applyJoint(l.jUpLeg, rag)
          applyJoint(l.jLeg, rag)
          applyJoint(l.jFoot, rag)
        }
      } else {
        hipOffX = hipOffY = hipOffZ = hipVx = hipVy = hipVz = 0
      }
      return
    }

    prevFall = 0
    hipOffX = hipOffY = hipOffZ = hipVx = hipVy = hipVz = 0
    if (jSpine1) jSpine1.b.quaternion.copy(jSpine1.bind)
    if (jSpine2) jSpine2.b.quaternion.copy(jSpine2.bind)
    if (jNeck) jNeck.b.quaternion.copy(jNeck.bind)
    for (const l of limbs) if (l.jShoulder) l.jShoulder.b.quaternion.copy(l.jShoulder.bind)

    const p = podiumChoreography(rank, time)
    hips.rotation.set(0, p.hipYaw, 0)
    hips.position.set(p.hipX, p.hipY, 0)
    spine.rotation.set(-p.spinePitch, p.spineYaw, p.spineRoll)
    head.rotation.set(p.headPitch, p.headYaw, -p.spineRoll * 0.6)
    for (const { s, arm, leg, foot, hand, footBind, fingers } of limbs) {
      leg(v(s * 0.15, 0.36, s * 0.015), v(s * 0.28, 0, -1))
      foot.quaternion
        .copy(foot.parent.quaternion)
        .premultiply(foot.parent.parent.quaternion)
        .premultiply(hips.quaternion)
        .invert()
        .multiply(footBind)
      const { wrist, pole, palm, curl } = p.armFor(s)
      arm(wrist, pole)
      orientHand(hand, palm, foreQ, basis, targetQ)
      for (const f of fingers) f.joint.quaternion.copy(f.bind).multiply(fingerQ.setFromAxisAngle(f.axis, f.angle * curl))
    }
  }

  return {
    model,
    head,
    pose,
    setSurface(wetness = 0, nosColor = null) {
      surfaceU.uWetness.value = wetness
      if (nosColor) humpLedMat.color.set(nosColor).multiplyScalar(2.4)
      else humpLedMat.color.setHex(0x37bd6b)
    },
    dispose() {
      model.removeFromParent()
      suitMat.dispose()
      gearCarbonMat.dispose()
      gearTiMat.dispose()
      gearAccentMat.dispose()
      humpLedMat.dispose()
      mesh.skeleton.dispose()
    },
  }
}
