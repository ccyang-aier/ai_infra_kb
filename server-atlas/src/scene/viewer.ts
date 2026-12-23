import * as T from 'three'
import type { Machine, Part } from '../catalog'
import type { Layer, Piece } from './assembly'
import { buildServer } from './model'
import { floor, studio } from './surfaces'
import { occlusion } from './occlusion'

const angles = {
  overview: [0.32, 0.545],
  top: [0, Math.PI / 2 - 0.001],
  front: [0, 0.035],
  rear: [Math.PI, 0.035],
} satisfies Record<string, [number, number]>
export type CameraView = keyof typeof angles

export interface ViewState {
  view: CameraView
  separation: number
  pan: boolean
  single: boolean
  selected: Part | null
  isolate: boolean
  spinning: boolean
  zoom: number
  labels: boolean
  reset: number
}

export interface Actions {
  select: (p: Part) => void
  zoomTo: (z: number) => void
  stop: () => void
}

function viewAngles(state: ViewState): [number, number] {
  if (state.isolate && state.single) {
    if (state.selected === 'ram') return [1.22, 0.23]
    if (state.selected === 'fan' || state.selected === 'disk') return [0.37, 0.29]
    if (state.selected === 'pcie') return [1.02, 0.44]
    if (state.selected === 'psu') return [Math.PI + 0.63, 0.53]
  }
  if (state.isolate && (state.selected === 'nic' || state.selected === 'psu'))
    return [Math.PI + angles.overview[0], angles.overview[1]]
  return angles[state.view]
}
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = T.MathUtils.clamp
const up = new T.Vector3(0, 1, 0)
const direction = (a: number, b: number) =>
  new T.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))

function lighting(scene: T.Scene) {
  const sun = new T.DirectionalLight('#fff8f1', 1.88)
  sun.position.set(-6, 13, 5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 14, bottom: -13, near: 0.1, far: 36 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.012
  sun.shadow.radius = 2
  const rim = new T.DirectionalLight('#e2eeff', 1.52)
  rim.position.set(4, 5, -6)
  const fill = new T.DirectionalLight('#eef5ff', 1.45)
  fill.position.set(1, 3, 10)
  scene.add(sun, rim, fill, new T.HemisphereLight('#f6f8ff', '#b5c2d1', 0.53))
  scene.environment = studio()
  scene.environmentIntensity = 0.65
  return sun
}

function partOffset(l: Layer, state: ViewState) {
  if (state.isolate) {
    if (l.id === 'gpuSink') return new T.Vector3(0, 3.48, -0.8)
    return new T.Vector3(0, l.id === 'sink' ? 1.52 : 0, 0)
  }
  const offset = l.offset.clone().multiplyScalar(state.separation / 100)
  if (l.part && l.part === state.selected) offset.y += l.id === 'sink' || l.id === 'gpuSink' ? 1.18 : 0.38
  return offset
}

// Project all corners so that camera presets fit the entire assembly.
function frame(
  bounds: T.Box3,
  width: number,
  height: number,
  ai: boolean,
  state: ViewState,
  [azimuth, elevation] = viewAngles(state),
) {
  const center = bounds.getCenter(new T.Vector3())
  const dir = direction(azimuth, elevation)
  const right = up.clone().cross(dir).normalize()
  const vertical = dir.clone().cross(right)
  const distance = Math.max(7, bounds.getSize(new T.Vector3()).length() * 1.68)
  const screen = new T.Box2()
  for (const x of [bounds.min.x, bounds.max.x])
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const p = new T.Vector3(x, y, z).sub(center)
        const depth = distance - p.dot(dir)
        screen.expandByPoint(new T.Vector2(p.dot(right) / depth, p.dot(vertical) / depth))
      }
    }
  const narrow = width < 690
  const top = narrow ? 88 : clamp(height * 0.153, 103, 147)
  const bottom = narrow ? 72 : clamp(height * 0.111, 83, 120)
  const area = screen.getSize(new T.Vector2())
  const midpoint = screen.getCenter(new T.Vector2())
  const fit = Math.min((width * (narrow ? 0.945 : 0.918)) / area.x, Math.max(100, height - top - bottom) / area.y)
  const scale = fit * (state.isolate ? 0.86 : ai ? 1 + state.separation * 0.0004 : 1)
  return { center, distance, scale, dx: midpoint.x * scale, dy: midpoint.y * scale + (top - bottom) / 2 }
}

