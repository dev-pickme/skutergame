import { Color, Quaternion, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

const v = (x, y, z) => new Vector3(x, y, z)

// Two-bone IK in scooter coordinates. The pole determines the knee/elbow direction.
function limb(start, middle, end) {
  const a = middle.position.length(), b = end.position.length()
  const bindA = start.quaternion.clone(), bindB = middle.quaternion.clone()
  const axisA = middle.position.clone().normalize().applyQuaternion(bindA)
  const axisB = end.position.clone().normalize().applyQuaternion(bindB)
  const parent = new Quaternion(), joint = v(), dir = v(), plane = v()
  const first = v(), second = v(), delta = new Quaternion()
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
    const along = (a*a + d*d - b*b) / (2*d)
    plane.copy(pole).addScaledVector(dir, -dir.dot(pole)).normalize()
    first.copy(dir).multiplyScalar(along).addScaledVector(plane, Math.sqrt(Math.max(0, a*a - along*along)))
    second.copy(dir).multiplyScalar(d).sub(first)
    first.normalize().applyQuaternion(parent.invert())
    start.quaternion.copy(delta.setFromUnitVectors(axisA, first)).multiply(bindA)
    second.normalize().applyQuaternion(parent).applyQuaternion(delta.copy(start.quaternion).invert())
    middle.quaternion.copy(delta.setFromUnitVectors(axisB, second)).multiply(bindB)
  }
}

export function createRacer(template, color) {
  const model = clone(template)
  const mesh = model.getObjectByName('Ch20')
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  mesh.material = mesh.material.clone()
  // Recolor red leather in linear space, keeping the diffuse grain and neutral trim.
  const tint = new Color(color)
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.suitColor = { value: tint }
    shader.fragmentShader = 'uniform vec3 suitColor;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float red = diffuseColor.r;
       float panel = smoothstep(0.025, 0.16, red - max(diffuseColor.g, diffuseColor.b));
       diffuseColor.rgb = mix(diffuseColor.rgb, suitColor * min(1.35, red * 2.1), panel);`,
    )
  }
  const bone = name => mesh.skeleton.getBoneByName(name)
  const hips = bone('Hips'), spine = bone('Spine'), head = bone('Head')
  // The imported rider faces +Z. The scooter travels along -Z.
  hips.rotation.y = Math.PI
  const limbs = ['Left', 'Right'].map((side, i) => ({
    s: i ? 1 : -1,
    arm: limb(bone(side+'Arm'), bone(side+'ForeArm'), bone(side+'Hand')),
    leg: limb(bone(side+'UpLeg'), bone(side+'Leg'), bone(side+'Foot')),
    foot: bone(side+'Foot'), hand: bone(side+'Hand'),
    footBind: bone(side+'Foot').getWorldQuaternion(new Quaternion()),
    handBind: bone(side+'Hand').quaternion.clone(),
    grip: new Quaternion().setFromAxisAngle(v(0, 1, 0), (i ? 1 : -1) * Math.PI / 2)
      .multiply(bone(side+'Hand').getWorldQuaternion(new Quaternion())),
  }))
  // Close each finger around the bar in its own bind frame.
  for (const side of ['Left', 'Right']) {
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      for (let i = 3; i >= 1; i--) {
        const joint = bone(side + 'Hand' + finger + i)
        if (!joint) continue
        const axis = v(0, 0, side === 'Left' ? 1 : -1)
          .applyQuaternion(joint.getWorldQuaternion(new Quaternion()).invert())
        joint.rotateOnAxis(axis, i === 1 ? 0.9 : 1.15)
      }
    }
  }
  function pose(turn, tuck, bounce, rank = -1) {
    const racing = rank < 0
    const pitch = racing ? -0.31 - tuck * 0.46 : -0.04
    hips.position.set(turn * 0.065, (racing ? 1.077 - tuck * 0.06 : 1.21) + bounce, racing ? 0.102 : 0)
    spine.rotation.set(-pitch, 0, turn * 0.22)
    head.rotation.set(pitch * 0.85, -turn * 0.48, -turn * 0.27)
    for (const { s, arm, leg, foot, hand, footBind, handBind, grip } of limbs) {
      leg(v(s * (racing ? 0.064 : 0.15), racing ? 0.332 : 0.36, racing ? s * 0.165 : 0), v(s * 0.3 + turn * 0.35, 0, -1))
      foot.quaternion.copy(foot.parent.quaternion).premultiply(foot.parent.parent.quaternion)
        .premultiply(hips.quaternion).invert().multiply(footBind)
      const cheer = rank === 0 || s === (rank === 1 ? 1 : -1)
      const wrist = racing ? v(s * 0.28, 1.254, -0.302)
        : cheer ? v(s * (0.36 + bounce * 5), 2.08, -0.12) : v(s * 0.26, 1.19, -0.16)
      arm(wrist, v(s * 0.65, -1, 0.32))
      hand.quaternion.copy(handBind)
      if (racing) {
        hand.quaternion.identity()
        for (let p = hand.parent; p.isBone; p = p.parent) hand.quaternion.premultiply(p.quaternion)
        hand.quaternion.invert().multiply(grip)
      }
    }
  }
  return { model, head, pose, dispose() {
    model.removeFromParent()
    mesh.material.dispose()
    mesh.skeleton.dispose()
  } }
}
