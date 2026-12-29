import { CanvasTexture, Color, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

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

let suitBadges
function createSuitBadges() {
  if (suitBadges) return suitBadges
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const c = canvas.getContext('2d')
  c.clearRect(0, 0, 512, 512)
  c.textAlign = 'center'
  c.textBaseline = 'middle'

  // Upper chest/back banner (py: 1.265..1.375 -> canvas y ~ 98)
  c.fillStyle = '#ffffff'
  c.font = 'italic 900 50px Barlow, Arial, sans-serif'
  c.fillText('SPACE AVAILABLE', 256, 95, 456)

  // Mid white torso label (py: 1.155..1.215 -> canvas y ~ 252)
  c.fillStyle = '#0f1c3f'
  c.font = 'italic 900 36px Barlow, Arial, sans-serif'
  c.fillText('SPACE AVAILABLE', 256, 250, 350)

  // Lower pelvis navy shield: stacked cleanly inside narrow waist panel (canvas y ~ 396 & 438)
  c.fillStyle = '#ffffff'
  c.font = 'italic 900 42px Barlow, Arial, sans-serif'
  c.fillText('SPACE', 256, 396, 260)
  c.font = 'italic 900 34px Barlow, Arial, sans-serif'
  c.fillText('AVAILABLE', 256, 438, 280)

  suitBadges = new CanvasTexture(canvas)
  suitBadges.colorSpace = SRGBColorSpace
  return suitBadges
}

export function createRacer(template, color) {
  const model = clone(template)
  const mesh = model.getObjectByName('Ch20')
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  mesh.material = mesh.material.clone()
  mesh.material.customProgramCacheKey = () => 'motogp-suit-v2'
  // Recolor Ch20 leather into an ultra-realistic perforated MotoGP racing suit + glossy clearcoat helmet keyed by player color.
  const tint = new Color(color)
  const suitBadge = createSuitBadges()
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.suitColor = { value: tint }
    shader.uniforms.suitBadge = { value: suitBadge }
    shader.vertexShader =
      'varying vec3 vSuitPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSuitPos = position;',
      )
    shader.fragmentShader =
      'uniform vec3 suitColor;\nuniform sampler2D suitBadge;\nvarying vec3 vSuitPos;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        float origLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float origMax = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
        float origChroma = origMax - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float foldShade = mix(0.68, 1.16, clamp(origLum * 2.15, 0.0, 1.0));
        float px = vSuitPos.x, py = vSuitPos.y, pz = vSuitPos.z, ax = abs(px);

        // Micro leather pore grain & 2x2 diagonal twill carbon weave
        float pore = smoothstep(0.62, 0.90, abs(sin(px * 310.0) * sin(py * 310.0 + pz * 180.0)));
        float weave = sin((px + py + pz) * 480.0) * sin((px - py + pz) * 480.0);
        vec3 leatherWhite = vec3(0.84, 0.86, 0.90);
        vec3 darkNavy = vec3(0.016, 0.038, 0.115);
        vec3 carbonBlack = vec3(0.022, 0.025, 0.034) * (1.0 + weave * 0.18);
        vec3 sliderGrey = vec3(0.42, 0.45, 0.50);
        float visorArc = smoothstep(-0.04, 0.05, py - 1.62) * 0.35 + (1.0 - smoothstep(0.0, 0.13, ax)) * 0.45;
        vec3 visorCol = mix(vec3(0.18, 0.28, 0.42), vec3(0.76, 0.86, 0.96), clamp(visorArc + 0.18, 0.0, 1.0));

        vec3 col = leatherWhite;
        float visorMask = 0.0;
        float carbonMask = 0.0;
        float leatherMask = 1.0;
        float keepBright = 0.0;

        // Torso & back pattern (tailored white/navy/player leather panels + tapered back speed hump)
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
          // Perforated ventilation dimples on chest & upper abdomen
          if (pz > 0.025 && py >= 1.02 && py <= 1.26 && ax < 0.115) {
            col *= mix(1.0, 0.88, pore);
          }
          // Tapered aerodynamic back hump seam aligned cleanly from shoulders down to upper waist
          float humpW = mix(0.018, 0.062, smoothstep(1.26, 1.47, py));
          if (pz < -0.055 && ax < humpW && py >= 1.38 && py <= 1.485) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          if (py > 1.405) {
            col = suitColor;
          }
          if (py > 1.472 && ax < 0.095) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          if (py < 0.935 && ax < 0.068) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          if (pz > 0.03 && ax < 0.0042 && py >= 0.90 && py <= 1.475) {
            col = carbonBlack;
            carbonMask = 1.0;
          }
          // Clean SPACE AVAILABLE badges (front and upper/lower back, zero sponsor boxes)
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

        // Arms, cuffs & carbon-knuckle racing gloves
        if (ax >= 0.175 && py > 1.22) {
          if (ax < 0.275 && py > 1.35) {
            col = ax > 0.245 ? leatherWhite : suitColor;
          } else if (ax < 0.625) {
            bool armPanel = ax > 0.41 && py < 1.425 && pz > -0.028;
            col = armPanel ? (py > 1.405 ? suitColor : leatherWhite) : carbonBlack;
            if (!armPanel) carbonMask = 1.0;
          } else if (ax < 0.688) {
            col = suitColor;
          } else {
            bool palmPad = origMax > 0.085 && origChroma < 0.045;
            bool cuffTrim = ax < 0.725 && pz > -0.015;
            col = cuffTrim ? suitColor : (palmPad ? sliderGrey * 0.72 : carbonBlack);
            carbonMask = cuffTrim ? 0.0 : 1.0;
          }
        }

        // Legs, perforated thigh leather, molded knee sliders & articulated race boots
        if (py < 0.905 && ax < 0.24) {
          if (py >= 0.578) {
            bool innerNavy = ax < 0.118 - (0.905 - py) * 0.14 && pz > -0.035;
            bool thighStripe = ax > 0.138 && py > 0.61 && py < 0.87;
            col = innerNavy ? darkNavy : (thighStripe ? suitColor : leatherWhite);
            if (!innerNavy && !thighStripe) col *= mix(1.0, 0.90, pore);
          } else if (py >= 0.505) {
            col = carbonBlack;
            carbonMask = 1.0;
          } else if (py >= 0.405) {
            float kd = length(vec2((ax - 0.135) / 0.038, (py - 0.474) / 0.032));
            bool slider = kd < 1.0 && pz > 0.022;
            bool kneeCup = !slider && pz > 0.012 && py < 0.455 && ax > 0.115;
            col = slider ? sliderGrey : (kneeCup ? carbonBlack : suitColor);
            if (slider) keepBright = 1.0;
            if (kneeCup) carbonMask = 1.0;
          } else if (py >= 0.332) {
            col = suitColor;
          } else if (py >= 0.215) {
            col = carbonBlack;
            carbonMask = 1.0;
          } else {
            bool soleOrCap = py < 0.034 || (py < 0.112 && pz > 0.052) || (py < 0.118 && pz < -0.082);
            col = soleOrCap ? carbonBlack : suitColor;
            if (soleOrCap) carbonMask = 1.0;
          }
        }

        // Glossy clearcoat full-face aerodynamic helmet + contoured iridium visor & rubber trim seal
        if (py > 1.52 && ax < 0.16) {
          leatherMask = 0.0;
          float browCurve = (py - 1.622) + ax * ax * 1.35;
          bool inVisor = abs(browCurve) < 0.044 && pz > 0.052 && ax < 0.128 && origMax < 0.045;
          bool gasket = !inVisor && abs(browCurve) < 0.050 && pz > 0.048 && ax < 0.134 && origMax < 0.045;
          bool airVent = pz < 0.04 && ax < 0.024 && py > 1.685 && py < 1.725;
          col = inVisor ? visorCol : (gasket || airVent ? vec3(0.012, 0.014, 0.018) : vec3(0.022, 0.026, 0.034) * (1.0 + weave * 0.12));
          keepBright = 1.0;
          if (inVisor) visorMask = 1.0;
        }

        diffuseColor.rgb = col * mix(foldShade * mix(1.0, 0.94, pore * leatherMask), 1.0, keepBright);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        float onHelmet = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.16) ? 1.0 : 0.0;
        float browCurveR = (vSuitPos.y - 1.622) + vSuitPos.x * vSuitPos.x * 1.35;
        float headVisor = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.128 && vSuitPos.z > 0.052 && abs(browCurveR) < 0.044) ? 1.0 : 0.0;
        float suitRough = mix(0.44, 0.28, (vSuitPos.y < 0.57 && vSuitPos.y > 0.50) ? 1.0 : 0.0);
        roughnessFactor = mix(mix(suitRough, 0.14, onHelmet), 0.05, headVisor);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
        float browCurveM = (vSuitPos.y - 1.622) + vSuitPos.x * vSuitPos.x * 1.35;
        float visorMetal = (vSuitPos.y > 1.52 && abs(vSuitPos.x) < 0.128 && vSuitPos.z > 0.052 && abs(browCurveM) < 0.044) ? 1.0 : 0.0;
        metalnessFactor = mix(metalnessFactor, 0.92, visorMetal);`,
        )
  }
  const bone = (name) => mesh.skeleton.getBoneByName(name)
  const hips = bone('Hips'),
    spine = bone('Spine'),
    spine1 = bone('Spine1'),
    spine2 = bone('Spine2'),
    neck = bone('Neck'),
    head = bone('Head')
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
    hipOffX = 0,
    hipOffY = 0,
    hipOffZ = 0,
    hipVx = 0,
    hipVy = 0,
    hipVz = 0
  const steerRotQ = new Quaternion()

  function pose(turn, tuck, bounce, rank = -1, time = 0, launch = 1, dt = 1 / 60, acc = 0, fall = 0, fallDir = 1, steer = 0) {
    const racing = rank < 0
    if (racing) {
      const mount = smooth(launch)
      const cornerAmt = smooth((Math.abs(turn) - 0.10) / 0.44)
      const leanDir = Math.sign(turn) * cornerAmt
      const stepDt = clampRange(dt || 1 / 60, 0.001, 0.05)

      // Continuous secondary spine/neck G-force spring-damper inertia from acceleration, braking & true corner whip
      const whip = clampRange((turn - prevTurn) / stepDt, -4.0, 4.0) * cornerAmt
      prevTurn = turn
      const gPitch = clampRange(-acc * 0.034, -0.22, 0.20)
      const gRoll = clampRange(whip * 0.038 + leanDir * 0.08, -0.26, 0.26)
      stepJoint(jSpine1, gPitch * 0.55, 0, gRoll * 0.5, 46, 8.6, stepDt)
      stepJoint(jSpine2, gPitch * 0.65, leanDir * 0.06, gRoll * 0.55, 50, 8.8, stepDt)
      stepJoint(jNeck, -gPitch * 0.45, -leanDir * 0.09, -gRoll * 0.42, 54, 9.0, stepDt)

      // Straight/mild turn: rider stays upright & centered while arms turn the handlebar; Real corner: MotoGP hang-off.
      const straightPitch = -0.37 - tuck * 0.44
      const cornerPitch = -0.22 - tuck * 0.16
      const pitch = mixNum(-0.14, mixNum(straightPitch, cornerPitch, cornerAmt), mount)
      hips.rotation.set(0, Math.PI, mixNum(0.04, 0, mount))
      const seatX = mixNum(-0.028, leanDir * 0.21, mount)
      const seatY = mixNum(0.955, 0.985 - tuck * 0.09 * (1 - cornerAmt * 0.55) - cornerAmt * 0.045, mount) + bounce
      const seatZ = mixNum(0.055, 0.145 + tuck * 0.05 - cornerAmt * 0.03, mount)
      hips.position.set(seatX, seatY, seatZ)
      spine.rotation.set(-pitch, -leanDir * 0.22, leanDir * 0.38)
      head.rotation.set(pitch * (0.88 - 0.16 * cornerAmt) - cornerAmt * 0.08, steer * 0.28 - leanDir * 0.38, -leanDir * 0.34)

      // Apply spine1/spine2/neck secondary flex BEFORE IK so hands & feet remain physically anchored on bike
      applyJoint(jSpine1, 1)
      applyJoint(jSpine2, 1)
      applyJoint(jNeck, 1)

      const cs = Math.cos(steer),
        sn = Math.sin(steer)
      steerRotQ.setFromAxisAngle(v(0, 1, 0), steer)

      for (const { s, arm, leg, foot, hand, footBind, grip, fingers } of limbs) {
        const inside = clamp01(s * leanDir)
        const outside = clamp01(-s * leanDir)
        const baseDeck = s < 0 ? v(-0.045, 0.319, -0.18) : v(0.048, 0.333, 0.24)
        const onDeck = baseDeck.clone().add(v(s * 0.042 * inside, 0.014 * inside, 0))
        const footTarget =
          s < 0 && mount < 1
            ? mixVec(v(-0.23, 0.125, 0.02), onDeck, mount).add(v(0, Math.sin(mount * Math.PI) * 0.16, 0))
            : onDeck
        // Upright steering: knees stay tucked calmly; Corner hang-off: inside knee kicks out wide toward apex.
        const raceLegPole = v(
          s * (0.12 + 0.92 * inside) + leanDir * 0.2 - s * 0.05 * outside,
          0.05 - 0.2 * inside,
          -1,
        )
        const legPole =
          s < 0 && mount < 1
            ? mixVec(v(-0.22, 0.15, -1), raceLegPole, mount)
            : raceLegPole
        leg(footTarget, legPole)
        foot.quaternion
          .copy(foot.parent.quaternion)
          .premultiply(foot.parent.parent.quaternion)
          .premultiply(hips.quaternion)
          .invert()
          .multiply(footBind)
        // Hands follow the turned handlebar grips around steering pivot z = -0.485 (palm center locked directly onto rubber grip)
        const armPole = v(
          s * mixNum(0.24, inside > 0.1 ? 0.94 : 0.44, cornerAmt),
          mixNum(-1.0, inside > 0.1 ? -0.58 : -0.26, cornerAmt),
          mixNum(0.18, inside > 0.1 ? 0.12 : 0.48, cornerAmt),
        )
        const wristLocalX = s * 0.266
        const wristLocalZ = 0.160
        const gx = wristLocalX * cs + wristLocalZ * sn
        const gz = -0.485 - wristLocalX * sn + wristLocalZ * cs
        arm(v(gx, 1.242, gz), armPole)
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
    dispose() {
      model.removeFromParent()
      mesh.material.dispose()
      mesh.skeleton.dispose()
    },
  }
}