function layoutMarker(
  el: HTMLElement,
  anchor: T.Vector3,
  width: number,
  height: number,
  hidden: boolean,
  occupied: { x: number; y: number; w: number }[],
) {
  const small = width < 570 || height < 430
  const x = Math.round((0.5 + anchor.x * 0.5) * width)
  const y = Math.round((0.5 - anchor.y * 0.5) * height)
  if (hidden || x < 10 || x > width - 10 || y < (small ? 70 : 95) || y > height - 57) {
    el.style.visibility = 'hidden'
    return
  }
  el.style.visibility = 'visible'
  el.style.transform = `translate3d(${x}px,${y}px,0)`
  const key = el.dataset.piece as Piece
  const caption = el.firstElementChild as HTMLElement
  const line = el.querySelector('svg')!
  const size = caption.offsetWidth
  const right = x > width / 2
  const margin = small ? 12 : clamp(width * 0.043, 22, 78)
  const space = Math.min(width / 940, height / 740)
  const rise = {
    sink: 182,
    ram: 112,
    psu: 94,
    fan: -82,
    disk: -132,
    gpu: 165,
    nv: 134,
    nic: -98,
    pcie: 142,
    cable: -70,
    board: 60,
    case: 0,
    cpu: 0,
    gpuSink: 0,
  }[key]
  const targetX = Math.round(right ? width - margin - size : margin)
  const top = small ? 90 : 128
  const bottom = height - (small ? 78 : clamp(height * 0.145, 108, 154))
  const nearEdge = right ? width - x < margin + size + 50 : x < margin + size + 50
  const dropFanLabel = key === 'fan' && nearEdge && height > 700
  const targetY = Math.round(clamp(y - (dropFanLabel ? -214 : rise) * space, top, bottom))
  const clash = occupied.some(
    (p) => targetX < p.x + p.w + 10 && targetX + size > p.x - 10 && Math.abs(targetY - p.y) < 42,
  )
  if (clash || bottom < top || (small && ['fan', 'ram', 'nv'].includes(key))) {
    caption.style.visibility = line.style.visibility = 'hidden'
    return
  }
  caption.style.visibility = line.style.visibility = ''
  occupied.push({ x: targetX, y: targetY, w: size })
  caption.style.transform = `translate(${targetX - x}px,${targetY - y}px)`
  const end = targetX + (right ? 8 : size - 8) - x
  const dy = targetY - y
  const elbow = Math.sign(end) * Math.min(Math.abs(end), Math.abs(dy))
  line.querySelector('polyline')!.setAttribute('points', `0,0 ${elbow},${dy} ${end},${dy}`)
}

