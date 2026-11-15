import * as THREE from 'three'

const canvas = document.querySelector<HTMLCanvasElement>('#scene')
if (!canvas) {
  throw new Error('Missing #scene canvas element')
}

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setClearColor(0x0b0d10)

const scene = new THREE.Scene()

const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.01,
  100,
)

/**
 * 3D Hilbert curve (volume-filling).
 * Based on the classic recursive octant construction used in three.js examples.
 * `depth` is remaining recursion depth: depth 1 → 64 points (order 2 / 4×4×4).
 */
function hilbert3D(
  center = new THREE.Vector3(0, 0, 0),
  size = 1,
  depth = 1,
  v0 = 0,
  v1 = 1,
  v2 = 2,
  v3 = 3,
  v4 = 4,
  v5 = 5,
  v6 = 6,
  v7 = 7,
): THREE.Vector3[] {
  const half = size / 2
  const corners = [
    new THREE.Vector3(center.x - half, center.y + half, center.z - half),
    new THREE.Vector3(center.x - half, center.y + half, center.z + half),
    new THREE.Vector3(center.x - half, center.y - half, center.z + half),
    new THREE.Vector3(center.x - half, center.y - half, center.z - half),
    new THREE.Vector3(center.x + half, center.y - half, center.z - half),
    new THREE.Vector3(center.x + half, center.y - half, center.z + half),
    new THREE.Vector3(center.x + half, center.y + half, center.z + half),
    new THREE.Vector3(center.x + half, center.y + half, center.z - half),
  ]
  const ordered = [
    corners[v0],
    corners[v1],
    corners[v2],
    corners[v3],
    corners[v4],
    corners[v5],
    corners[v6],
    corners[v7],
  ]

  if (depth > 0) {
    const next = depth - 1
    return [
      ...hilbert3D(ordered[0], half, next, v0, v3, v4, v7, v6, v5, v2, v1),
      ...hilbert3D(ordered[1], half, next, v0, v7, v6, v1, v2, v5, v4, v3),
      ...hilbert3D(ordered[2], half, next, v0, v7, v6, v1, v2, v5, v4, v3),
      ...hilbert3D(ordered[3], half, next, v2, v3, v0, v1, v6, v7, v4, v5),
      ...hilbert3D(ordered[4], half, next, v2, v3, v0, v1, v6, v7, v4, v5),
      ...hilbert3D(ordered[5], half, next, v4, v3, v2, v5, v6, v1, v0, v7),
      ...hilbert3D(ordered[6], half, next, v4, v3, v2, v5, v6, v1, v0, v7),
      ...hilbert3D(ordered[7], half, next, v6, v5, v2, v1, v0, v3, v4, v7),
    ]
  }

  return ordered
}

// Order 2 Hilbert volume: 4×4×4 = 64 cells → 63 segments (two subdivisions).
const ORDER = 2
const points = hilbert3D(new THREE.Vector3(0, 0, 0), 1, ORDER - 1)
const expectedPoints = (2 ** ORDER) ** 3
if (points.length !== expectedPoints) {
  throw new Error(
    `Expected ${expectedPoints} Hilbert points for order ${ORDER}, got ${points.length}`,
  )
}

const segmentCount = points.length - 1
const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0)

/** Rainbow along the path: violet → blue → green → yellow → orange → red. */
function colorAlongCurve(t: number, target: THREE.Color): THREE.Color {
  const hue = (1 - Math.min(Math.max(t, 0), 1)) * (270 / 360)
  return target.setHSL(hue, 0.85, 0.55)
}

const tubeGeometry = new THREE.TubeGeometry(curve, segmentCount * 8, 0.045, 8, false)
const tubeColors = new Float32Array(tubeGeometry.attributes.position.count * 3)
const tubeColor = new THREE.Color()
const tubeUv = tubeGeometry.attributes.uv
for (let i = 0; i < tubeGeometry.attributes.position.count; i++) {
  // uv.x runs 0→1 along the curve length
  colorAlongCurve(tubeUv.getX(i), tubeColor)
  tubeColors[i * 3] = tubeColor.r
  tubeColors[i * 3 + 1] = tubeColor.g
  tubeColors[i * 3 + 2] = tubeColor.b
}
tubeGeometry.setAttribute('color', new THREE.BufferAttribute(tubeColors, 3))

const tube = new THREE.Mesh(
  tubeGeometry,
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.25,
    roughness: 0.4,
  }),
)

// Matching rainbow on the polyline, sampled by point / segment index
const linePositions = new Float32Array(points.length * 3)
const lineColors = new Float32Array(points.length * 3)
const color = new THREE.Color()
for (let i = 0; i < points.length; i++) {
  const p = points[i]
  linePositions[i * 3] = p.x
  linePositions[i * 3 + 1] = p.y
  linePositions[i * 3 + 2] = p.z
  colorAlongCurve(i / segmentCount, color)
  lineColors[i * 3] = color.r
  lineColors[i * 3 + 1] = color.g
  lineColors[i * 3 + 2] = color.b
}

const lineGeometry = new THREE.BufferGeometry()
lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3))
lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3))

const polyline = new THREE.Line(
  lineGeometry,
  new THREE.LineBasicMaterial({ vertexColors: true, linewidth: 2 }),
)

// Four white shortcuts spread along the path: one shortest non-consecutive
// chord inside each quarter of the 64-point curve.
const SHORTCUT_COUNT = 4
const spanSize = Math.ceil(points.length / SHORTCUT_COUNT)

