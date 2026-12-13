import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { createCatRig } from './cat-rig'
import type { VacuumPlan, VacuumPoint } from './robot-vacuum-navigation'
import { catFloorOffset, catPose, createCat, reconcileCat, SLEEPING_POSE, stepCat, type CatPose, type CatSetting, type CatState } from './room-cat'

const POSE_KEYS = Object.keys(SLEEPING_POSE) as (keyof CatPose)[]

/**
 * A cat that sleeps on the rug and moves out of the vacuum's way. It shares the
 * vacuum session: editing the project starts a new story at the rug, while
 * furnishing toggles keep its progress. It never edits project state.
 */
export function RoomCat({ setting, plan, vacuum, session }: { setting: CatSetting; plan: VacuumPlan; vacuum: RefObject<VacuumPoint | null>; session: object }) {
  const invalidate = useThree(state => state.invalidate)
  const rig = useMemo(createCatRig, [])
  useEffect(() => () => rig.dispose(), [rig])
  const root = useRef<THREE.Group>(null)
  const cat = useRef<{ session: object; state: CatState; pose: CatPose; last: number } | null>(null)

  useLayoutEffect(() => {
    if (!cat.current || cat.current.session !== session) {
      cat.current = { session, state: createCat(setting), pose: { ...SLEEPING_POSE }, last: 0 }
    } else reconcileCat(cat.current.state, setting)
    if (root.current) root.current.userData = cat.current.state
    invalidate()
  }, [setting, session, invalidate])

  useFrame(() => {
    const current = cat.current, group = root.current
    if (!current || !group || document.hidden) return
    const now = performance.now()
    const dt = current.last ? Math.min((now - current.last) / 1000, 0.1) : 0
    current.last = now
    const robot = vacuum.current
    const busy = stepCat(current.state, setting, robot, dt)
    const target = catPose(current.state, robot)
    let settling = false
    for (const key of POSE_KEYS) {
      // Curling and uncurling are slower than ear and eye movements.
      const rate = key === 'curl' || key === 'roll' ? 4 : key === 'eyes' || key === 'ears' ? 9 : key === 'leap' ? 22 : 6.5
      const value = current.pose[key] + (target[key] - current.pose[key]) * (dt ? 1 - Math.exp(-rate * dt) : 1)
      if (Math.abs(value - target[key]) > 0.002) settling = true
      current.pose[key] = value
    }
    const state = current.state
    const airborne = state.phase === 'leaping'
    const surface = state.onSofa || airborne ? state.y : catFloorOffset(setting.rug, state)
    group.position.set(state.x, plan.floorY + surface, state.z)
    group.rotation.y = state.heading
    rig.applyPose(current.pose, state.gait, now / 1000, airborne)
    // A resting cat only animates while the vacuum is already requesting frames.
    if (busy || settling) invalidate()
  })

  return <group ref={root} name="Room cat"><primitive object={rig.root} /></group>
}
