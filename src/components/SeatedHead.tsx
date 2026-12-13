import { useEffect, useMemo, type Ref } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Vec3 } from '@/lib/types'

const noRaycast = () => null
const tau = Math.PI * 2
const ink = '#241a22'
const brass = '#e4ac60'

/** Continuous rings around +Y, with the seam welded at the front of the face. */
function surface(rows: number, columns: number, point: (row: number, angle: number) => Vec3) {
  const positions: number[] = [], indices: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      positions.push(...point(row, tau * col / columns))
      if (row === 0) continue
      const a = (row - 1) * columns + col, b = (row - 1) * columns + (col + 1) % columns
      indices.push(a, b, a + columns, b, b + columns, a + columns)
    }
  }
  const mesh = new THREE.BufferGeometry()
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}

// Chin to crown in millimetres: elevation, half width, front, back, nose relief.
const PROFILE = [
  [-6, 0, 44, 44, 0], [-4, 24, 70, 18, 0], [2, 41, 80, 0, 0],
  [13, 56, 87, -26, 0], [26, 68, 92, -49, 0], [36, 73, 94, -60, 0],
  [46, 78, 95, -70, 0], [50, 79, 95, -74, 3], [54, 80, 95, -76, 14],
  [60, 81, 95, -79, 18], [66, 82, 95, -81, 15], [74, 83, 96, -83, 9],
  [83, 83, 97, -85, 5], [95, 83, 98, -86, 2], [108, 82, 99, -85, 0],
  [126, 79, 97, -82, 0], [146, 73, 86, -74, 0], [164, 62, 70, -60, 0],
  [180, 43, 50, -40, 0], [189, 0, 5, 5, 0],
]

/** One batch for the head, another for the blinking eyes. */
function batch() {
  const pieces: THREE.BufferGeometry[] = []
  function add(shape: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
    const rgb = new THREE.Color(color)
    const count = shape.attributes.position.count
    const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    for (let i = 0; i < count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    shape.setAttribute('color', colors)
    shape.deleteAttribute('uv')
    pieces.push(shape)
    return shape
  }
  function oval(color: THREE.ColorRepresentation, center: Vec3, radii: Vec3, roll = 0, yaw = 0) {
    add(new THREE.SphereGeometry(1, 16, 10).scale(...radii).rotateZ(roll).rotateY(yaw).translate(...center), color)
  }
  function line(color: THREE.ColorRepresentation, radius: number, ...points: Vec3[]) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)))
    add(new THREE.TubeGeometry(curve, 12, radius, 6), color)
    for (const end of [points[0], points[points.length - 1]]) {
      add(new THREE.SphereGeometry(radius, 8, 6).translate(...end), color)
    }
  }
  function finish() {
    const geometry = mergeGeometries(pieces)
    pieces.forEach(piece => piece.dispose())
    return geometry.scale(0.001, 0.001, 0.001)
  }
  return { add, oval, line, finish }
}

