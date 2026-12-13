import * as THREE from 'three'
import type { Vec3 } from '@/lib/types'
import { UPPER_ARM } from './seated-pose'

// Each garment is cut from a succession of elliptical sections in millimetres.
// Batch the pieces that move together into one vertex-coloured mesh.
type Section = [height: number, halfWidth: number, halfDepth: number, centreZ?: number, tint?: string]
class Pattern {
  private positions: number[] = []
  private colours: number[] = []
  private indices: number[] = []

  add(colour: string, sections: Section[], origin: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0], count = 24) {
    const point = new THREE.Vector3(), tint = new THREE.Color(colour)
    const basis = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)).setPosition(...origin)
    for (const [row, [height, width, depth, z = 0, shade]] of sections.entries()) {
      const offset = this.positions.length / 3
      if (shade) tint.set(shade)
      for (let i = 0; i < count; i++) {
        const angle = i * Math.PI * 2 / count
        point.set(width * Math.sin(angle), height, depth * Math.cos(angle) + z).applyMatrix4(basis)
        this.positions.push(point.x / 1000, point.y / 1000, point.z / 1000)
        this.colours.push(tint.r, tint.g, tint.b)
        if (row) {
          const a = offset + i, b = offset + (i + 1) % count
          this.indices.push(a - count, b - count, a, b - count, b, a)
        }
      }
    }
  }

  finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    return geometry
  }
}

const outfits = [
  { skin: '#bc8c6b', hair: '#443a31', knit: '#728667', stripe: '#eddbad', denim: '#465562', shoe: '#ae6141' },
  { skin: '#8d5f45', hair: '#291f1c', knit: '#466684', stripe: '#dcb67f', denim: '#47434a', shoe: '#695047' },
  { skin: '#e2b99a', hair: '#9b6a3f', knit: '#617685', stripe: '#f1dfc3', denim: '#b7a185', shoe: '#804d38' },
  { skin: '#865038', hair: '#2d2224', knit: '#f2e7d3', stripe: '#b55232', denim: '#354c4d', shoe: '#a25437' },
  { skin: '#d5a684', hair: '#6d6a66', knit: '#974e51', stripe: '#edc498', denim: '#4a4440', shoe: '#734a37' },
]
type Outfit = typeof outfits[number]
export const outfitFor = (variant: number) => outfits[variant % outfits.length]
const shade = (colour: string, amount: number) => '#' + new THREE.Color(colour).multiplyScalar(amount).getHexString()
const cream = '#f4e9d1'

export function sweater({ skin, knit, stripe }: Outfit) {
  const shape = new Pattern(), rib = shade(knit, 0.8)
  // The back bows out near the shoulder blades. The hem pools in folds above the hips.
  shape.add(rib, [
    [16, 0, 0], [17, 151, 103], [21, 156, 109], [52, 158, 110],
    [55, 157, 108, 0, knit], [63, 168, 115], [78, 171, 117], [96, 167, 111],
    [109, 158, 110, -2], [118, 161, 111, -4], [157, 151, 106, -6],
    [216, 151, 106, -10], [271, 162, 114, -8], [313, 170, 117, -6],
    [335, 174, 115, -7], [336, 174, 115, -7, stripe], [360, 177, 112, -8],
    [361, 177, 112, -8, knit], [371, 178, 109, -8], [372, 178, 109, -8, stripe],
    [379, 178, 106, -8], [380, 178, 106, -8, knit],
    [403, 178, 99, -8], [425, 167, 90, -8], [442, 147, 78, -6], [455, 112, 66, -4], [478, 58, 47], [479, 0, 0],
  ], undefined, undefined, 36)
  shape.add(rib, [
    [466, 60, 53], [470, 66, 56], [484, 59, 52], [489, 53, 47], [490, 37, 31], [481, 32, 30],
  ])
  shape.add(skin, [[449, 45, 42], [498, 39, 37, 6], [549, 41, 39, 11], [581, 47, 40, 14]])
  return shape.finish()
}

export function trousers({ denim, shoe }: Outfit, seatHeight: number) {
  const shape = new Pattern(), cuff = shade(denim, 1.46), floor = -1000 * seatHeight
  shape.add(denim, [[0, 0, 0], [2, 116, 93], [19, 151, 115], [56, 170, 125], [115, 164, 117], [143, 120, 83], [151, 0, 0]])
  for (const side of [-1, 1]) {
    // Offset the feet and turn the toes out a little so the legs aren't parallel.
    const heel = side > 0 ? 354 : 323
    shape.add(denim, [
      [-60, 0, 0], [-40, 63, 60], [12, 82, 77], [119, 76, 75, 2],
      [239, 68, 72, 9], [288, 64, 66, 12], [322, 60, 60, 18], [346, 48, 50, 20], [360, 19, 23, 22], [362, 0, 0, 22],
    ], [side * 85, 78, 0], [Math.PI / 2, side * 0.06, 0])
    shape.add(denim, [
      [floor + 112, 38, 40, heel], [floor + 159, 44, 48, heel - 4],
      [floor + 172, 47, 48, heel - 10], [floor + 189, 44, 49, heel - 6],
      [-138, 56, 59, 319], [-75, 58, 60, 313], [-31, 55, 57, 311],
      [-19, 59, 62, 306], [32, 63, 67, 295], [69, 58, 61, 298], [93, 0, 0, 300],
    ], [side * 103, 0, 0])
    const ankle: Vec3 = [side * 103, floor, heel]
    shape.add(cuff, [[119, 30, 30], [119, 46, 48], [123, 47, 49], [152, 47, 50, -3], [155, 43, 45, -3]], ankle)
    shape.add('#c58038', [[46, 33, 34], [105, 33, 35], [107, 34, 36, 0, cream], [113, 34, 36], [114, 34, 36, 0, '#c58038'], [142, 35, 37]], ankle)
    const toe: Vec3 = [0, side * 0.15, 0]
    shape.add(cream, [[0, 0, 0, 55], [0, 48, 110, 55], [4, 51, 114, 55], [21, 52, 115, 55], [25, 50, 112, 55], [26, 0, 0, 55]], ankle, toe)
    shape.add(shoe, [
      [19, 48, 110, 55], [33, 51, 112, 56], [44, 50, 108, 54], [52, 46, 96, 44],
      [61, 44, 71, 18], [79, 42, 52, 3], [85, 41, 44], [83, 30, 30],
    ], ankle, toe)
    for (const d of [0, 1, 2]) {
      const z = 52 + d * 20
      shape.add(cream, [[-24, 0, 0], [-20, 4, 4], [20, 4, 4], [24, 0, 0]],
        [side * (103 + z * 0.15), floor + 79 - d * 8, heel + z], [0, toe[1], Math.PI / 2], 8)
    }
  }
  return shape.finish()
}

