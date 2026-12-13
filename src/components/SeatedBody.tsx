import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SeatedPose, Workstation } from '@/lib/preview-furnishings'
import type { Vec3 } from '@/lib/types'
import { staticWorkTime, workFrame } from './desk-work'
import { bendSleeve, finger, outfitFor, palm, sleeve, sweater, trousers } from './seated-geometry'
import { HAND, HIP, LAP_WORKSTATION, NECK, restingPose, shoulderPoint, solveArm, workPose, type BodyPose, type WorkPose } from './seated-pose'
import { SeatedHead } from './SeatedHead'

const noRaycast = () => null
const sides = [1, -1] as const
const fingers = [
  { name: 'index', length: 0.93 }, { name: 'middle', length: 1 },
  { name: 'ring', length: 0.92 }, { name: 'little', length: 0.73 },
]

function makeBody(variant: number, seatHeight: number) {
  const outfit = outfitFor(variant)
  const torso = sweater(outfit), legs = trousers(outfit, seatHeight), digit = finger(outfit.skin)
  const arms = sides.map(side => ({
    sleeve: sleeve(outfit), palm: palm(outfit.skin, side),
    hand: null as THREE.Group | null, fingers: [] as (THREE.Mesh | null)[],
  }))
  return {
    outfit, torso, legs, digit, arms,
    dispose() {
      torso.dispose()
      legs.dispose()
      digit.dispose()
      for (const arm of arms) {
        arm.sleeve.geometry.dispose()
        arm.palm.dispose()
      }
    },
  }
}

function blendPose(current: BodyPose, target: BodyPose, amount: number) {
  const mix = (a: number, b: number) => a + (b - a) * amount
  current.lean = mix(current.lean, target.lean)
  current.headPitch = mix(current.headPitch, target.headPitch)
  current.headYaw = mix(current.headYaw, target.headYaw)
  current.headRoll = mix(current.headRoll, target.headRoll)
  current.hands.forEach((hand, index) => {
    const goal = target.hands[index]
    for (const key of ['position', 'direction', 'pole'] as const) hand[key] = hand[key].map((value, axis) => mix(value, goal[key][axis])) as Vec3
  })
}

const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3()
const direction = new THREE.Vector3(), pole = new THREE.Vector3(), origin = new THREE.Vector3(), up = new THREE.Vector3(), matrix = new THREE.Matrix4()

function applyArm(rig: ReturnType<typeof makeBody>['arms'][number], index: number, { base, handOffsets, strikes }: WorkPose) {
  const side = sides[index], hand = base.hands[index]
  shoulder.fromArray(shoulderPoint(base.lean, side))
  direction.fromArray(hand.direction).normalize()
  wrist.fromArray(hand.position).add(origin.fromArray(handOffsets[index])).addScaledVector(direction, -HAND)
  solveArm(shoulder, wrist, pole.fromArray(hand.pole), elbow, wrist)
  bendSleeve(rig.sleeve, shoulder, elbow, wrist)
  if (!rig.hand) return
  rig.hand.position.copy(wrist).addScaledVector(direction, HAND)
  // Rotate the wrist as the fingers gather under the chin.
  const curl = THREE.MathUtils.smoothstep(direction.y, 0.4, 0.9)
  up.set(side * 0.65 * curl, 1 - curl, -curl)
  rig.hand.quaternion.setFromRotationMatrix(matrix.lookAt(direction, origin.set(0, 0, 0), up))
  rig.fingers.forEach((mesh, i) => {
    if (mesh) mesh.rotation.x = 0.03 * i + curl * (0.8 + 0.13 * i) + (strikes[index].finger === i ? strikes[index].amount : 0)
  })
}

export function SeatedBody({ seatHeight, variant, pose, workSeed, workstation, animate }: {
  seatHeight: number; variant: number; pose?: SeatedPose; workSeed?: number; workstation?: Workstation; animate: boolean
}) {
  const model = useMemo(() => makeBody(variant, seatHeight), [variant, seatHeight])
  useEffect(() => () => model.dispose(), [model])
  const station = workstation ?? (pose === 'laptop' ? LAP_WORKSTATION : undefined)
  const seed = station ? workSeed : undefined
  const torso = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null), eyes = useRef<THREE.Group>(null)
  const motion = useRef<{ pose: BodyPose; last: number } | null>(null)

  function target(time: number): WorkPose {
    return station && seed !== undefined ? workPose(station, workFrame(seed, time), time) : {
      base: restingPose(pose), handOffsets: [[0, 0, 0], [0, 0, 0]],
      strikes: [{ finger: 0, amount: 0 }, { finger: 0, amount: 0 }], blink: 0,
    }
  }

  function apply(frame: WorkPose) {
    const { lean, headPitch, headYaw, headRoll } = frame.base
    torso.current?.rotation.set(lean, 0, 0)
    head.current?.rotation.set(headPitch, headYaw, headRoll, 'YXZ')
    if (eyes.current) {
      eyes.current.scale.y = 1 - frame.blink * 0.92
      eyes.current.position.set(0.005 * headYaw, 0.083 - 0.003 * (headPitch + lean), 0)
    }
    model.arms.forEach((arm, index) => applyArm(arm, index, frame))
  }

  useLayoutEffect(() => {
    const time = animate ? performance.now() / 1000 : staticWorkTime(seed ?? 0)
    const frame = target(time)
    motion.current = { pose: frame.base, last: time }
    apply({ ...frame, blink: animate ? frame.blink : 0 })
  })

  useFrame(() => {
    const current = motion.current
    if (!animate || seed === undefined || !current || document.hidden) return
    const now = performance.now() / 1000
    const dt = Math.min(now - current.last, 0.1)
    current.last = now
    const frame = target(now)
    blendPose(current.pose, frame.base, 1 - Math.exp(-7 * dt))
    apply({ ...frame, base: current.pose })
  })

  return <group>
    <mesh geometry={model.legs} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.87}/></mesh>
    <group ref={torso} position={HIP}>
      <mesh geometry={model.torso} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.95}/></mesh>
      <group ref={head} position={NECK}>
        <SeatedHead skin={model.outfit.skin} hair={model.outfit.hair} variant={variant} eyes={eyes}/>
      </group>
    </group>
    {model.arms.map((rig, index) => <group key={sides[index]}>
      <mesh geometry={rig.sleeve.geometry} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.95}/></mesh>
      <group ref={group => { rig.hand = group }}>
        <mesh geometry={rig.palm} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.8}/></mesh>
        {fingers.map(({ name, length }, i) => <mesh key={name} geometry={model.digit} ref={mesh => { rig.fingers[i] = mesh }}
          position={[sides[index] * (i - 1.5) * 0.017, 0, 0.024]} scale={[1, 1, length]} castShadow receiveShadow raycast={noRaycast}>
          <meshStandardMaterial vertexColors roughness={0.8}/>
        </mesh>)}
      </group>
    </group>)}
  </group>
}
