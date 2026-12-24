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
  sampleBounds: T.Box3 | null
  showSample: (single: boolean) => void
}
export const X: Point = [Math.PI / 2, 0, 0]
export const Z: Point = [0, 0, Math.PI / 2]
export const TOP: Point = [-Math.PI / 2, 0, 0]
const zero: Point = [0, 0, 0]

// One open, chamfered hex cell. Its six neighbours share the outside perimeter.
function ventCell() {
  const vertices: number[] = []
  const point = (i: number, r: number, z: number) => [
    Math.sin((i * Math.PI) / 3) * r,
    Math.cos((i * Math.PI) / 3) * r,
    z,
  ]
  for (let i = 0; i < 6; i++) {
    for (const [outer, inner, front, rear] of [
      [1, 0.84, 0, 0],
      [0.84, 0.78, 0, -0.08],
      [0.78, 0.78, -0.08, -0.52],
    ]) {
      const a = point(i, outer, front),
        b = point(i + 1, outer, front)
      const c = point(i + 1, inner, rear),
        d = point(i, inner, rear)
      vertices.push(...a, ...d, ...c, ...a, ...c, ...b)
    }
  }
  const result = new T.BufferGeometry()
  result.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  result.computeVertexNormals()
  return result
}

function spring() {
  const turns = Array.from({ length: 97 }, (_, i) => {
    const t = i / 96,
      a = t * 12 * Math.PI
    return new T.Vector3(0.065 * Math.cos(a), t * 0.39, 0.065 * Math.sin(a))
  })
  return new T.TubeGeometry(new T.CatmullRomCurve3(turns), 96, 0.013, 7)
}

// Use one instanced draw per shape and finish in each independently movable layer.
export function assembly(brand: string, processor: string) {
  const palette = surfaces(brand, processor)
  const blade = new T.Shape()
  blade.moveTo(0.115, -0.045)
  blade.bezierCurveTo(0.215, -0.082, 0.345, -0.035, 0.414, 0.084)
  blade.quadraticCurveTo(0.403, 0.155, 0.336, 0.232)
  blade.quadraticCurveTo(0.283, 0.084, 0.115, 0.042)
  blade.closePath()
  const primitives = {
    cell: ventCell(),
    spring: spring(),
    nut: new T.CylinderGeometry(1, 1, 1, 6),
    blade: new T.ExtrudeGeometry(blade, {
      depth: 0.016,
      curveSegments: 8,
      bevelSegments: 2,
      bevelSize: 0.004,
      bevelThickness: 0.004,
    }),
    box: new T.BoxGeometry(),
    bevel: new RoundedBoxGeometry(1, 1, 1, 2, 0.058),
    cyl: new T.CylinderGeometry(1, 1, 1, 32),
    face: new T.PlaneGeometry(),
    hoop: new T.TorusGeometry(1, 0.025, 8, 64),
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
    const geometry = new T.TubeGeometry(path, points.length * 7, radius, 10)
    fixtures.add(geometry)
    add(geometry, 'dark', color, zero, [1, 1, 1])
  }
  function screw(x: number, y: number, z: number, size = 0.055) {
    cyl('#454649', x, y, z, size * 1.25, 0.019)
    cyl('#d3d3d3', x, y + 0.012, z, size, 0.025)
    box('#383a3f', x, y + 0.026, z, size * 1.5, 0.007, size * 0.3)
    box('#383a3f', x, y + 0.026, z, size * 0.3, 0.007, size * 1.5)
  }

  // Repeated modules are appended in order. The first module is a prefix of
  // every draw batch, so a close-up can reuse its buffers and picking geometry.
  const first = new Map<Batch, number>()
  function finishModule() {
    if (first.size) return
    for (const batch of batches.values()) first.set(batch, batch.items.length)
  }

  function layer(id: Piece, offset: Point, anchor: Point) {
    const group = new T.Group()
    const part = id === 'case' ? null : id === 'sink' ? 'cpu' : id === 'gpuSink' ? 'gpu' : id
    const materials: T.Material[] = []
    const sampleBounds = first.size ? new T.Box3() : null
    const ranges: { mesh: T.InstancedMesh; count: number; sample: number }[] = []
    const tmp = new T.Box3()
    for (const batch of batches.values()) {
      const { geometry, finish, items } = batch
      const material = palette[finish].clone()
      if (
        material instanceof T.MeshStandardMaterial &&
        !material.map &&
        (geometry === primitives.box || geometry === primitives.bevel)
      ) {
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
            outgoingLight *= mix(falloff, reflection, finish) * (.985+.03*brushed);
            vec3 d = smoothstep(vec3(.47),vec3(.498),abs(vLocal));
            float corner = clamp(d.x+d.y+d.z-1.,0.,1.);
            outgoingLight += corner*.034*finish*(1.-step(.501,max(abs(vLocal.x),abs(vLocal.z))));
            #include <opaque_fragment>`,
            )
        }
      }
      materials.push(material)
      const mesh = new T.InstancedMesh(geometry, material, items.length)
      const sample = first.get(batch) ?? 0
      if (sample) {
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        ranges.push({ mesh, count: items.length, sample })
      } else if (sampleBounds) ranges.push({ mesh, count: items.length, sample: 0 })
      items.forEach(({ matrix, color }, i) => {
        if (i < sample) sampleBounds!.union(tmp.copy(geometry.boundingBox!).applyMatrix4(matrix))
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, color)
      })
      mesh.userData.part = part
      mesh.castShadow = finish !== 'lit' && geometry !== primitives.face && geometry !== primitives.cell
      mesh.receiveShadow = finish !== 'lit'
      group.add(mesh)
    }
    batches.clear()
    first.clear()
    const showSample = (single: boolean) => {
      for (const { mesh, count, sample } of ranges) mesh.count = single ? sample : count
    }
    layers.push({
      id,
      part,
      group,
      materials,
      sampleBounds,
      showSample,
      offset: new T.Vector3(...offset),
      anchor: new T.Vector3(...anchor),
    })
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
  return { add, box, cyl, face, wire, screw, layer, layers, finishModule, dispose }
}