const SIDES = 16
export function sleeve({ knit, stripe, skin }: Outfit) {
  const shape = new Pattern(), rib = shade(knit, 0.78)
  shape.add(knit, [
    [-43, 0, 0], [-38, 30, 30], [-22, 46, 46], [0, 54, 54], [36, 58, 58],
    [65, 55, 55], [66, 55, 55, 0, stripe], [73, 55, 55], [74, 55, 55, 0, knit],
    [84, 54, 54], [85, 54, 54, 0, stripe], [109, 53, 53], [110, 53, 53, 0, knit],
    [172, 48, 48], [193, 49, 49], [207, 45, 45], [233, 48, 48], [252, 48, 48],
    [270, 49, 49], [288, 48, 48], [307, 46, 46], [326, 43, 43], [339, 47, 47], [378, 46, 46],
    [422, 40, 40], [434, 43, 43], [446, 40, 40], [450, 34, 34],
    [452, 35, 35, 0, rib], [482, 32, 32], [485, 30, 30], [486, 26, 26],
    [487, 25, 25, 0, skin], [510, 24, 24], [535, 23, 19], [542, 0, 0],
  ], undefined, undefined, SIDES)
  const geometry = shape.finish()
  const rest = geometry.getAttribute('position').clone()
  for (const attribute of [geometry.attributes.position, geometry.attributes.normal]) {
    if (attribute instanceof THREE.BufferAttribute) attribute.setUsage(THREE.DynamicDrawUsage)
  }
  return { geometry, rest }
}

const upper = new THREE.Vector3(), lower = new THREE.Vector3(), across = new THREE.Vector3()
const centre = new THREE.Vector3(), tangent = new THREE.Vector3(), radial = new THREE.Vector3(), point = new THREE.Vector3()

/** Bend one continuous sleeve through the elbow in the arm's own plane. */
export function bendSleeve({ geometry, rest }: ReturnType<typeof sleeve>, shoulder: THREE.Vector3, elbow: THREE.Vector3, wrist: THREE.Vector3) {
  upper.subVectors(elbow, shoulder).normalize()
  lower.subVectors(wrist, elbow).normalize()
  across.crossVectors(upper, lower).normalize()
  const position = geometry.getAttribute('position')
  for (let row = 0; row < rest.count; row += SIDES) {
    const d = rest.getY(row) - UPPER_ARM
    // A quadratic bend rounds the elbow without a hard crease in the knit.
    const radius = 0.064
    const t = THREE.MathUtils.clamp((d + radius) / (2 * radius), 0, 1)
    centre.copy(elbow)
      .addScaledVector(upper, Math.min(d + radius, 0) - radius * (1 - t) ** 2)
      .addScaledVector(lower, Math.max(d - radius, 0) + radius * t * t)
    tangent.copy(upper).lerp(lower, t).normalize()
    radial.crossVectors(across, tangent)
    for (let j = row; j < row + SIDES; j++) {
      point.copy(centre).addScaledVector(across, rest.getX(j)).addScaledVector(radial, rest.getZ(j))
      position.setXYZ(j, point.x, point.y, point.z)
    }
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.boundingSphere = null
}

export function palm(skin: string, side: number) {
  const shape = new Pattern()
  shape.add(skin, [[-59, 0, 0], [-49, 23, 17], [-26, 34, 19], [5, 38, 17], [28, 35, 14], [35, 27, 9], [38, 0, 0]],
    [0, 0, 0], [Math.PI / 2, 0, 0], 16)
  shape.add(skin, [[-28, 0, 0], [-21, 13, 14], [3, 12, 12], [24, 10, 10], [31, 0, 0]],
    [-side * 35, -6, 3], [1.74, -side * 0.51, 0], 12)
  return shape.finish()
}

export function finger(skin: string) {
  const shape = new Pattern()
  shape.add(skin, [[-8, 0, 0], [0, 9, 10], [23, 8, 9], [41, 8, 8, 5], [50, 7, 7, 11], [54, 4, 4, 14], [55, 0, 0, 15]],
    [0, 0, 0], [Math.PI / 2, 0, 0], 10)
  return shape.finish()
}
