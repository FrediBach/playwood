import * as THREE from 'three'
import { catGeometry, contactPatch, cream, ginger, LEG_ROWS, LEG_SIDES, limb, marmalade, rings, stripe } from './cat-geometry'
import { CAT_STRIDE, type CatPose } from './room-cat'

const { lerp, smoothstep, clamp } = THREE.MathUtils
const tau = Math.PI * 2
const ROWS = 85, SIDES = 36
const TAIL_ROWS = 65, TAIL_SIDES = 14

// Store the straight coat once. Its cross sections bend with the spine,
// keeping the markings fixed to the skin as the cat rolls into a crescent.
function coat() {
  return rings(ROWS, SIDES, (t, a, point, color) => {
    const d = t * 400 - 210
    const y = -Math.cos(a)
    const cap = Math.sqrt(1 - clamp((d - clamp(d, -124, 98)) / (d < 0 ? 86 : 92), -1, 1) ** 2)
    const rump = Math.exp(-(((d + 112) / 66) ** 2))
    const chest = Math.exp(-(((d - 94) / 64) ** 2))
    point.set(Math.sin(a) * cap * (69 + 15 * rump + 6 * chest), y * cap * (74 + 12 * rump + 6 * chest), d)
    color.copy(marmalade).lerp(ginger, smoothstep(y, -0.4, 0.9))
    const band = (d - 24 * y * y + 13 * Math.sin(a * 2) + 190) / 48
    const width = smoothstep(y, -0.28 + 0.17 * Math.cos(d * 0.06), 0.62) * 0.29
    color.lerp(stripe, smoothstep(width - Math.abs(band - Math.round(band)), 0, 0.23) * 0.82)
    color.lerp(cream, smoothstep(-y + 1.5 * smoothstep(d, 94, 181), 0.57, 0.81))
  })
}

function stripedTail() {
  return rings(TAIL_ROWS, TAIL_SIDES, (t, a, point, color) => {
    const r = (25 - 8 * t) * Math.sqrt(1 - smoothstep(t, 0.92, 1))
    point.set(Math.cos(a) * r, Math.sin(a) * r, t)
    color.copy(ginger).lerp(marmalade, t)
    color.lerp(stripe, smoothstep(Math.cos(t * 5 * tau), -0.05, 0.45))
    color.lerp(cream, smoothstep(t, 0.84, 0.86))
  })
}

/** Continuous bend, with straight extensions beyond the shoulders and pelvis. */
function spine(out: THREE.Vector3, d: number, pose: CatPose, gait: number, time: number) {
  const { curl, rise, sit, walk, leap, crouch, wiggle } = pose
  const arc = clamp(d, -132, 132)
  const mid = 1.53 * curl, yaw = mid - arc * curl / 96
  // Midpoint chord of the arc. The straight pose is its zero-curvature limit.
  const half = (mid - yaw) / 2
  const chord = half ? arc * Math.sin(half) / half : arc
  const front = smoothstep(d, -115, 115)
  const stride = gait - front * 1.7
  const height = lerp(77, 169, rise) + 5 * Math.cos(stride * 2) * walk
  const y = lerp(height, 81 + 117 * front, sit) - (23 + 18 * front) * crouch + (front * 72 - 33) * leap
  out.set(
    chord * Math.sin(mid - half) + (d - arc) * Math.sin(yaw)
      + 5 * Math.sin(stride) * walk + Math.sin(time * 17) * 11 * wiggle * (1 - front),
    y + 7 * (1 - front) + smoothstep(d, 94, 190) * 46 * rise,
    (chord * Math.cos(mid - half) + (d - arc) * Math.cos(yaw)) * (1 - 0.26 * sit) - curl * 85,
  )
  return yaw
}

// A fixed buffer, rewritten in place. Avoid a bounds scan after every bend.
function flexible(shape: THREE.BufferGeometry) {
  shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 190, 0), 610)
  const position = shape.attributes.position as THREE.BufferAttribute
  position.setUsage(THREE.DynamicDrawUsage)
  const normal = shape.attributes.normal as THREE.BufferAttribute
  normal.setUsage(THREE.DynamicDrawUsage)
  return {
    shape, position, rest: position.clone(),
    update() {
      position.needsUpdate = true
      shape.computeVertexNormals()
    },
  }
}

/** Hind paws land just before the forepaws on the same side. During
 * contact the foot moves backward exactly as fast as the root moves forward. */
export function pawStep(gait: number, hind: boolean, side: number) {
  const phase = (gait / tau + (hind ? 0.22 : 0) + (side > 0 ? 0.5 : 0)) % 1
  const contact = 0.55
  const swing = Math.max(0, (phase - contact) / (1 - contact))
  return {
    offset: (contact / 2 - phase + smoothstep(swing, 0, 1)) * CAT_STRIDE * 1000,
    height: Math.sin(swing * Math.PI) ** 2 * 41,
  }
}

