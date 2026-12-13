import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Sculpt in millimetres, with +Z toward the nose. The rig converts to scene metres.
export const ginger = new THREE.Color('#d77b38')
export const marmalade = new THREE.Color('#f3a854')
export const stripe = new THREE.Color('#a74b25')
export const cream = new THREE.Color('#ffefd5')
const ink = new THREE.Color('#391f21')
const rose = new THREE.Color('#b45b53')
const { smoothstep } = THREE.MathUtils
type Point = [number, number, number]

/** A closed circumference with shared normals at the seam. */
export function rings(rows: number, sides: number, sample: (t: number, angle: number, point: THREE.Vector3, color: THREE.Color) => void) {
  const shape = new THREE.BufferGeometry()
  const positions = new THREE.BufferAttribute(new Float32Array(rows * sides * 3), 3)
  const colors = new THREE.BufferAttribute(new Float32Array(rows * sides * 3), 3)
  const indices: number[] = []
  const p = new THREE.Vector3(), c = new THREE.Color()
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides
      sample(i / (rows - 1), j * 2 * Math.PI / sides, p, c)
      positions.setXYZ(a, p.x, p.y, p.z)
      colors.setXYZ(a, c.r, c.g, c.b)
      if (i) indices.push(a - sides, b - sides, a, b - sides, b, a)
    }
  }
  shape.setAttribute('position', positions)
  shape.setAttribute('color', colors)
  shape.setIndex(indices)
  shape.computeVertexNormals()
  return shape
}

// Group small details into the same draw call as the part that moves them.
function combine(...pieces: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(pieces)!
  for (const piece of pieces) piece.dispose()
  return merged
}

function oval(tint: THREE.Color, [x, y, z]: Point, [w, h, d]: Point) {
  return rings(11, 16, (t, angle, p, c) => {
    const r = Math.sin(t * Math.PI)
    p.set(x + w * r * Math.sin(angle), y - h * Math.cos(t * Math.PI), z + d * r * Math.cos(angle))
    c.copy(tint)
  })
}

function stroke(tint: THREE.Color, radius: number, ...points: Point[]) {
  const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)))
  const frames = path.computeFrenetFrames(12, false)
  return rings(13, 6, (t, a, p, c) => {
    const i = Math.round(t * 12), r = radius * (0.12 + 0.88 * Math.sin(Math.PI * t) ** 0.4)
    path.getPointAt(t, p).addScaledVector(frames.normals[i], r * Math.cos(a)).addScaledVector(frames.binormals[i], r * Math.sin(a))
    c.copy(tint)
  })
}

function face() {
  const highlight = new THREE.Color('#ffd390')
  const blush = new THREE.Color('#ed8661')
  const skull = rings(73, 144, (t, a, p, c) => {
    const y = -Math.cos(t * Math.PI)
    const r = Math.sin(t * Math.PI) ** 0.86
    const cheek = Math.exp(-(((y + 0.28) / 0.38) ** 2))
    const x = Math.sin(a) * r * (0.92 + 0.09 * cheek)
    const z = Math.cos(a) * r
    p.set(85 * x, 65 * y, 67 * z - y * 6 + 4 * cheek)
    const u = Math.abs(x)
    c.copy(marmalade).lerp(ginger, smoothstep(y, -0.45, 0.82))
    // Tapered crown stripes continue over the back of the skull.
    const band = Math.min(u, Math.abs(u - (0.2 + 0.22 * y)))
    const width = 0.11 * smoothstep(y, (u < 0.17 ? 0.25 : 0.34) - Math.max(0, -z), 0.84)
    c.lerp(stripe, smoothstep(width - band, -0.015, 0.058))
    if (u > 0.55) {
      const sweep = Math.min(Math.abs(y + 0.27 * z - 0.04), Math.abs(y + 0.24 * z + 0.16))
      c.lerp(stripe, smoothstep(0.093 - sweep, -0.015, 0.069) * smoothstep(0.65 - z, 0, 0.22))
    }
    if (z > 0) {
      const brow = Math.hypot((u - 0.39) * 0.6, y - 0.36 - 0.15 * (u - 0.39))
      c.lerp(highlight, 1 - smoothstep(brow, 0.025, 0.075))
      c.lerp(blush, 0.7 * (1 - smoothstep(Math.hypot(u - 0.56, y + 0.27), 0, 0.23)))
      const bib = -0.48 + 0.61 * Math.exp(-((u / 0.22) ** 2)) + 0.16 * u
      c.lerp(cream, smoothstep(bib - y, -0.04, 0.074) * smoothstep(z, 0.05, 0.25))
    }
  })
  const nose = rings(13, 18, (t, a, p, c) => {
    const r = Math.sin(t * Math.PI) ** 0.55
    p.set((4 + t * 8) * r * Math.sin(a), -23 + t * 11, 81 + 5 * r * Math.cos(a))
    c.copy(rose).lerp(ink, 0.5 * (1 - t))
  })
  const details = [-1, 1].flatMap(s => [
    oval(cream, [s * 13, -25, 64], [22, 15, 17]),
    stroke(ink, 1.3, [0, -20, 81], [0, -27, 78], [s * 7, -32, 79], [s * 14, -29, 81]),
    ...[0, 1, 2].map(i => stroke(cream, 0.8,
      [s * (22 + i * 2), -26 + i * 3, 76 - i * 2],
      [s * 68, -28 + i * 6, 75 - i * 4],
      [s * (113 + i * 4), -42 + i * 13, 53 - i * 6])),
  ])
  return combine(skull, nose, oval(cream, [0, -37, 54], [22, 13, 19]), ...details)
}

