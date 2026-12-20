import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Part } from '../catalog'
import { surfaces, type Finish } from './surfaces'

export type Point = [number, number, number]
export type Piece = Part | 'case' | 'sink' | 'gpuSink'
type Instance = { matrix: T.Matrix4; color: T.Color }
type Batch = { geometry: T.BufferGeometry; finish: Finish; items: Instance[] }
export type Layer = {
  id: Piece
  part: Part | null
  group: T.Group
  offset: T.Vector3
  materials: T.Material[]
  anchor: T.Vector3
}
export const X: Point = [Math.PI / 2, 0, 0]
export const Z: Point = [0, 0, Math.PI / 2]
export const TOP: Point = [-Math.PI / 2, 0, 0]
const zero: Point = [0, 0, 0]

// Use one instanced draw per shape and finish in each independently movable layer.
export function assembly(brand: string, processor: string) {
  const palette = surfaces(brand, processor)
  const primitives = {
    box: new T.BoxGeometry(),
    bevel: new RoundedBoxGeometry(1, 1, 1, 1, 0.065),
    cyl: new T.CylinderGeometry(1, 1, 1, 16),
    face: new T.PlaneGeometry(),
    hoop: new T.TorusGeometry(1, 0.025, 5, 40),
  }
  const batches = new Map<string, Batch>()
  const layers: Layer[] = []
  const fixtures = new Set<T.BufferGeometry>(Object.values(primitives))
  const transform = new T.Object3D()

  function add(
    shape: keyof typeof primitives | T.BufferGeometry,
    finish: Finish,
    color: string,
    pos: Point,
    scale: Point,
    rotation: Point = zero,
  ) {
    const geometry = typeof shape === 'string' ? primitives[shape] : shape
    const key = geometry.uuid + finish
    if (!batches.has(key)) batches.set(key, { geometry, finish, items: [] })
    transform.position.set(...pos)
    transform.scale.set(...scale)
    transform.rotation.set(...rotation)
    transform.updateMatrix()
    batches.get(key)!.items.push({ matrix: transform.matrix.clone(), color: new T.Color(color) })
  }
  function box(
    col: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    finish: Finish = 'dark',
    rounded = false,
    rot: Point = zero,
  ) {
    add(rounded ? 'bevel' : 'box', finish, col, [x, y, z], [w, h, d], rot)
  }
  function cyl(
    col: string,
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    rotation: Point = zero,
    finish: Finish = 'metal',
  ) {
    add('cyl', finish, col, [x, y, z], [r, depth, r], rotation)
  }
  function face(
    finish: Finish,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rot: Point = zero,
    color = '#fff',
  ) {
    add('face', finish, color, [x, y, z], [w, h, 1], rot)
  }
  function wire(color: string, radius: number, points: Point[]) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const geometry = new T.TubeGeometry(path, points.length * 5, radius, 7)
    fixtures.add(geometry)
    add(geometry, 'dark', color, zero, [1, 1, 1])
  }
  function screw(x: number, y: number, z: number, size = 0.055) {
    cyl('#454649', x, y, z, size * 1.25, 0.019)
    cyl('#d3d3d3', x, y + 0.012, z, size, 0.025)
    box('#383a3f', x, y + 0.026, z, size * 1.5, 0.007, size * 0.3)
    box('#383a3f', x, y + 0.026, z, size * 0.3, 0.007, size * 1.5)
  }

  function layer(id: Piece, offset: Point, anchor: Point) {
    const group = new T.Group()
    const part = id === 'case' ? null : id === 'sink' ? 'cpu' : id === 'gpuSink' ? 'gpu' : id
    const materials: T.Material[] = []
    for (const { geometry, finish, items } of batches.values()) {
      const material = palette[finish].clone()
      if (material instanceof T.MeshStandardMaterial && !material.map) {
        material.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec3 vPart; varying vec3 vLocal;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `
            vPart = (instanceMatrix * vec4(transformed,1.)).xyz;
            vLocal = position;
            #include <project_vertex>`,
            )
          shader.fragmentShader =
            'varying vec3 vPart; varying vec3 vLocal;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
            vec3 p = vPart;
            float brushed = fract(sin(dot(floor(p*vec3(151.,164.,2.)),vec3(5.54,10.31,1.7))) * 4548.1);
            float falloff = .91+.17*sin(p.z*.91+p.x*.47+p.y*1.62);
            float reflection = .94+.15*sin(.92*p.z+p.y*2.+.8) + .22*cos(p.z*1.25+.5*p.x);
            float finish = smoothstep(.2,.66,metalness);
            outgoingLight *= mix(falloff, reflection, finish) * (.92+.16*brushed);
            vec3 d = smoothstep(vec3(.47),vec3(.498),abs(vLocal));
            float corner = clamp(d.x+d.y+d.z-1.,0.,1.);
            outgoingLight += corner*.022*finish*(1.-step(.501,max(abs(vLocal.x),abs(vLocal.z))));
            #include <opaque_fragment>`,
            )
        }
      }
      materials.push(material)
      const mesh = new T.InstancedMesh(geometry, material, items.length)
      items.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      mesh.userData.part = part
      mesh.castShadow = finish !== 'lit' && geometry !== primitives.face
      mesh.receiveShadow = finish !== 'lit'
      group.add(mesh)
    }
    batches.clear()
    layers.push({ id, part, group, materials, offset: new T.Vector3(...offset), anchor: new T.Vector3(...anchor) })
  }
  function dispose() {
    for (const layer of layers) {
      layer.group.children.forEach((child) => (child as T.InstancedMesh).dispose())
      layer.materials.forEach((mat) => mat.dispose())
    }
    fixtures.forEach((g) => g.dispose())
    for (const mat of Object.values(palette)) {
      mat.map?.dispose()
      mat.dispose()
    }
  }
  return { add, box, cyl, face, wire, screw, layer, layers, dispose }
}