export function createCatRig() {
  const root = new THREE.Group()
  root.scale.setScalar(0.001)
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26 })
  const shapes = { ...catGeometry(), body: coat(), tail: stripedTail(), patch: contactPatch() }
  const shadow = new THREE.MeshBasicMaterial({ vertexColors: true, color: '#452911', transparent: true, opacity: 0.38, depthWrite: false })
  const ground = new THREE.Group()
  const shade = new THREE.Mesh(shapes.patch, shadow)
  ground.add(shade)
  root.add(ground)
  function part(shape: THREE.BufferGeometry, parent: THREE.Object3D = root, material = fur) {
    const mesh = new THREE.Mesh(shape, material)
    mesh.castShadow = mesh.receiveShadow = material === fur
    parent.add(mesh)
    return mesh
  }
  const body = flexible(part(shapes.body).geometry)
  const tail = flexible(part(shapes.tail).geometry)
  const head = part(shapes.face)
  const face = [-1, 1].map(side => {
    const ear = part(side < 0 ? shapes.left : shapes.right, head)
    ear.position.set(44 * side, 34, -10)
    const eye = part(shapes.eye, head, glass)
    const lid = part(shapes.lid, head)
    for (const piece of [eye, lid]) {
      piece.position.set(side * 34, 0, 63)
      piece.rotation.y = side * 0.36
    }
    eye.scale.z = 0.68
    eye.position.z -= 1.3
    return { side, ear, eye, lid }
  })
  const legs = [-1, 1].flatMap(side => [true, false].map(hind => ({
    side, hind, limb: flexible(part(limb(hind)).geometry), paw: part(shapes.paw), contact: shade.clone(),
  })))

  for (const leg of legs) ground.add(leg.contact)

  const center = new THREE.Vector3(), lateral = new THREE.Vector3(), vertical = new THREE.Vector3()
  const joint = new THREE.Vector3(), axis = new THREE.Vector3(), forward = new THREE.Vector3()

  function bendBack(pose: CatPose, gait: number, time: number) {
    for (let row = 0; row < ROWS; row++) {
      const d = body.rest.getZ(row * SIDES)
      const yaw = spine(center, d, pose, gait, time)
      lateral.set(Math.cos(yaw), 0, -Math.sin(yaw))
      const breath = Math.sin(time * 1.93) * 0.026 * (1 - pose.rise * 0.7) * smoothstep(d, -120, 0)
      const roll = pose.roll + 0.04 * pose.walk * Math.sin(gait + d * 0.014)
      const sin = Math.sin(roll), cos = Math.cos(roll)
      for (let i = row * SIDES; i < (row + 1) * SIDES; i++) {
        const x = body.rest.getX(i), y = body.rest.getY(i)
        const w = (x * cos - y * sin) * (1 + breath)
        body.position.setXYZ(i, center.x + w * lateral.x, Math.max(2, center.y + (x * sin + y * cos) * (1 + breath)), center.z + w * lateral.z)
      }
    }
    body.update()
  }

  function curlTail(pose: CatPose, gait: number, time: number) {
    const { tailLift, tailHook, curl, leap, crouch } = pose
    const base = spine(center, -164, pose, gait, time)
    center.y += 25
    lateral.set(Math.cos(base), 0, -Math.sin(base))
    for (let row = 0; row < TAIL_ROWS; row++) {
      const t = row / (TAIL_ROWS - 1)
      const sway = 0.32 * Math.sin(time * 2.1 - 4 * t) * tailLift + 0.46 * Math.sin(time * 12 - 4 * t) * crouch * t
      const yaw = base - Math.PI + curl * (2.44 * t + 0.04) + sway + pose.sit * 1.9 * t
      const up = 1.51 - 0.82 * Math.exp(-t * 12) + 1.83 * tailHook * smoothstep(t, 0.56, 1)
      const drop = -1.08 * (1 - smoothstep(t, 0.22, 0.49))
      const pitch = lerp(drop, up, smoothstep(tailLift, 0.35, 1)) * (1 - leap) - leap * 0.23
      axis.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      if (row) center.addScaledVector(axis, (309 - 37 * curl) / (TAIL_ROWS - 1))
      center.y = Math.max(center.y, 25 - 7 * t)
      // Parallel transport prevents the cross section flipping at a vertical tip.
      vertical.crossVectors(axis, lateral).normalize()
      lateral.crossVectors(vertical, axis)
      for (let i = row * TAIL_SIDES; i < (row + 1) * TAIL_SIDES; i++) {
        joint.copy(center).addScaledVector(lateral, tail.rest.getX(i)).addScaledVector(vertical, tail.rest.getY(i))
        tail.position.setXYZ(i, joint.x, joint.y, joint.z)
      }
    }
    tail.update()
  }

  // Sweep a tapered leg down a rounded path through the knee. Keep the
  // cross sections perpendicular to the leg even at full extension.
  const point = new THREE.Vector3()
  function bendLeg(limb: ReturnType<typeof flexible>, paw: THREE.Vector3, hind: boolean, curl: number) {
    const span = paw.distanceTo(center)
    const bend = Math.sqrt(Math.max(0, (hind ? 96 : 81) ** 2 - (span / 2) ** 2))
    joint.lerpVectors(center, paw, 0.5).addScaledVector(forward, (hind ? 1.65 : -0.88) * bend * (1 - 0.8 * curl))
    joint.y = Math.max(joint.y, hind ? 54 : 34)
    // Limit the change in slope on the inside of a tightly folded leg.
    const flex = smoothstep(center.y - paw.y, 40, 160) * 0.68
    for (let row = 0; row < LEG_ROWS; row++) {
      const t = row / (LEG_ROWS - 1)
      point.copy(center).multiplyScalar((1 - t) ** 2).addScaledVector(joint, 2 * (1 - t) * t).addScaledVector(paw, t * t)
      axis.subVectors(joint, center).multiplyScalar(1 - t).addScaledVector(vertical.subVectors(paw, joint), t)
      axis.lerp(vertical.subVectors(paw, center).multiplyScalar(0.5), 1 - flex)
      vertical.crossVectors(axis, lateral).normalize()
      for (let i = row * LEG_SIDES; i < (row + 1) * LEG_SIDES; i++) {
        axis.copy(point).addScaledVector(lateral, limb.rest.getX(i)).addScaledVector(vertical, limb.rest.getY(i))
        limb.position.setXYZ(i, axis.x, Math.max(1, axis.y), axis.z)
      }
    }
    limb.update()
  }

  function applyPose(pose: CatPose, gait: number, time: number, airborne = false) {
    const { curl, rise, sit, walk, leap, crouch, eyes, ears } = pose
    ground.visible = !airborne
    ground.position.y = 0.8
    shade.scale.set(157 + 76 * curl, 1, 260 - 44 * curl)
    shade.position.z = -15 * curl
    shadow.opacity = 0.21 + 0.23 * (1 - rise)
    bendBack(pose, gait, time)
    curlTail(pose, gait, time)
    spine(head.position, 167, pose, gait, time)
    head.position.x -= 39 * curl
    head.position.y += 4 + rise * 27 + sit * 17 + (1 - rise) * pose.headLift * 65 + Math.sin(time * 1.93) * 1.5
    head.position.z += 27 * rise - 32 * sit
    head.rotation.set(pose.headPitch + 0.027 * walk * Math.cos(gait * 2), pose.headYaw + 0.1 * curl, pose.headTilt, 'YXZ')
    for (const { side, ear, eye, lid } of face) {
      const blink = smoothstep(Math.abs(time % 4.7 - 4.55), 0.018, 0.12)
      const opening = eyes * blink
      eye.visible = opening > 0.13
      eye.scale.y = opening
      lid.visible = !eye.visible
      const flick = Math.max(0, Math.sin(time * 2.8 + side)) ** 38 * (1 - ears)
      ear.rotation.set(-0.28 * (1 - ears) - 0.38 * flick, side * (0.26 - 0.14 * ears + 0.35 * flick), -side * (0.29 - ears * 0.33))
    }
    for (const { side, hind, limb, paw, contact } of legs) {
      const yaw = spine(center, hind ? -114 : 109, pose, gait, time)
      lateral.set(Math.cos(yaw), 0, -Math.sin(yaw))
      forward.set(Math.sin(yaw), 0, Math.cos(yaw))
      center.addScaledVector(lateral, side * (hind ? 43 : 39) - curl * (hind ? 0 : 19))
      center.y -= 14
      const step = pawStep(gait, hind, side)
      const reach = hind ? 13 + 64 * sit - 147 * leap : 9 + 61 * curl + 46 * crouch + 146 * leap
      // The shoulders and pelvis sweep opposite arcs during the settling turn.
      const pivot = pose.turn * step.offset * walk
      paw.position.copy(center)
        .addScaledVector(forward, reach + walk * step.offset * (1 - Math.abs(pose.turn)) - side * 0.34 * pivot)
        .addScaledVector(lateral, (hind ? -0.46 : 0.46) * pivot)
      paw.position.y = 15 + step.height * walk + leap * (hind ? 58 : 122)
      paw.rotation.set((hind ? 1.6 : -0.18) * leap, yaw + side * 0.1, 0, 'YXZ')
      const weight = 1 - smoothstep(paw.position.y, 15, 51)
      contact.position.set(paw.position.x, 0, paw.position.z + 6)
      contact.scale.set(45 * weight, 1, 53 * weight)
      bendLeg(limb, paw.position, hind, curl)
    }
  }

  return {
    root, applyPose,
    dispose() {
      Object.values(shapes).forEach(shape => shape.dispose())
      legs.forEach(leg => leg.limb.shape.dispose())
      fur.dispose()
      glass.dispose()
      shadow.dispose()
    },
  }
}
