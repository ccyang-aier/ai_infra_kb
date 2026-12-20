import * as T from 'three'
import type { Machine, Part } from '../catalog'
import type { Layer, Piece } from './assembly'
import { buildServer } from './model'
import { floor, studio } from './surfaces'
import { occlusion } from './occlusion'

export interface ViewState {
  exploded: boolean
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

const startYaw = 0.371,
  startPitch = 0.429
const viewYaw = (state: ViewState) =>
  state.isolate && (state.selected === 'nic' || state.selected === 'psu') ? Math.PI + startYaw : startYaw
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = T.MathUtils.clamp
const up = new T.Vector3(0, 1, 0)
const direction = (a: number, b: number) =>
  new T.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))

function lighting(scene: T.Scene) {
  const sun = new T.DirectionalLight('#fff8f1', 2.21)
  sun.position.set(-6, 13, 5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 14, bottom: -13, near: 0.1, far: 36 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.012
  sun.shadow.radius = 2
  const rim = new T.DirectionalLight('#e2eeff', 1.87)
  rim.position.set(4, 5, -6)
  scene.add(sun, rim, new T.HemisphereLight('#f6f8ff', '#5c6474', 0.34))
  scene.environment = studio()
  scene.environmentIntensity = 0.65
  return sun
}

function partOffset(l: Layer, state: ViewState) {
  if (state.isolate) {
    if (l.id === 'gpuSink') return new T.Vector3(0, 3.48, -0.8)
    return new T.Vector3(0, l.id === 'sink' ? 1.52 : 0, 0)
  }
  const offset = state.exploded ? l.offset.clone() : new T.Vector3()
  if (l.part && l.part === state.selected) offset.y += l.id === 'sink' || l.id === 'gpuSink' ? 1.18 : 0.38
  return offset
}

// Frame all corners in perspective. Keep the same scale when the user orbits.
function frame(bounds: T.Box3, width: number, height: number, ai: boolean, state: ViewState) {
  const center = bounds.getCenter(new T.Vector3())
  const dir = direction(viewYaw(state), startPitch)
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
  const scale = fit * (state.isolate ? 0.86 : ai && state.exploded ? 1.04 : 1)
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
  const small = width < 650
  const x = (0.5 + anchor.x * 0.5) * width,
    y = (0.5 - anchor.y * 0.5) * height
  if (hidden || x < 10 || x > width - 10 || y < (small ? 70 : 95) || y > height - 57) {
    el.style.visibility = 'hidden'
    return
  }
  const key = el.dataset.piece
  const sign = x > width * 0.56 || (x > width * 0.44 && key === 'psu') ? 1 : -1
  const size = el.offsetWidth
  const space = Math.min(width / 1180, height / 900)
  const disk = key === 'disk'
  const reach = (key === 'psu' ? 57 : disk ? 95 : key === 'fan' ? 102 : 93) * space
  const targetX = clamp(x + sign * reach - (sign < 0 ? size : 0), 15, width - size - 15)
  const rise = disk
    ? -94
    : key === 'fan'
      ? 54
      : key === 'ram'
        ? 42
        : key === 'sink'
          ? 106
          : key === 'nv'
            ? 164
            : key === 'pcie'
              ? 120
              : key === 'nic'
                ? -110
                : 77
  const lower = small ? 95 : targetX < width * 0.38 ? 142 : 100
  let targetY = clamp(y - rise * space, lower, height - (small ? 71 : 94))
  const clash = () =>
    occupied.some(
      (p) => targetX < p.x + p.w + 12 && targetX + size > p.x - 12 && Math.abs(targetY - p.y) < (small ? 31 : 42),
    )
  while (clash() && targetY < height - 115) targetY += small ? 32 : 43
  el.style.visibility = 'visible'
  el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
  const caption = el.firstElementChild as HTMLElement
  caption.style.transform = 'translate(' + (targetX - x) + 'px,' + (targetY - y) + 'px)'
  const end = sign < 0 ? targetX - x : targetX + size - x
  const elbow = end - sign * size
  el.querySelector('polyline')!.setAttribute(
    'points',
    '0,0 ' + elbow + ',' + (targetY - y) + ' ' + end + ',' + (targetY - y),
  )
  if (clash() || (small && (key === 'fan' || key === 'ram' || key === 'nv'))) caption.style.visibility = 'hidden'
  else {
    caption.style.removeProperty('visibility')
    occupied.push({ x: targetX, y: targetY, w: size })
  }
  el.querySelector('svg')!.style.visibility = caption.style.visibility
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
  let yaw = viewYaw(initial),
    pitch = startPitch,
    zoom = state.zoom
  let distance = 0,
    scale = 0,
    dx = 0,
    dy = 0
  let raf = 0,
    last = 0,
    returning = false
  let goal: ReturnType<typeof frame>
  const offsets = new Map<Layer, T.Vector3>()
  const project = new T.Vector3()

  function update(next: ViewState) {
    const moved =
      !goal || state.selected !== next.selected || state.exploded !== next.exploded || state.isolate !== next.isolate
    if (state.reset !== next.reset || state.isolate !== next.isolate) {
      returning = true
      const target = viewYaw(next)
      yaw = target + Math.atan2(Math.sin(yaw - target), Math.cos(yaw - target))
    }
    state = next
    if (moved) renderer.shadowMap.needsUpdate = true
    const bounds = new T.Box3()
    for (const l of layers) {
      const offset = partOffset(l, state)
      offsets.set(l, offset)
      l.group.visible = !state.isolate || l.part === state.selected
      if (l.group.visible) bounds.union(boxes.get(l)!.clone().translate(offset))
      const active = state.selected && l.part === state.selected && !state.isolate
      for (const mat of l.materials) {
        if (mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshBasicMaterial) {
          mat.color.setScalar(state.selected && !state.isolate && !active ? 0.37 : 1)
          if (mat instanceof T.MeshStandardMaterial) mat.emissive.setHex(active ? 0x054035 : 0)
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
      yaw = follow(yaw, viewYaw(state))
      pitch = follow(pitch, startPitch)
      returning = yaw !== viewYaw(state) || pitch !== startPitch
    } else if (state.spinning) yaw += dt * 0.285
    zoom = follow(zoom, state.zoom)
    distance = follow(distance, goal.distance)
    scale = follow(scale, goal.scale)
    dx = follow(dx, goal.dx)
    dy = follow(dy, goal.dy)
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
    camera.projectionMatrix.elements[8] = (2 * dx) / width
    camera.projectionMatrix.elements[9] = (2 * dy) / height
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
      const anchor = layer.id === 'gpu' && !state.exploded ? layers.find((l) => l.id === 'gpuSink')! : layer
      project.copy(anchor.anchor).add(anchor.group.position).project(camera)
      const rear = Math.cos(yaw) < -0.12
      const rearLabel = layer.id === 'nic' || layer.id === 'pcie' || layer.id === 'cable'
      const frontLabel = layer.id === 'disk' || layer.id === 'fan' || layer.id === 'ram'
      const insideTray = machine.gpu && !state.exploded && (layer.id === 'pcie' || layer.id === 'cable')
      const obscured = insideTray || (rear ? frontLabel : rearLabel)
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, Math.sqrt(3700000 / (width * height))))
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
    if (hit?.object.userData.part) actions.select(hit.object.userData.part)
  }

  const pointers = new Map<number, T.Vector2>()
  const spread = () => {
    const [a, b] = Array.from(pointers.values())
    return a.distanceTo(b)
  }
  let movement = 0,
    pinch = 1
  function down(e: PointerEvent) {
    if (e.button !== 0) return
    returning = false
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    movement = pointers.size > 1 ? 10 : 0
    if (pointers.size === 2) pinch = Math.max(1, spread()) / state.zoom
    actions.stop()
  }
  function move(e: PointerEvent) {
    const pt = pointers.get(e.pointerId)
    if (!pt) return
    const deltaX = e.clientX - pt.x,
      deltaY = e.clientY - pt.y
    movement += Math.abs(deltaX) + Math.abs(deltaY)
    pt.set(e.clientX, e.clientY)
    if (pointers.size > 1) actions.zoomTo(spread() / pinch)
    else if (movement > 3) {
      yaw -= deltaX * 0.008
      pitch = clamp(pitch + deltaY * 0.007, 0.045, 1.525)
      request()
    }
  }
  function end(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return
    if (e.type === 'pointerup' && movement <= 3) pick(e)
    request()
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    actions.zoomTo(state.zoom * Math.exp(-clamp(e.deltaY, -150, 150) * 0.00135))
  }
  const events = new AbortController()
  const { signal } = events
  canvas.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', move, { signal })
  canvas.addEventListener('pointerup', end, { signal })
  canvas.addEventListener('pointercancel', end, { signal })
  canvas.addEventListener('wheel', wheel, { signal, passive: false })
  const observer = new ResizeObserver(resize)
  observer.observe(host)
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