/** Rolled rims and a recessed, rose-coloured inner ear. */
function ear(side: number) {
  const inner = new THREE.Color('#f49c91')
  return rings(20, 36, (t, a, p, c) => {
    const r = (1 - t) ** 0.64 * (1 + 0.22 * Math.sin(t * Math.PI))
    const x = Math.sin(a), z = Math.cos(a)
    const cup = smoothstep(z, 0.53, 0.86) * smoothstep(t, 0.09, 0.33) * (1 - smoothstep(t, 0.69, 0.91))
    p.set(side * t * 17 + x * r * 34, t * 71 - 13, (z * 20 - cup * 14) * r - t * t * 7)
    c.copy(ginger).lerp(marmalade, Math.max(0, z)).lerp(inner, smoothstep(cup, 0, 0.32)).lerp(rose, cup * 0.78)
  })
}

function eye() {
  const jade = new THREE.Color('#a8dcad'), shadow = new THREE.Color('#275250')
  const pupil = new THREE.Color('#1c151b'), light = new THREE.Color('#fffef3')
  const iris = rings(20, 32, (t, a, p, c) => {
    p.set(17 * Math.sin(a) * t, 17 * Math.cos(a) * t, 9 * Math.sqrt(1 - t * t))
    c.copy(jade).lerp(shadow, smoothstep(p.y, -12, 8)).lerp(ink, smoothstep(t, 0.84, 0.94))
  })
  return combine(iris, oval(pupil, [0, 1.5, 6], [12.5, 13, 5]),
    oval(light, [-4, 7, 10], [4, 4, 1.8]), oval(light, [5, -4, 10], [1.5, 1.5, 0.9]))
}

export const LEG_ROWS = 25, LEG_SIDES = 16

export function limb(hind: boolean) {
  return rings(LEG_ROWS, LEG_SIDES, (t, a, p, c) => {
    const thigh = Math.sin(Math.PI * Math.min(t / 0.68, 1)) ** 1.4
    const r = (17 + 6 * (1 - t) + (hind ? 22 : 9) * thigh) * Math.min(1, Math.sqrt(t * 8), Math.sqrt((1 - t) * 14))
    p.set(Math.cos(a) * r, Math.sin(a) * r * (1 + (hind ? 0.24 : 0.11) * thigh), t)
    c.copy(ginger).lerp(marmalade, 0.42 + 0.58 * t)
    c.lerp(cream, smoothstep(t + 0.04 * Math.sin(a), 0.76, 0.81))
  })
}

export function catGeometry() {
  return {
    face: face(), left: ear(-1), right: ear(1), eye: eye(),
    lid: stroke(ink, 2.6, [-16, 2, -1], [-10, -1, 1], [0, -3, 2], [10, -1, 1], [16, 2, -1]),
    paw: combine(oval(cream, [0, 0, 5], [21, 15, 25]),
      ...[-1, 0, 1].map(x => oval(cream, [x * 11, -2, 19 - Math.abs(x) * 3], [10, 12, 14]))),
  }
}


// Soft occlusion for the small points of contact below shadow-map resolution.
export function contactPatch() {
  const shape = rings(10, 24, (t, a, p) => { p.set(t * Math.cos(a), 0, t * Math.sin(a)) })
  const vertices = shape.attributes.position
  const rgba = new THREE.BufferAttribute(new Float32Array(vertices.count * 4), 4)
  for (let i = 0; i < vertices.count; i++) {
    const r = Math.hypot(vertices.getX(i), vertices.getZ(i))
    rgba.setXYZW(i, 1, 1, 1, 1 - smoothstep(r, 0, 1))
  }
  shape.setAttribute('color', rgba)
  return shape
}
