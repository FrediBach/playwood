import { describe, expect, it } from 'vitest'
import { Box3, Mesh, Vector3 } from 'three'
import { createCatRig, pawStep } from './cat-rig'
import { CAT_STRIDE, catPose, createCat, createCatSetting, SLEEPING_POSE } from './room-cat'
import { getRoomRug } from './room-layout'
import { createVacuumPlan } from './robot-vacuum-navigation'

describe('tabby movement', () => {
  it('keeps the supporting paws planted and lifts the returning paws over a full stride', () => {
    let lifted = 0
    for (let i = 0; i < 100; i++) {
      const gait = i * Math.PI * 2 / 100
      let grounded = 0
      for (const hind of [true, false]) for (const side of [-1, 1]) {
        const foot = pawStep(gait, hind, side)
        if (foot.height > 0.001) {
          lifted = Math.max(lifted, foot.height)
          continue
        }
        grounded++
        const next = pawStep(gait + Math.PI * 2 / 100, hind, side)
        if (!next.height) expect(foot.offset - next.offset).toBeCloseTo(CAT_STRIDE * 1000 / 100, 5)
      }
      expect(grounded).toBeGreaterThanOrEqual(2)
    }
    expect(lifted).toBeGreaterThan(20)
  })

  it('curls down to the floor, rises, and lifts all four feet to clear the chair', () => {
    const bounds = new Box3(new Vector3(-0.7, 0, -0.35), new Vector3(0.7, 1.2, 0.35))
    const state = createCat(createCatSetting(createVacuumPlan(bounds, [])!, bounds, getRoomRug(bounds))!)
    const rig = createCatRig()
    const measure = (pose: typeof SLEEPING_POSE) => {
      rig.applyPose(pose, 0, 0)
      rig.root.updateMatrixWorld()
      const extent = new Box3(), vertex = new Vector3()
      rig.root.traverseVisible(part => {
        if (!(part instanceof Mesh) || part.material.transparent) return
        const position = part.geometry.attributes.position
        for (let i = 0; i < position.count; i++) {
          extent.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld))
        }
      })
      return extent
    }
    try {
      const sleeping = measure(SLEEPING_POSE)
      expect(sleeping.min.y).toBeCloseTo(0, 3)
      expect(sleeping.max.y).toBeLessThan(0.2)
      const walking = measure(catPose({ ...state, phase: 'walking', speed: 0.45 }, null))
      expect(walking.min.y).toBeCloseTo(0, 3)
      expect(walking.max.y).toBeGreaterThan(sleeping.max.y + 0.1)
      const airborne = measure(catPose({ ...state, phase: 'leaping', time: 0.27 }, null))
      expect(airborne.min.y).toBeGreaterThan(0.02)
    } finally {
      rig.dispose()
    }
  })
})