function shortestChordInSpan(
  start: number,
  end: number,
): { a: number; b: number } | null {
  let best: { a: number; b: number; distSq: number } | null = null
  for (let i = start; i < end; i++) {
    for (let j = i + 1; j < end; j++) {
      if (j === i + 1) continue
      const distSq = points[i].distanceToSquared(points[j])
      if (!best || distSq < best.distSq) {
        best = { a: i, b: j, distSq }
      }
    }
  }
  return best ? { a: best.a, b: best.b } : null
}

const spreadShortcuts: { a: number; b: number }[] = []
for (let s = 0; s < SHORTCUT_COUNT; s++) {
  const start = s * spanSize
  const end = Math.min(points.length, start + spanSize)
  const chord = shortestChordInSpan(start, end)
  if (chord) spreadShortcuts.push(chord)
}

const shortcutPositions = new Float32Array(spreadShortcuts.length * 2 * 3)
for (let s = 0; s < spreadShortcuts.length; s++) {
  const { a, b } = spreadShortcuts[s]
  const pa = points[a]
  const pb = points[b]
  const offset = s * 6
  shortcutPositions[offset] = pa.x
  shortcutPositions[offset + 1] = pa.y
  shortcutPositions[offset + 2] = pa.z
  shortcutPositions[offset + 3] = pb.x
  shortcutPositions[offset + 4] = pb.y
  shortcutPositions[offset + 5] = pb.z
}

const shortcutGeometry = new THREE.BufferGeometry()
shortcutGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(shortcutPositions, 3),
)

const shortcuts = new THREE.LineSegments(
  shortcutGeometry,
  new THREE.LineBasicMaterial({ color: 0xffffff }),
)

// Soft cyan cubic Bezier spline: loosely follows the Hilbert path with jiggle,
// using Catmull–Rom→Bezier handles so turns stay gradual (low acceleration).
const JIGGLE = 0.18
const jiggled = points.map((p) =>
  new THREE.Vector3(
    p.x + (Math.random() * 2 - 1) * JIGGLE,
    p.y + (Math.random() * 2 - 1) * JIGGLE,
    p.z + (Math.random() * 2 - 1) * JIGGLE,
  ),
)

function cubicBezierForSegment(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
): THREE.CubicBezierCurve3 {
  // Cubic Bezier equivalent of Catmull–Rom segment p1→p2 (gradual turns)
  const b0 = p1
  const b1 = p1.clone().add(p2.clone().sub(p0).multiplyScalar(1 / 6))
  const b2 = p2.clone().sub(p3.clone().sub(p1).multiplyScalar(1 / 6))
  const b3 = p2
  return new THREE.CubicBezierCurve3(b0, b1, b2, b3)
}

const bezierPath = new THREE.CurvePath<THREE.Vector3>()
for (let i = 0; i < jiggled.length - 1; i++) {
  const p0 = jiggled[Math.max(0, i - 1)]
  const p1 = jiggled[i]
  const p2 = jiggled[i + 1]
  const p3 = jiggled[Math.min(jiggled.length - 1, i + 2)]
  bezierPath.add(cubicBezierForSegment(p0, p1, p2, p3))
}

const SAMPLES_PER_SEGMENT = 12
const bezierSamples = bezierPath.getPoints(
  (jiggled.length - 1) * SAMPLES_PER_SEGMENT,
)

const bezierPositions = new Float32Array(bezierSamples.length * 3)
for (let i = 0; i < bezierSamples.length; i++) {
  bezierPositions[i * 3] = bezierSamples[i].x
  bezierPositions[i * 3 + 1] = bezierSamples[i].y
  bezierPositions[i * 3 + 2] = bezierSamples[i].z
}

const bezierGeometry = new THREE.BufferGeometry()
bezierGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(bezierPositions, 3),
)

const bezierSpline = new THREE.Line(
  bezierGeometry,
  new THREE.LineBasicMaterial({ color: 0x40f0e0 }),
)

const hilbert = new THREE.Group()
hilbert.add(tube)
hilbert.add(polyline)
hilbert.add(shortcuts)
hilbert.add(bezierSpline)
scene.add(hilbert)

const ambient = new THREE.AmbientLight(0xffffff, 0.45)
scene.add(ambient)

const keyLight = new THREE.DirectionalLight(0xffffff, 1.1)
keyLight.position.set(2.5, 3, 4)
scene.add(keyLight)

const fillLight = new THREE.DirectionalLight(0x88aaff, 0.35)
fillLight.position.set(-3, -1, 2)
scene.add(fillLight)

function onResize() {
  const width = window.innerWidth
  const height = window.innerHeight
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height)
}

window.addEventListener('resize', onResize)

// Camera rides the cyan Bezier spline, looking ahead along travel direction.
const clock = new THREE.Clock()
const camPos = new THREE.Vector3()
const lookTarget = new THREE.Vector3()
const tangent = new THREE.Vector3()
let pathProgress = 0
const PATH_SPEED = 0.04 // full loop ~25s

bezierPath.updateArcLengths()
bezierPath.getPointAt(0, camPos)
bezierPath.getTangentAt(0, tangent)
camera.position.copy(camPos)
camera.lookAt(lookTarget.copy(camPos).add(tangent))

function animate() {
  const dt = clock.getDelta()
  pathProgress = (pathProgress + PATH_SPEED * dt) % 1

  bezierPath.getPointAt(pathProgress, camPos)
  bezierPath.getTangentAt(pathProgress, tangent)
  if (tangent.lengthSq() < 1e-8) {
    tangent.set(0, 0, -1)
  } else {
    tangent.normalize()
  }

  camera.position.copy(camPos)
  camera.lookAt(lookTarget.copy(camPos).add(tangent))

  renderer.render(scene, camera)
  requestAnimationFrame(animate)
}

animate()