function portrait(skin: string, hair: string, style: number) {
  const face = batch(), eyes = batch()
  const bun = style === 2 || style === 3
  const glasses = style !== 1 && style !== 2
  const blush = new THREE.Color(skin).lerp(new THREE.Color('#c65247'), 0.28)
  const lip = new THREE.Color(skin).multiplyScalar(0.14).lerp(new THREE.Color('#7d3232'), 0.36)
  const head = face.add(surface(PROFILE.length, 64, (row, angle) => {
    const [y, width, front, back, nose] = PROFILE[row]
    const x = width * Math.sin(angle), z = THREE.MathUtils.lerp(back, front, (1 + Math.cos(angle)) / 2)
    return [x, y, z + (z > 0 ? nose * Math.exp(-((x / 12) ** 2)) : 0)]
  }), skin)
  const { position, color } = head.attributes
  const tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) < 45) continue
    const distance = Math.hypot(Math.abs(position.getX(i)) - 46, (position.getY(i) - 55) * 1.4)
    tint.set(skin).lerp(blush, THREE.MathUtils.smoothstep(27 - distance, 0, 27))
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
  face.line(lip, 1.9, [-16, 34, 92.5], [-8, 30, 93], [2, 29, 93], [10, 30, 92.5], [16, 33, 92])
  if (glasses) face.line(ink, 2.4, [-9, 86, 108], [0, 89, 110], [9, 86, 108])
  for (const side of [-1, 1]) {
    face.oval(skin, [side * 81, 67, 7], [15, 23, 13], -side * 0.25)
    face.oval(blush, [side * 86, 67, 15], [8, 14, 5], -side * 0.25)
    if (bun) face.add(new THREE.TorusGeometry(9, 2.4, 6, 18).rotateY(side * 0.6).translate(side * 86, 45, 13), brass)
    face.line(hair, 3.2, [side * 19, 112, 97], [side * 32, 117, 92], [side * 45, 116, 84], [side * 53, 111, 76])
    eyes.oval(ink, [side * 32, 0, 90], [7.8, 10, 5], 0, side * 0.4)
    eyes.oval('#fff5d9', [side * 33 - 2, 3.5, 94.5], [2.2, 2.2, 1.5])
    if (glasses) {
      face.add(new THREE.TorusGeometry(29, 2.7, 8, 36).scale(1, 0.9, 1).rotateY(side * 0.28).translate(side * 36, 83, 101), ink)
      face.line(ink, 2.3, [side * 63, 87, 94], [side * 74, 88, 90], [side * 85, 87, 42], [side * 87, 84, 0])
      face.oval(brass, [side * 68, 87, 94], [3.5, 2, 2])
    }
  }

  // Sweep the hairline from forehead to nape. Curved ridges converge towards the crown.
  const base = new THREE.Color(hair).lerp(new THREE.Color('#70524b'), 0.11)
  const lock = base.clone().multiplyScalar(1.25)
  face.add(surface(21, 72, (row, angle) => {
    const t = Math.max(0, (row - 1) / 19)
    const front = Math.cos(angle)
    const edge = 1.68 - 0.56 * front + 0.06 * Math.sin(3 * angle)
    const phi = edge * (1 - t)
    const wave = 0.026 * Math.sin(11 * angle + 3 * t) + 0.015 * Math.sin(6 * angle - 5 * t)
    const r = Math.sin(phi) * (row === 0 ? 0.55 : 1 + wave)
    return [94 * r * Math.sin(angle), 97 + 107 * Math.cos(phi), 3 + 109 * r * front]
  }), base)
  for (const side of [-1, 1]) {
    face.oval(base, [side * 81, 103, 34], [11, 35, 14], -side * 0.26)
  }
  if (bun) {
    face.add(new THREE.TorusGeometry(45, 9, 8, 36).rotateX(0.84).translate(0, 173, -71), '#ca744c')
    face.add(surface(21, 48, (row, a) => {
      const phi = Math.PI * (1 - row / 20)
      const r = Math.sin(phi) * (1 + 0.074 * Math.cos(7 * a + 3 * phi) + 0.05 * Math.sin(4 * a - phi))
      return [62 * r * Math.sin(a), 49 * Math.cos(phi), 55 * r * Math.cos(a)]
    }).rotateX(-0.75).rotateZ(0.12).translate(2, 181, -91), lock)
    face.oval(lock, [-40, 151, 76], [46, 24, 21], 0.62, -0.44)
    face.oval(base, [25, 155, 76], [58, 24, 22], -0.43, 0.38)
  } else {
    face.oval(lock, [-18, 161, 74], [74, 32, 33], 0.36, -0.28)
    face.oval(base, [54, 145, 57], [43, 26, 32], -0.92, 0.44)
  }
  return { head: face.finish(), eyes: eyes.finish() }
}

export function SeatedHead({ skin, hair, variant, eyes }: {
  skin: string; hair: string; variant: number; eyes: Ref<THREE.Group>
}) {
  const geometry = useMemo(() => portrait(skin, hair, variant % 5), [skin, hair, variant])
  useEffect(() => () => {
    geometry.head.dispose()
    geometry.eyes.dispose()
  }, [geometry])
  return <group>
    <mesh geometry={geometry.head} castShadow receiveShadow raycast={noRaycast}>
      <meshStandardMaterial vertexColors roughness={0.8}/>
    </mesh>
    <group ref={eyes} position={[0, 0.083, 0]}>
      <mesh geometry={geometry.eyes} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial vertexColors roughness={0.35}/>
      </mesh>
    </group>
  </group>
}
