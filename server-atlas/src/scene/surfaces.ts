import * as T from 'three'

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

function paint(w: number, h: number, draw: Painter) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!, w, h)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// Deterministic fine detail remains fixed while the user orbits the model.
function noise(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

const board: Painter = (ctx, w, h) => {
  ctx.scale(w / 1024, h / 1024)
  w = h = 1024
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
  ctx.fillStyle = '#60656d'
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
      ctx.strokeStyle = '#8a919e'
      ctx.lineWidth = 0.9
      ctx.stroke()
    }
  }
}

// Contact counts and silk-screen legends illustrate the construction, not a vendor pinout.
const socket: Painter = (ctx, w, h) => {
  ctx.fillStyle = '#262325'
  ctx.fillRect(0, 0, w, h)
  for (let r = 0; r < 80; r++)
    for (let c = 0; c < 64; c++) {
      if ((c > 21 && c < 42 && r > 18 && r < 61) || c === 31 || r === 39) continue
      const x = c * 12 + 6,
        y = r * 12 + 6
      ctx.fillStyle = '#97642a'
      ctx.fillRect(x - 4, y - 4, 8, 8)
      ctx.fillStyle = '#ffdf8c'
      ctx.fillRect(x - 3, y - 2, 6, 4)
      ctx.fillStyle = '#fff2ac'
      ctx.fillRect(x - 2, y - 3, 4, 2)
    }
}
const memoryBoard: Painter = (ctx, w, h) => {
  ctx.fillStyle = '#114537'
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 9; i++) {
    const base = ((i + 0.5) * w) / 9
    for (let j = -8; j <= 8; j++) {
      const x = base + j * 12
      ctx.strokeStyle = j % 2 ? '#27604b' : '#0b362b'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(x, h)
      ctx.lineTo(x, h - 28 - Math.abs(j) * 4)
      ctx.lineTo(x - j * 3, h - 70 - Math.abs(j) * 4)
      ctx.lineTo(x - j * 3, 95)
      ctx.lineTo(x, 65)
      ctx.lineTo(x, 16)
      ctx.stroke()
      for (const y of [19, h - 49]) {
        ctx.fillStyle = '#8a9668'
        ctx.beginPath()
        ctx.arc(x, y, 3, 0, 2 * Math.PI)
        ctx.fill()
        ctx.fillStyle = '#203128'
        ctx.beginPath()
        ctx.arc(x, y, 1.6, 0, 2 * Math.PI)
        ctx.fill()
      }
    }
    ctx.fillStyle = '#c0cdb9'
    ctx.font = '15px monospace'
    ctx.fillText('U' + (i + 1), base - 77, 52)
    ctx.strokeStyle = '#b0c1ad'
    ctx.lineWidth = 1.6
    ctx.strokeRect(base - 93, 57, 186, h - 137)
    for (let k = 0; k < 4; k++) {
      const x = base - 79 + k * 50
      ctx.fillStyle = '#dbc58f'
      ctx.fillRect(x, h - 37, 23, 11)
      ctx.fillStyle = '#32312f'
      ctx.fillRect(x + 5, h - 37, 13, 11)
    }
  }
}
const label =
  (title: string, subtitle: string, warning = false): Painter =>
  (ctx, w, h) => {
    const random = noise(123)
    ctx.fillStyle = '#e6e8e9'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#20232a'
    ctx.font = 'bold 51px Arial'
    ctx.fillText(title, 28, 68)
    ctx.fillRect(28, 89, w - 56, 5)
    ctx.font = '30px monospace'
    ctx.fillText(subtitle, 28, 142)
    for (let i = 0; i < 115; i++) ctx.fillRect(28 + i * 4.1, 176, 1 + random() * 3, 71)
    ctx.font = 'bold 22px monospace'
    ctx.fillText('SERVER ATLAS    /    ' + title, 28, 285)
    if (!warning) return
    ctx.fillStyle = '#f7b927'
    ctx.beginPath()
    ctx.moveTo(w - 103, 125)
    ctx.lineTo(w - 24, 272)
    ctx.lineTo(w - 182, 272)
    ctx.fill()
    ctx.fillStyle = '#18191b'
    ctx.font = 'bold 88px Arial'
    ctx.fillText('!', w - 118, 253)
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
    board: standard(0.27, 0.54, paint(2048, 2048, board)),
    vent: standard(0.22, 0.58, paint(552, 126, grille)),
    sticker: standard(0, 0.72, paint(720, 320, label('AC INPUT', 'POWER SUPPLY', true))),
    dimm: standard(0.05, 0.62, paint(720, 320, label('DDR5', 'MEMORY MODULE'))),
    ssd: standard(0.05, 0.62, paint(720, 320, label('NVMe SSD', 'PCI EXPRESS'))),
    socket: standard(0.42, 0.45, paint(768, 960, socket)),
    dramBoard: standard(0.17, 0.5, paint(2016, 512, memoryBoard)),
    fan: ink('AIR FLOW'),
    ram: new T.MeshBasicMaterial({
      map: paint(256, 320, (ctx) => {
        ctx.fillStyle = 'white'
        ctx.font = 'bold 38px Arial'
        ctx.fillText('DDR5', 30, 117)
        ctx.font = '24px monospace'
        ctx.fillText('SDRAM', 30, 151)
        ctx.fillRect(30, 180, 147, 4)
        ctx.fillRect(30, 196, 100, 4)
        ctx.beginPath()
        ctx.arc(25, 287, 9, 0, 2 * Math.PI)
        ctx.fill()
      }),
      alphaTest: 0.35,
    }),
    pcie: ink('PCIe'),
    sxm: ink('SXM'),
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
    vertexShader: `
      varying vec3 pos;
      void main() {
        pos = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
      }`,
    fragmentShader: `
      varying vec3 pos;
      void main() {
        vec2 d = max(abs(pos.xz - vec2(.1,-.12)) - vec2(4.88,6.6), vec2(0.));
        float r = length(d);
        float shadow = .44*exp(-r*3.7) + .26*exp(-r*1.18) + .16*exp(-r*.44);
        gl_FragColor = vec4(.012,.021,.045,shadow);
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(64, 64), surface)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.07
  return mesh
}