export function createViewer(host: HTMLElement, machine: Machine, initial: ViewState, actions: Actions) {
  const canvas = host.querySelector('canvas')!
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28, 1, 0.16, 130)
  const post = occlusion(renderer, camera)
  const gl = renderer.getContext() as WebGL2RenderingContext
  let fence: WebGLSync | null = null
  let slowFrames = 0
  const sun = lighting(scene),
    ground = floor()
  const model = buildServer(machine)
  const layers = model.layers
  const boxes = new Map(layers.map((l) => [l, new T.Box3().setFromObject(l.group)]))
  scene.add(ground, ...layers.map((l) => l.group))
  const markers = Array.from(host.querySelectorAll<HTMLElement>('[data-piece]')).map((el) => ({
    el,
    layer: layers.find((l) => l.id === (el.dataset.piece as Piece))!,
  }))
  const axes = Array.from(host.querySelectorAll<SVGGElement>('[data-axis]'))
  const look = new T.Vector3()
  let width = 1,
    height = 1,
    state = initial
  let [yaw, pitch] = viewAngles(initial)
  let zoom = state.zoom
  let distance = 0,
    scale = 0,
    dx = 0,
    dy = 0
  let raf = 0,
    last = 0,
    returning = false
  let goal: ReturnType<typeof frame>
  const bounds = new T.Box3()
  const offsets = new Map<Layer, T.Vector3>()
  const project = new T.Vector3()
  // Store the pan in screen pixels at 100%. Projection offsets keep ray picking in sync.
  const pan = new T.Vector2()
  let requestedZoom = initial.zoom
  const screenPan = new T.Vector2()
  function zoomAt(value: number, x: number, y: number) {
    const next = clamp(Math.round(value), 50, 800)
    const delta = 100 / next - 100 / requestedZoom
    pan.x += (x - width / 2 + dx) * delta
    pan.y += (y - height / 2 - dy) * delta
    requestedZoom = next
    actions.zoomTo(next)
  }

  function update(next: ViewState) {
    const moved =
      !goal ||
      state.selected !== next.selected ||
      state.separation !== next.separation ||
      state.single !== next.single ||
      state.isolate !== next.isolate
    if (state.reset !== next.reset || state.view !== next.view || state.isolate !== next.isolate) {
      returning = true
      const [target] = viewAngles(next)
      yaw = target + Math.atan2(Math.sin(yaw - target), Math.cos(yaw - target))
    }
    if (
      returning ||
      (next.zoom === 100 && next.zoom !== requestedZoom) ||
      (next.zoom === 100 && state.selected !== next.selected)
    )
      pan.set(0, 0)
    requestedZoom = next.zoom
    state = next
    if (moved) renderer.shadowMap.needsUpdate = true
    bounds.makeEmpty()
    for (const l of layers) {
      const offset = partOffset(l, state)
      offsets.set(l, offset)
      l.group.visible = !state.isolate || l.part === state.selected
      const one = state.isolate && state.single && l.group.visible
      l.showSample(one)
      const box = one && l.sampleBounds ? l.sampleBounds : boxes.get(l)!
      if (l.group.visible) bounds.union(box.clone().translate(offset))
      const active = state.selected && l.part === state.selected && !state.isolate
      for (const mat of l.materials) {
        if (mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshBasicMaterial) {
          mat.color.setScalar(state.selected && !state.isolate && !active ? 0.42 : 1)
          if (mat instanceof T.MeshStandardMaterial) mat.emissive.setHex(active ? 0x052070 : 0)
        }
      }
    }
    goal = frame(bounds, width, height, !!machine.gpu, state)
    if (scale === 0) {
      look.copy(goal.center)
      distance = goal.distance
      scale = goal.scale
      dx = goal.dx
      dy = goal.dy
      layers.forEach((l) => l.group.position.copy(offsets.get(l)!))
    }
    ground.visible = !state.isolate
    request()
  }

  function request() {
    if (!raf) raf = requestAnimationFrame(render)
  }
  function render(now: number) {
    raf = 0
    // Limit queued frames. Software WebGL and busy laptop GPUs can otherwise
    // fall seconds behind the pointer when full-resolution MSAA is active.
    if (fence) {
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
        slowFrames = 12
        request()
        return
      }
      gl.deleteSync(fence)
      fence = null
    }
    const dt = clamp((now - last) * 0.001, 0.001, 0.19)
    if (dt < 0.026) slowFrames = Math.max(0, slowFrames - 1)
    else if (dt < 0.18) slowFrames = 12
    last = now
    const ease = reduced() ? 1 : 1 - Math.exp(-dt * 8)
    let moving = false
    function follow(a: number, b: number) {
      if (Math.abs(a - b) < 0.0007 || ease === 1) return b
      moving = true
      return T.MathUtils.lerp(a, b, ease)
    }
    if (returning) {
      const [azimuth, elevation] = viewAngles(state)
      yaw = follow(yaw, azimuth)
      pitch = follow(pitch, elevation)
      returning = yaw !== azimuth || pitch !== elevation
    } else if (state.spinning) yaw += dt * 0.285
    // Interpolate translation in the same screen space as zoom. This keeps the
    // pointer on the part throughout the transition, including rapid wheel events.
    const snap = dt > 0.075 || ease === 1
    function track(a: number, b: number) {
      if (snap || Math.abs(b - a) < 0.1) return b
      moving = true
      return T.MathUtils.lerp(a, b, 1 - Math.exp(-dt * 21))
    }
    zoom = track(zoom, state.zoom)
    screenPan.x = track(screenPan.x, (pan.x * state.zoom) / 100)
    screenPan.y = track(screenPan.y, (pan.y * state.zoom) / 100)
    distance = follow(distance, goal.distance)
    // Keep the preset magnification until the rotated chassis would leave the viewport.
    const [baseYaw, basePitch] = viewAngles(state)
    const orbit = !returning && (yaw !== baseYaw || pitch !== basePitch)
    const fit = orbit ? frame(bounds, width, height, !!machine.gpu, state, [yaw, pitch]) : goal
    const desired = Math.min(goal.scale, fit.scale)
    scale = follow(scale, desired)
    dx = follow(dx, (fit.dx * desired) / fit.scale)
    dy = follow(dy, (fit.dy * desired) / fit.scale)
    look.lerp(goal.center, ease)
    if (look.distanceToSquared(goal.center) > 0.000001) moving = true
    else look.copy(goal.center)
    for (const layer of layers) {
      const p = layer.group.position,
        target = offsets.get(layer)!
      if (p.equals(target)) continue
      p.lerp(target, ease)
      if (p.distanceToSquared(target) < 0.000001) p.copy(target)
      else moving = true
      renderer.shadowMap.needsUpdate = true
    }

    camera.position.copy(direction(yaw, pitch)).multiplyScalar(distance).add(look)
    camera.lookAt(look)
    camera.aspect = width / height
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(height / (2 * scale * (zoom / 100))))
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[8] = (2 * (dx - screenPan.x)) / width
    camera.projectionMatrix.elements[9] = (2 * (dy + screenPan.y)) / height
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    const preview = (moving || state.spinning || pointers.size > 0) && slowFrames > 0
    // The shadow is invalid during a change in layer positions.
    if (preview && renderer.shadowMap.needsUpdate) {
      sun.shadow.intensity = 0
      renderer.shadowMap.needsUpdate = false
    } else if (!preview && sun.shadow.intensity === 0) {
      sun.shadow.intensity = 1
      renderer.shadowMap.needsUpdate = true
    }
    post.render(scene, preview)
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)

    const occupied: { x: number; y: number; w: number }[] = []
    for (const { el, layer } of markers) {
      const anchor =
        layer.id === 'gpu' && state.separation < 50
          ? layers.find((l) => l.id === 'gpuSink')!
          : layer.id === 'sink' && state.separation >= 50
            ? layers.find((l) => l.id === 'cpu')!
            : layer
      project.copy(anchor.anchor).add(anchor.group.position).project(camera)
      const rear = Math.cos(yaw) < -0.12
      const rearLabel = layer.id === 'nic' || layer.id === 'pcie' || layer.id === 'cable'
      const frontLabel = layer.id === 'disk' || layer.id === 'fan' || layer.id === 'ram'
      const insideTray = machine.gpu && state.separation < 50 && (layer.id === 'pcie' || layer.id === 'cable')
      const low = pitch < 0.19 && state.separation < 50
      const onPanel = rear
        ? layer.id === 'nic' || layer.id === 'pcie' || layer.id === 'psu'
        : layer.id === 'disk' || (machine.gpu && layer.id === 'fan')
      const obscured = insideTray || (rear ? frontLabel : rearLabel) || (low && !onPanel)
      const hidden = !state.labels || state.isolate || (state.selected ? state.selected !== layer.part : obscured)
      layoutMarker(el, project, width, height, hidden, occupied)
    }
    axes.forEach((axis, i) => {
      const p = project.set(0, 0, 0).setComponent(i, 1).transformDirection(camera.matrixWorldInverse)
      const line = axis.firstElementChild!,
        text = axis.lastElementChild!
      line.setAttribute('x2', String(p.x * 32))
      line.setAttribute('y2', String(-p.y * 32))
      text.setAttribute('x', String(p.x * 46))
      text.setAttribute('y', String(-p.y * 46 + 4))
    })
    if (moving || state.spinning) request()
  }

  function resize() {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    // Supersample fine fins and grille patterns even on 1x displays.
    const pixelBudget = width < 600 ? 3200000 : 6400000
    const density = clamp(window.devicePixelRatio, 2, 2.5)
    const limit = renderer.capabilities.maxTextureSize / Math.max(width, height)
    const ratio = Math.min(density, limit, Math.sqrt(pixelBudget / (width * height)))
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    update(state)
  }

  const raycaster = new T.Raycaster()
  function pick(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    raycaster.setFromCamera(
      new T.Vector2(((e.clientX - rect.left) / width) * 2 - 1, 1 - ((e.clientY - rect.top) / height) * 2),
      camera,
    )
    const [hit] = raycaster.intersectObjects(
      layers.filter((l) => l.group.visible).map((l) => l.group),
      true,
    )
    if (!state.isolate && hit?.object.userData.part) actions.select(hit.object.userData.part)
  }

  const pointers = new Map<number, T.Vector2>()
  const spread = () => {
    const [a, b] = Array.from(pointers.values())
    return a.distanceTo(b)
  }
  let translating = false
  let movement = 0,
    pinch = 1
  function down(e: PointerEvent) {
    if ((e.button !== 0 && e.button !== 2) || pointers.size >= 2) return
    translating = state.pan || e.shiftKey || e.button === 2
    returning = false
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    movement = pointers.size > 1 ? 10 : 0
    if (pointers.size === 2) pinch = Math.max(1, spread()) / requestedZoom
    actions.stop()
  }
  function move(e: PointerEvent) {
    const pt = pointers.get(e.pointerId)
    if (!pt) return
    const deltaX = e.clientX - pt.x,
      deltaY = e.clientY - pt.y
    movement += Math.abs(deltaX) + Math.abs(deltaY)
    pt.set(e.clientX, e.clientY)
    if (pointers.size > 1) {
      const [a, b] = Array.from(pointers.values())
      const rect = canvas.getBoundingClientRect()
      zoomAt(spread() / pinch, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top)
      pan.x += (50 * deltaX) / requestedZoom
      pan.y += (50 * deltaY) / requestedZoom
      request()
    } else if (translating) {
      pan.x += (100 * deltaX) / zoom
      pan.y += (100 * deltaY) / zoom
      request()
    } else if (movement > 3) {
      yaw -= deltaX * 0.008
      pitch = clamp(pitch + deltaY * 0.007, 0.045, 1.525)
      request()
    }
  }
  function end(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return
    if (e.type === 'pointerup' && movement <= 3 && !translating) pick(e)
    request()
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    zoomAt(requestedZoom * Math.exp(-clamp(e.deltaY, -150, 150) * 0.00135), e.offsetX, e.offsetY)
  }
  const events = new AbortController()
  const { signal } = events
  canvas.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', move, { signal })
  canvas.addEventListener('pointerup', end, { signal })
  canvas.addEventListener('pointercancel', end, { signal })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
  canvas.addEventListener('wheel', wheel, { signal, passive: false })
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  window.addEventListener('resize', resize, { signal })
  resize()

  return {
    update,
    dispose() {
      cancelAnimationFrame(raf)
      events.abort()
      observer.disconnect()
      if (fence) gl.deleteSync(fence)
      model.dispose()
      post.dispose()
      ground.geometry.dispose()
      ground.material.dispose()
      sun.shadow.dispose()
      scene.environment?.dispose()
      renderer.dispose()
    },
  }
}
