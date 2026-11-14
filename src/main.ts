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
  0.1,
  100,
)
camera.position.z = 3

const geometry = new THREE.BoxGeometry(1, 1, 1)
const material = new THREE.MeshStandardMaterial({
  color: 0x4f8cff,
  metalness: 0.2,
  roughness: 0.35,
})
const cube = new THREE.Mesh(geometry, material)
scene.add(cube)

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

function animate() {
  cube.rotation.x += 0.01
  cube.rotation.y += 0.015
  renderer.render(scene, camera)
  requestAnimationFrame(animate)
}

animate()
