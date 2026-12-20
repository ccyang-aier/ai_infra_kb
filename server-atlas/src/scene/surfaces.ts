import * as T from 'three'

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

function paint(w: number, h: number, draw: Painter) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!, w, h)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// Deterministic fine detail remains fixed while the user orbits the model.
function noise(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

const board: Painter = (ctx, w, h) => {
  const random = noise(44)
  ctx.fillStyle = '#0b4937'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 350; i++) {
    const x = random() * w,
      y = random() * h
    const side = random() < 0.5 ? -1 : 1
    const length = random() * 220
    ctx.strokeStyle = i % 2 ? '#266847' : '#06362e'
    ctx.lineWidth = 1.3
    for (let line = 0; line < 6; line++) {
      const offset = line * 3
      ctx.beginPath()
      ctx.moveTo(x + offset, y)
      ctx.lineTo(x + offset, y + length)
      ctx.lineTo(x + offset + 50 * side, y + length + 50)
      ctx.lineTo(x + offset + 50 * side, y + length + 140)
      ctx.stroke()
    }
  }
  for (let i = 0; i < 740; i++) {
    const x = random() * w,
      y = random() * h
    ctx.fillStyle = i % 3 ? '#e3c68d' : '#a7aeae'
    for (let j = 0; j < 5; j++) ctx.fillRect(x + 5 * j, y, 2, 3)
    ctx.fillStyle = '#0a2020'
    ctx.fillRect(x, y + 3, 22, 6)
    if (i % 5 === 0) {
      ctx.strokeStyle = '#bfcebd'
      ctx.strokeRect(x - 4, y - 5, 30, 20)
      ctx.fillStyle = '#d1e3ce'
      ctx.font = '9px monospace'
      ctx.fillText('R' + i, x, y + 26)
    }
  }
}

const grille: Painter = (ctx, w, h) => {
  ctx.fillStyle = '#45474b'
  ctx.fillRect(0, 0, w, h)
  for (let row = -1; row < h / 21 + 1; row++) {
    for (let col = -1; col < w / 24 + 1; col++) {
      const x = (col + (row % 2) / 2) * 24,
        y = row * 21
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        ctx.lineTo(x + Math.sin(a) * 12, y + Math.cos(a) * 12)
      }
      ctx.closePath()
      ctx.fillStyle = '#050609'
      ctx.fill()
      ctx.strokeStyle = '#666b70'
      ctx.lineWidth = 0.9
      ctx.stroke()
    }
  }
}

const label: Painter = (ctx, w, h) => {
  const random = noise(123)
  ctx.fillStyle = '#e6e7e9'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#18191d'
  ctx.font = 'bold 26px sans-serif'
  ctx.fillText('AC   INPUT', 12, 36)
  for (let i = 0; i < 95; i++) ctx.fillRect(10 + i * 2.8, 45, random() * 3, 33)
  for (let i = 0; i < 9; i++) {
    ctx.fillRect(10, 90 + 10 * i, random() * 125 + 138, 3)
  }
  ctx.fillStyle = '#f8b817'
  ctx.beginPath()
  ctx.moveTo(w - 65, h - 115)
  ctx.lineTo(w - 14, h - 19)
  ctx.lineTo(w - 116, h - 19)
  ctx.fill()
  ctx.fillStyle = 'black'
  ctx.font = 'bold 58px sans-serif'
  ctx.fillText('!', w - 75, h - 31)
}

function lettering(text: string) {
  return paint(512, 256, (ctx, w, h) => {
    ctx.font = 'bold ' + (text.length > 8 ? 62 : 100) + 'px Arial'
    ctx.fillStyle = 'white'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w / 2, h / 2)
  })
}

export function surfaces(brand: string, processor: string) {
  const standard = (metalness: number, roughness: number, map: T.Texture | null = null) =>
    new T.MeshStandardMaterial({ metalness, roughness, map })
  const ink = (text: string) => new T.MeshBasicMaterial({ map: lettering(text), alphaTest: 0.3 })
  return {
    metal: standard(0.69, 0.34),
    dark: standard(0.23, 0.45),
    satin: standard(0.41, 0.5),
    gold: standard(0.68, 0.28),
    board: standard(0.27, 0.54, paint(1024, 1024, board)),
    vent: standard(0.22, 0.58, paint(720, 108, grille)),
    sticker: standard(0, 0.72, paint(400, 200, label)),
    brand: ink(brand === 'Dell' ? 'DELL' : brand),
    chip: ink(processor.startsWith('AMD') ? 'EPYC' : 'XEON'),
    drive: ink('NVMe'),
    lit: new T.MeshBasicMaterial(),
  }
}
export type Finish = keyof ReturnType<typeof surfaces>

// A real environment map supplies the light strips reflected by machined edges.
export function studio() {
  const data = new Uint16Array(512 * 256 * 4)
  const half = T.DataUtils.toHalfFloat
  for (let y = 0; y < 256; y++) {
    const v = y / 256
    for (let x = 0; x < 512; x++) {
      const u = x / 512
      const strip = (left: number, right: number, bottom: number, top: number) =>
        u > left && u < right && v > bottom && v < top
      let light = 0.045 + 0.11 * v
      if (strip(0.08, 0.39, 0.54, 0.72)) light = 1.8
      if (strip(0.42, 0.58, 0.35, 0.54)) light = 1.3
      if (strip(0.63, 0.83, 0.57, 0.6)) light = 5
      if (strip(0.88, 0.915, 0.42, 0.87)) light = 5
      if (strip(0.1, 0.93, 0.8, 0.94)) light = 2.4
      data.set([half(light * 0.95), half(light), half(light * 1.12), half(1)], (y * 512 + x) * 4)
    }
  }
  const texture = new T.DataTexture(data, 512, 256, T.RGBAFormat, T.HalfFloatType)
  texture.mapping = T.EquirectangularReflectionMapping
  texture.needsUpdate = true
  return texture
}

export function floor() {
  const surface = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { shadow: { value: 1 } },
    vertexShader: `
      varying vec3 pos;
      void main() {
        pos = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
      }`,
    fragmentShader: `
      varying vec3 pos;
      uniform float shadow;
      void main() {
        vec2 uv = pos.xz;
        vec2 line = abs(fract(uv - 0.5) - 0.5) / fwidth(uv);
        float grid = 1. - min(min(line.x, line.y) + 0.38, 1.);
        float falloff = 1. - smoothstep(5., 21., length(uv));
        vec2 d = max(abs(uv) - vec2(4.92,6.65), vec2(0.));
        float contact = (0.64*exp(-length(d)*2.6) + 0.31*exp(-length(d)*0.47))*shadow;
        float strength = .08*grid*falloff*mix(.18,1.,smoothstep(-8.,5.,uv.y));
        vec3 color = mix(vec3(.57,.65,.71),vec3(.006,.009,.012), contact / max(contact + strength*(1.-contact),.0001));
        gl_FragColor = vec4(pow(color,vec3(2.2)), contact + strength*(1.-contact));
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(64, 64), surface)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.07
  return mesh
}
