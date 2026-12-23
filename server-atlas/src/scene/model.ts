import type { Machine } from '../catalog'
import { hardware } from './hardware'
import { assembly, TOP, X, Z, type Point } from './assembly'

const silver = '#babec6',
  steel = '#868c95',
  graphite = '#33353c',
  black = '#141619'
const dark = '#090a0c',
  edge = '#545861',
  latch = '#0660f8',
  copper = '#df8037'
const green = '#174e3d',
  gold = '#dfb55b',
  led = '#25ffe2'
const sides = [-1, 1]
const back: Point = [0, Math.PI, 0]

export function buildServer(m: Machine) {
  const kit = assembly(m.brand, m.cpu)
  const { box, cyl, face, wire, screw, add, layer } = kit
  const detail = hardware(kit)
  const dell = m.id === 'r760'
  const ai = !!m.gpu,
    dgx = m.id === 'dgx'
  const y = ai ? 1.65 : 0
  const height = ai ? 5.86 : 1.86
  const tab = m.id === 'sr665' ? '#e34a28' : dgx ? '#92c53d' : latch
  const accent = dgx ? '#afe444' : led

  // Steel enclosure, folded lips, rail cutouts, rack ears and front controls.
  box(steel, 0, 0.065, 0, 10, 0.13, 13.4, 'metal')
  box(graphite, 0, 0.145, 0, 9.85, 0.05, 13.28, 'metal')
  for (const side of sides) {
    const x = side * 4.96
    box(silver, x, height / 2, 0, 0.095, height, 13.38, 'satin')
    box('#43464e', x - side * 0.06, height / 2, 0, 0.042, height - 0.07, 13.32, 'metal')
    box(silver, x - side * 0.06, height - 0.033, 0, 0.22, 0.07, 13.4, 'metal')
    box(steel, x + side * 0.05, 0.18, 0, 0.025, 0.15, 13.25, 'metal')
    for (let i = 0; i < 13; i++) {
      const z = 6.15 - i * 1.01
      if (i % 3 === 1) {
        box(graphite, x + side * 0.052, 0.7, z, 0.018, 0.34, 0.16, 'metal')
        box(steel, x + side * 0.061, 0.71, z - 0.05, 0.012, 0.28, 0.05, 'metal')
      } else {
        cyl('#6d727b', x + side * 0.046, 1.28, z, 0.067, 0.02, Z)
        cyl('#d9d9db', x + side * 0.06, 1.28, z, 0.039, 0.024, Z)
      }
      if (i % 2) screw(x - side * 0.066, height, z)
      else box('#292932', x - side * 0.05, height + 0.002, z, 0.07, 0.012, 0.21)
    }
    box(black, side * 4.79, height / 2, 6.7, 0.56, height + 0.08, 0.55, 'dark', true)
    box('#1c1d22', side * 4.79, height / 2, 6.994, 0.53, height - 0.025, 0.09, 'metal', true)
    box(graphite, side * 4.51, height / 2, 6.85, 0.06, height - 0.05, 0.25, 'satin')
    if (ai) {
      for (let i = 0; i < 3; i++) {
        cyl(steel, side * 4.79, 1.9 + i * 1.7, 7.05, 0.091, 0.036, X)
        cyl(black, side * 4.79, 1.9 + i * 1.7, 7.07, 0.04, 0.015, X)
      }
    }
  }
  box(silver, 0, height - 0.05, 6.35, 9.67, 0.092, 0.72, 'metal')
  box(steel, 0, height - 0.105, 6.71, 9.5, 0.078, 0.08, 'metal')
  for (let i = -4; i <= 4; i++) {
    screw(i * 1.05, height, 6.56)
    box('#303038', i * 1.05, height, 6.23, 0.35, 0.01, 0.075)
  }
  cyl(dark, -4.79, 1, 7.052, 0.221, 0.039, X)
  cyl(steel, -4.79, 1, 7.076, 0.201, 0.016, X)
  cyl(black, -4.79, 1, 7.09, 0.191, 0.021, X)
  face('brand', -4.79, 1, 7.106, 0.36, 0.23)
  cyl(dark, 4.79, 1.49, 7.06, 0.157, 0.045, X)
  add('hoop', 'lit', accent, [4.79, 1.49, 7.09], [0.075, 0.075, 0.15])
  box(accent, 4.79, 1.558, 7.097, 0.022, 0.103, 0.014, 'lit')
  for (const h of [0.36, 0.84]) {
    box(steel, 4.79, h, 7.039, 0.124, 0.3, 0.024)
    box(dark, 4.79, h, 7.05, 0.097, 0.269, 0.026)
    box('#41434a', 4.811, h, 7.065, 0.027, 0.2, 0.013)
  }
  box(black, 0, height / 2, -6.63, 9.84, height - 0.16, 0.13, 'metal')
  box(silver, 0, height - 0.04, -6.63, 9.91, 0.08, 0.18, 'metal')
  box(black, 0, 0.94, 6.27, 9.2, 1.71, 0.65)
  box(green, 0, 0.857, 5.847, 9.3, 1.413, 0.084)
  face('board', 0, 0.857, 5.8, 9.22, 1.413, back)
  box(steel, 0, 0.23, 4.2, 9.82, 0.09, 1.1, 'metal')
  if (!ai) {
    for (let i = 0; i < 4; i++) box(graphite, -3.4 + i * 2.25, 0.9, 6.22, 0.036, 1.5, 0.74, 'metal')
  } else {
    box(black, 0, 1.26, 6.71, 9, 1.1, 0.18)
    box(silver, 0, 1.62, 6.52, 9.6, 0.06, 0.58, 'metal')
    box(steel, 0, 1.61, -1, 9.8, 0.1, 11.1, 'metal')
    for (const h of [1.65, 3.75]) {
      for (const s of sides) box(edge, s * 5.02, h, 0, 0.018, 0.048, 13.4, 'metal')
    }
    for (const s of sides)
      for (const h of [2.1, 3.1, 4.2, 5.3]) {
        for (let j = 0; j < 7; j++) {
          cyl(steel, s * 5.012, h, -5.91 + j * 1.94, 0.063, 0.029, Z)
          cyl(graphite, s * 5.03, h, -5.91 + j * 1.94, 0.027, 0.005, Z)
        }
        box(steel, s * 5.01, h + 0.165, 1.83, 0.017, 0.054, 7, 'metal')
      }
    for (const h of [2.55, 4.68]) {
      for (const x of [-2.4, 2.4]) face('vent', x, h, -6.71, 4.55, 1.75, back)
    }
  }
  layer('case', [0, 0, 0], [0, 0, 0])

  // Drive carriers. The storage layout is schematic, independent of installed backplane.
  const rows = ai ? 2 : m.drives === 8 ? 2 : 4
  const cols = m.drives / rows
  const pitch = (ai ? 8.92 : 8.86) / cols,
    row = (ai ? 1.43 : 1.59) / rows
  for (let i = 0; i < m.drives; i++) {
    const x = ((i % cols) - (cols - 1) / 2) * pitch
    const h = 0.138 + row * (0.5 + Math.floor(i / cols))
    const w = pitch - 0.073
    box('#5b5e69', x, h, 6.39, w, row * 0.91, 1.003, 'metal', true)
    box('#24252b', x, h, 6.823, w, row * 0.96, 0.32, 'dark', true)
    box(black, x, h, 6.972, w - 0.032, row * 0.89, 0.088, 'metal', true)
    box(edge, x - 0.035, h, 7.01, w - 0.32, row * 0.77, 0.08, 'metal', true)
    box(dark, x - 0.032, h, 7.049, w - 0.4, row * 0.68, 0.045, 'dark', true)
    detail.carrier(x, h, w, row)
    box('#33353a', x - w * 0.45, h, 7.054, 0.15, row * 0.86, 0.139, 'metal', true)
    box('#2e3036', x + w * 0.433, h, 7.05, 0.244, row * 0.9, 0.16, 'satin', true)
    box(dark, x + w * 0.435, h, 7.136, 0.113, row * 0.705, 0.016, 'metal', true)
    box(i % 3 === 2 ? '#12afc7' : accent, x + w * 0.434, h + 0.058, 7.148, 0.059, 0.103, 0.013, 'lit')
    box(steel, x + w * 0.434, h - 0.068, 7.149, 0.039, 0.055, 0.013)

    for (const s of sides) {
      box('#757578', x, h + row * 0.455 * s, 7.015, w - 0.061, 0.016, 0.04, 'metal')
      box('#16171b', x, h + row * 0.325 * s, 7.089, w - 0.326, 0.056, 0.048, 'metal')
    }
    if (row > 0.5) {
      box('#0f1011', x + w * 0.434, h - 0.226, 7.153, 0.096, 0.081, 0.025, 'satin', true)
      face('drive', x - w * 0.245, h + 0.029, 7.13, 0.468, 0.185)
      box(black, x - w * 0.245, h + 0.03, 7.116, 0.485, 0.181, 0.024)
    }
    kit.finishModule()
  }
  layer('disk', [0, 0.48, 2.45], [-2.78, 0.72, 7.14])

  function fan(x: number, h: number, z: number, size: number) {
    const d = size * 0.8
    const f = z + d / 2
    detail.blower(x, h, f, size)
    box('#25272d', x, h, z, size, size, d, 'dark', true)
    box('#303136', x, h, f - 0.025, size * 0.96, size * 0.96, 0.099, 'metal', true)
    cyl(dark, x, h, f + 0.022, size * 0.452, 0.051, X, 'dark')
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9
      add('blade', 'satin', '#424950', [x, h, f + 0.052], [size, size, size], [0, 0, a])
    }
    for (const r of [0.19, 0.295, 0.39, 0.45]) {
      add('hoop', 'metal', '#656971', [x, h, f + 0.095], [r * size, r * size, 0.4])
    }
    for (const a of [0, Math.PI * 0.333, Math.PI * 0.667]) {
      box('#535862', x, h, f + 0.106, size * 0.89, 0.021, 0.022, 'metal', false, [0, 0, a])
    }
    cyl(black, x, h, f + 0.123, size * 0.155, 0.074, X, 'dark')
    cyl('#393c44', x, h, f + 0.169, size * 0.135, 0.016, X, 'satin')
    cyl('#21252c', x, h, f + 0.181, size * 0.118, 0.012, X, 'dark')
    for (const s of sides) {
      box(black, x + s * size * 0.394, h + size * 0.495, z, size * 0.14, 0.045, d * 0.68, 'satin', true)
      for (let i = -2; i <= 2; i++)
        box(edge, x + s * size * 0.394, h + size * 0.511, z + i * d * 0.125, size * 0.12, 0.028, 0.022)
    }
    for (const sx of sides)
      for (const sy of sides) {
        const px = x + sx * size * 0.401,
          py = h + sy * size * 0.401
        cyl('#aeb1b6', px, py, f + 0.05, 0.053, 0.058, X)
        cyl(black, px, py, f + 0.083, 0.027, 0.014, X)
      }
    box('#373941', x, h + size * 0.49, z, size * 0.68, 0.07, d * 0.97, 'metal', true)
    box('#14161b', x, h + size * 0.518, z, size * 0.5, 0.026, d * 0.93)
    box(tab, x, h + size * 0.549, z + d * 0.26, size * 0.252, 0.081, d * 0.68, 'satin', true)
    box(tab, x, h + size * 0.483, f + 0.08, size * 0.249, 0.17, 0.083, 'satin', true)
    for (let j = 0; j < 3; j++)
      box(tab, x, h + size * 0.549 + 0.045, f - 0.05 - j * 0.055, size * 0.2, 0.023, 0.018)
    box(steel, x, h + size * 0.49, z - d * 0.448, size * 0.96, 0.062, 0.143, 'metal')
    screw(x - size * 0.34, h + size * 0.517, z - d * 0.448, 0.043)
  }
  const perRow = dgx ? 4 : ai ? m.fans / 2 : m.fans
  const fanStep = (ai ? 8.95 : 9.28) / perRow
  for (let i = 0; i < m.fans; i++) {
    const x = ((i % perRow) - (perRow - 1) / 2) * fanStep
    const rowIndex = Math.floor(i / perRow)
    if (dgx) {
      const h = 2.286 + rowIndex * 1.35
      box('#2e323a', x, h, 6.22, fanStep - 0.032, 1.322, 0.97, 'satin', true)
      fan(x, h, 6.36, 1.18)
      for (const s of sides) {
        const cx = x + s * 0.849
        box(black, cx, h, 6.744, 0.424, 1.228, 0.152, 'dark', true)
        for (let j = -4; j <= 4; j++) box(edge, cx, h + j * 0.105, 6.833, 0.326, 0.038, 0.043, 'metal')
      }
      box(tab, x + 0.85, h + 0.263, 6.878, 0.185, 0.39, 0.059, 'satin', true)
    } else fan(x, ai ? 2.67 + rowIndex * 2 : 1.108, ai ? 6.02 : 3.403, fanStep - 0.065)
    kit.finishModule()
  }
  layer(
    'fan',
    [0, ai ? 1.3 : 2.48, ai ? 2.15 : 0.89],
    [(fanStep * (perRow - 1)) / 2, dgx ? 3.636 : ai ? 4.67 : 1.154, ai ? 6.94 : 4.163],
  )

  // Socket area and passives. Separate movable DIMMs from the soldered slots.
  box(green, 0, y + 0.232, -1.91, 9.45, 0.115, 9.14, 'satin')
  face('board', 0, y + 0.292, -1.91, 9.43, 9.12, TOP)
  if (ai) box(steel, 0, y + 0.153, -1.91, 9.63, 0.07, 9.24, 'metal')
  const processors = [-2.22, 2.22]
  const ramX: number[] = []
  for (const x of processors) {
    box(graphite, x, y + 0.318, 0.14, 2.13, 0.1, 2.83, 'dark')
    box(silver, x, y + 0.38, 0.14, 2.04, 0.07, 2.74, 'metal')
    box(dark, x, y + 0.434, 0.14, 1.95, 0.07, 2.61)
    box(dark, x, y + 0.479, 0.14, 1.54, 0.038, 1.95)
    detail.socket(x, y)
    for (const sign of sides) {
      for (let i = 0; i < m.dimms / 4; i++) {
        const px = x + sign * (1.132 + i * (0.995 / (m.dimms / 4)))
        ramX.push(px)
        box(i % 2 ? graphite : '#c4bda9', px, y + 0.395, 0.22, 0.101, 0.211, 3.75)
        box(dark, px, y + 0.503, 0.22, 0.052, 0.014, 3.58)
        for (const s of sides) {
          box(i % 2 ? '#383941' : '#d1cbbd', px, y + 0.514, 0.22 + s * 1.843, 0.109, 0.241, 0.142)
          box(i % 2 ? edge : '#ddd8cb', px, y + 0.655, 0.22 + s * 1.845, 0.1, 0.077, 0.146, 'satin', false, [
            s * 0.32,
            0,
            0,
          ])
          box(dark, px, y + 0.683, 0.22 + s * 1.807, 0.048, 0.012, 0.043)
        }
      }
    }
    for (let j = 0; j < 15; j++) {
      const cx = x + (j - 7) * 0.267
      for (const z of [-1.94, 2.31]) {
        box('#293439', cx, y + 0.394, z, 0.201, 0.19, 0.197, 'satin', true)
        box('#575960', cx, y + 0.493, z, 0.176, 0.012, 0.174, 'satin')
        for (const s of sides) box(steel, cx + s * 0.097, y + 0.345, z, 0.034, 0.087, 0.149, 'metal')
        cyl('#767982', cx, y + 0.47, z - 0.205, 0.074, 0.35)
        cyl('#d4d4d8', cx, y + 0.65, z - 0.205, 0.071, 0.016)
        box('#254592', cx, y + 0.664, z - 0.206, 0.087, 0.015, 0.038)
      }
    }
  }
  // Low profile surface-mount passives and solder pads between the risers and VRMs.
  for (const z of [-2.265, 2.495, -2.824]) {
    for (let col = -29; col <= 29; col++) {
      const x = col * 0.147
      if (Math.abs(x) > 3.27 && z !== -2.824) continue
      box('#ba9767', x, y + 0.321, z, 0.089, 0.049, 0.061, 'satin')
      for (const t of sides) box(silver, x + t * 0.048, y + 0.323, z, 0.023, 0.053, 0.068, 'metal')
    }
  }
  for (let i = 0; i < 62; i++) {
    const x = (((i * 71) % 61) / 61) * 8.86 - 4.45,
      z = -6.2 + (((i * 17) % 31) / 31) * 3.76
    box('#191d22', x, y + 0.338, z, 0.19 + (i % 3) * 0.08, 0.081, 0.293, 'dark')
    for (let j = 0; j < 5; j++) box(steel, x - 0.08 + j * 0.04, y + 0.333, z + 0.15, 0.02, 0.04, 0.048)
  }
  for (const x of [-4.53, 0, 4.53]) for (const z of [2.46, -2.33, -6.27]) screw(x, y + 0.313, z, 0.075)
  layer('board', [0, ai ? 1.15 : 1.46, 0], [0, y + 0.32, 2.36])

  for (const x of processors) {
    box(green, x, y + 0.537, 0.14, 1.78, 0.07, 2.29, 'satin')
    box(gold, x, y + 0.57, 0.14, 1.66, 0.057, 2.22, 'gold', true)
    box(silver, x, y + 0.634, 0.14, 1.53, 0.141, 2.08, 'metal', true)
    detail.packageEdge(x, y)
    face('chip', x, y + 0.711, 0.14, 1.1, 0.56, TOP, '#454856')
    kit.finishModule()
  }
  layer('cpu', [0, ai ? 2.37 : 3.21, 0], [-2.22, y + 0.711, 0.14])

  for (const x of processors) {
    detail.cooler(x, y)
    box(copper, x, y + 0.723, 0.14, 1.855, 0.081, 2.54, 'gold', true)
    box(silver, x, y + 0.8, 0.14, 1.98, 0.107, 2.79, 'metal', true)
    for (let i = 0; i < 33; i++) {
      const px = x + (i - 16) * 0.056
      const d = i < 5 || i > 27 ? 2.25 : i < 10 || i > 22 ? 2.49 : 2.77
      box('#464955', px, y + 1.357, 0.14, 0.024, 1.022, d, 'metal')
      box('#b9bbc3', px, y + 1.866, 0.14, 0.026, 0.022, d, 'metal')
      box('#bdbec2', px, y + 1.35, 0.14 + d * 0.5, 0.018, 1.04, 0.009, 'satin')
    }
    for (const z of [-0.74, 0.99]) {
      box(silver, x, y + 1.884, z, 1.859, 0.026, 0.074, 'metal')
      for (const sx of sides) {
        cyl(steel, x + sx * 0.78, y + 1.898, z, 0.069, 0.023)
        screw(x + sx * 0.78, y + 1.908, z, 0.044)
      }
    }
    for (const sx of sides)
      for (const sz of sides) {
        const ax = x + sx * 0.915,
          az = 0.14 + sz * 1.294
        cyl(copper, ax, y + 0.809, az, 0.079, 0.46)

        cyl(gold, ax, y + 0.911, az, 0.094, 0.052)
      }
    kit.finishModule()
  }
  layer('sink', [0, ai ? 3.61 : 5.61, -0.08], [-2.22, y + 1.88, 0.66])
  ramX.forEach((x, idx) => {
    box(idx % 2 ? '#d4d0bc' : '#a19265', x, y + 1.397, 0.22, 0.045, 0.024, 3.522, 'metal')
    detail.memory(x, y, idx)
    for (const sign of sides) box('#d0b361', x, y + 0.998, 0.22 + sign * 1.76, 0.046, 0.785, 0.023, 'metal')
    for (let i = 0; i < 9; i++) {
      const z = 0.22 + (i - 4) * 0.382
      box('#161a1b', x, y + 0.973, z, 0.089, 0.62, 0.306)
    }

    kit.finishModule()
  })
  layer('ram', [0, ai ? 2.78 : 3.96, 0.38], [-3.79, y + 1.417, 0.98])

  // Rear panel, power shelves and risers.
  const count = ai ? 6 : 2,
    spacing = ai ? 1.58 : 1.765
  for (let i = 0; i < count; i++) {
    const x = ai ? (i - 2.5) * spacing : dell ? (i === 0 ? -3.875 : 3.875) : 2.061 + i * spacing
    const h = ai ? 0.85 : 1.033,
      w = spacing - 0.056,
      z = -4.74
    box('#aaadb6', x, h, z, w, 1.349, 3.922, 'metal', true)
    box(edge, x, h, z + 1.966, w - 0.05, 1.24, 0.12, 'metal', true)
    face('vent', x, h, z + 2.029, w - 0.14, 1.126)
    box(graphite, x + w * 0.18, h - 0.15, z + 2.052, w * 0.428, 0.63, 0.128, 'metal', true)
    box(dark, x + w * 0.18, h - 0.15, z + 2.132, w * 0.348, 0.49, 0.046)
    box('#ff7406', x + w * 0.355, h + 0.46, z + 2.093, 0.179, 0.246, 0.21, 'satin', true)
    box(silver, x, h + 0.675, z, w - 0.03, 0.045, 3.681, 'metal')
    for (const s of sides) {
      box(steel, x + s * w * 0.436, h + 0.701, z, 0.034, 0.014, 3.54, 'metal')
      for (let j = 0; j < 6; j++) {
        const pz = z - 1.46 + j * 0.159
        box(edge, x + s * w * 0.185, h + 0.701, pz, w * 0.28, 0.013, 0.072)
        box(silver, x + s * w * 0.185, h + 0.717, pz - 0.021, w * 0.28, 0.03, 0.04, 'metal')
      }
    }
    face('sticker', x - 0.117, h + 0.702, z + 1.017, w * 0.72, 0.664, TOP)
    for (const s of sides) screw(x + s * w * 0.405, h + 0.707, z - 1.27)
    box(black, x, h, -6.738, w - 0.026, 1.244, 0.19, 'metal', true)
    detail.mesh(x, h, -6.866, w - 0.12, 1.1, true)
    for (const s of sides) {
      box(steel, x + s * w * 0.433, h, -6.98, 0.056, 0.89, 0.262, 'metal', true)
      cyl(steel, x + s * w * 0.433, h, -7.109, 0.039, 0.87, undefined, 'metal')
    }
    for (let j = 0; j < 5; j++) box('#8c5022', x + 0.518, h + 0.321 + j * 0.043, -6.997, 0.128, 0.012, 0.028)
    cyl(steel, x, h - 0.431, -7.109, 0.04, w * 0.868, Z)
    box(black, x, h - 0.431, -7.109, w * 0.566, 0.113, 0.108, 'satin', true)
    box('#343942', x - 0.18, h, -6.882, 0.696, 0.54, 0.17, 'satin', true)
    box(dark, x - 0.18, h, -6.966, 0.587, 0.436, 0.034, 'dark', true)
    for (const pin of [-1, 0, 1]) {
      box(silver, x - 0.18 + pin * 0.157, h + (pin === 0 ? 0.086 : -0.067), -6.999, 0.037, 0.096, 0.057, 'metal')
    }
    for (const s of sides) {
      box(steel, x + 0.013, h + s * 0.543, -6.86, w - 0.123, 0.045, 0.036, 'metal')
      cyl(steel, x + 0.5, h + s * 0.21, -6.871, 0.046, 0.061, X)
    }
    box('#f58113', x + 0.515, h + 0.406, -6.878, 0.179, 0.247, 0.222, 'satin', true)
    box(accent, x + 0.514, h - 0.35, -6.857, 0.043, 0.086, 0.016, 'lit')
    kit.finishModule()
  }
  layer(
    'psu',
    [ai ? 1.63 : dell ? 0 : 1.31, ai ? 0.13 : 2, dell ? -3.4 : -2.25],
    [ai ? 3.9 : dell ? 3.875 : 2.37, ai ? 1.55 : 1.752, -5.24],
  )

  const slots = ai
    ? [-4.35, -3.16, -1.97, -0.78, 1.62, 2.8, 3.99]
    : dell
      ? [-2.503, -1.309, 1.927]
      : [-4.12, -2.78, -1.51]
  for (const [i, x] of slots.entries()) {
    box('#16171c', x, y + 0.434, -4.49, 0.214, 0.263, 3.301)
    box('#12392c', x, y + 1.004, -4.686, 0.068, 1.094, 3.647, 'satin')
    box(gold, x, y + 1.531, -4.71, 0.084, 0.038, 3.64, 'gold')
    box(black, x + 0.109, y + 1.331, -4.83, 0.173, 0.189, 3.1, 'dark')
    for (let j = 0; j < 10; j++) box(graphite, x + 0.07, y + 0.863, -5.967 + j * 0.271, 0.096, 0.47, 0.205)
    box(i === 1 ? '#5b6367' : silver, x + 0.25, y + 1.587, -4.896, 0.678, 0.071, 3.395, 'metal')
    box(steel, x + 0.557, y + 1.455, -4.896, 0.052, 0.276, 3.39, 'metal')
    for (let j = 0; j < 9; j++) box(edge, x + 0.227, y + 1.627, -6.15 + j * 0.307, 0.31, 0.014, 0.061, 'metal')
    face('pcie', x + 0.209, y + 1.643, -3.423, 0.394, 0.218, TOP, '#343740')
    box('#24282e', x + 0.544, y + 1.629, -5.967, 0.17, 0.041, 0.676, 'satin', true)
    box(tab, x + 0.553, y + 1.668, -5.958, 0.136, 0.06, 0.398, 'satin', true)
    for (let j = 0; j < 18; j++) box(gold, x + 0.043, y + 0.592, -6.1 + j * 0.155, 0.022, 0.11, 0.071, 'gold')
    for (const z of [-6.36, -3.49]) screw(x + 0.408, y + 1.629, z, 0.043)
    box('#8b8e93', x + 0.165, y + 1.015, -6.742, 1.06, 1.423, 0.142, 'metal')
    for (const k of [-1, 0, 1]) {
      const cy = y + 1.015 + k * 0.401
      box(graphite, x + 0.165, cy, -6.82, 0.98, 0.364, 0.035, 'metal')
      detail.mesh(x + 0.112, cy, -6.866, 0.77, 0.3, true)
      cyl(silver, x + 0.558, cy, -6.845, 0.062, 0.027, X)
      box(graphite, x + 0.558, cy, -6.862, 0.082, 0.023, 0.013)
    }
    kit.finishModule()
  }
  layer('pcie', [dell ? 0 : -1.64, 3.186, -1.43], [slots[1] + 0.241, y + 1.648, -4.88])

  box(green, 0.41, y + 0.652, -4.836, 1.498, 0.142, 3.445)
  face('board', 0.41, y + 0.728, -4.836, 1.498, 3.445, TOP)
  for (let i = 0; i < 19; i++) box(steel, -0.051 + i * 0.054, y + 0.956, -4.638, 0.027, 0.456, 1.526, 'metal')
  box(steel, 0.411, y + 0.921, -6.741, 1.46, 1.377, 0.131, 'metal')
  for (const s of sides) {
    for (const cx of [-0.18, 1.005]) cyl(steel, cx, y + 0.918 + s * 0.547, -6.819, 0.058, 0.038, X)
  }
  for (const x of [0.062, 0.766]) {
    box(silver, x, y + 1.019, -6.28, 0.627, 0.552, 1.276, 'metal', true)
    box(dark, x, y + 1.023, -6.934, 0.497, 0.419, 0.076)
    for (let i = 0; i < 8; i++) box(gold, x - 0.18 + i * 0.051, y + 0.864, -6.981, 0.022, 0.109, 0.033, 'gold')
    box(accent, x + 0.197, y + 1.347, -6.824, 0.068, 0.058, 0.036, 'lit')
    box('#ffa432', x - 0.197, y + 1.347, -6.824, 0.071, 0.058, 0.036, 'lit')
  }
  if (dgx) {
    // Four dual-port cages on the upper tray, distinct from management I/O.
    for (const x of [-3.3, -1.15, 1.15, 3.3]) {
      box(green, x, 4.037, -5.92, 1.83, 0.114, 1.51)
      box(silver, x, 4.414, -6.344, 1.431, 0.703, 1.384, 'metal', true)
      box(dark, x, 4.414, -7.047, 1.263, 0.552, 0.07, 'metal', true)
      box('#272729', x, 4.414, -7.089, 1.156, 0.12, 0.029)
      for (let j = 0; j < 24; j++) box(gold, x - 0.526 + j * 0.046, 4.414, -7.106, 0.018, 0.082, 0.011, 'gold')
      for (const s of sides) box(accent, x + s * 0.441, 4.842, -7.015, 0.141, 0.058, 0.073, 'lit')
    }
  }
  layer('nic', [0.03, ai ? 3.83 : 4.53, -2.39], dgx ? [1.15, 4.41, -7.14] : [0.41, y + 1.13, -6.96])

  for (const s of sides) {
    for (let i = 0; i < 6; i++) {
      const h = y + 0.696 + i * 0.084
      wire(i === 3 || i === 4 ? '#de9e24' : '#19191e', 0.046, [
        [s * (4.05 + i * 0.08), y + 0.38, 2.57],
        [s * 4.59, h, 2.48],
        [s * 4.728, h, 2.11],
        [s * 4.776, h, -1.843],
        [s * 4.621, h + 0.16, -2.318],
        [s * 4.35, h + 0.182, -2.421],
        [s * (3.44 + i * 0.074), h + 0.089, -2.436],
        [s * (3.44 + i * 0.074), y + 0.466, -2.58],
      ])
    }
    for (const z of [1.8, -1.52]) box(black, s * 4.744, y + 0.919, z, 0.21, 0.615, 0.165, 'satin', true)
    box(graphite, s * 3.637, y + 0.456, -2.573, 0.746, 0.31, 0.329)
    box(black, s * 4.255, y + 0.42, 2.577, 0.774, 0.388, 0.306)
    for (let i = 0; i < 8; i++) {
      box(edge, s * (3.33 + i * 0.087), y + 0.608, -2.582, 0.041, 0.046, 0.276)
      box(steel, s * (3.97 + i * 0.081), y + 0.615, 2.603, 0.031, 0.031, 0.14)
    }
    for (const z of [1.8, -1.52]) {
      box(steel, s * 4.741, y + 1.242, z, 0.212, 0.035, 0.149, 'metal')
      screw(s * 4.741, y + 1.262, z, 0.047)
    }
    for (let j = 0; j < 3; j++) {
      wire('#222328', 0.059, [
        [s * (4.194 + j * 0.126), 0.64, 5.814],
        [s * 4.64, 0.5 + j * 0.095, 4.64],
        [s * 4.77, 0.59 + j * 0.105, 4.152],
        [s * 4.77, 0.59 + j * 0.105, 3.35],
        [s * 4.693, 0.53 + y + j * 0.125, 2.943],
        [s * (4.391 - j * 0.126), 0.381 + y, 2.67],
      ])
    }
  }
  layer('cable', [0, 2.062, 0], [4.784, y + 1.16, -1])

  if (ai) {
    box(steel, 0, 3.676, -0.8, 9.63, 0.075, 11.11, 'metal')
    box('#13463c', 0, 3.833, -0.797, 9.43, 0.195, 10.98)
    face('board', 0, 3.94, -0.797, 9.4, 10.97, TOP)
    for (const x of [-3.399, -1.133, 1.133, 3.399]) {
      box('#393b40', x, 4.043, -0.798, 1.764, 0.196, 1.656, 'metal', true)
      box('#171c24', x, 4.19, -0.798, 1.364, 0.169, 1.272, 'metal', true)
      for (let i = -7; i <= 7; i++) box('#666972', x + i * 0.089, 4.494, -0.798, 0.041, 0.473, 1.264, 'metal')
      for (const s of sides) screw(x + s * 0.762, 4.148, -0.798, 0.061)
    }
    layer('nv', [0, 5.47, -0.807], [1.133, 4.761, -0.798])

    const modules = [-3.399, -1.133, 1.133, 3.399].flatMap((x) => [-3.784, 2.184].map((z) => ({ x, z })))
    for (const { x, z } of modules) {
      box('#131d1b', x, 4.015, z, 2.098, 0.144, 3.853)
      face('board', x, 4.089, z, 2.042, 3.841, TOP, '#838589')
      box(gold, x, 4.127, z, 1.864, 0.067, 1.895, 'gold', true)
      box('#24232b', x, 4.165, z, 1.755, 0.042, 1.747, 'satin')
      box('#bbbec8', x, 4.206, z, 0.884, 0.07, 1.326, 'metal', true)
      face('sxm', x, 4.243, z, 0.636, 0.323, TOP, '#4d5360')
      for (const s of sides)
        for (const t of sides) {
          screw(x + s * 0.881, 4.292, z + t * 1.77, 0.052)
          for (let j = 0; j < 7; j++) {
            const pz = z + t * (0.22 + j * 0.112)
            box('#947850', x + s * 0.969, 4.122, pz, 0.074, 0.047, 0.064)
            box(steel, x + s * 0.969, 4.143, pz, 0.081, 0.021, 0.027, 'metal')
          }
        }
      for (const s of sides) {
        for (let j = 0; j < 3; j++) {
          box('#686879', x + s * 0.654, 4.198, z + (j - 1) * 0.481, 0.304, 0.067, 0.43, 'metal')
          box(gold, x + s * 0.769, 4.233, z + (j - 1) * 0.481, 0.021, 0.018, 0.217, 'gold')
        }
        for (let j = 0; j < 6; j++) {
          box('#282a30', x + (j - 2.5) * 0.308, 4.157, z + s * 1.223, 0.255, 0.124, 0.335, 'dark', true)
          box(steel, x + (j - 2.5) * 0.308, 4.156, z + s * 1.551, 0.207, 0.12, 0.155, 'metal')
        }
        for (const t of sides) cyl(gold, x + s * 0.881, 4.18, z + t * 1.77, 0.079, 0.215)
      }
      kit.finishModule()
    }
    layer('gpu', [0, 8.21, -1.4], [-1.133, 4.22, 2.184])
    for (const { x, z } of modules) {
      box(copper, x, 4.292, z, 1.931, 0.093, 3.296, 'gold', true)
      for (let i = -16; i <= 16; i++) {
        box('#343742', x + i * 0.055, 4.914, z, 0.024, 1.437, 3.29, 'metal')
        box('#cacbcf', x + i * 0.055, 5.625, z, 0.024, 0.023, 3.29, 'metal')
        box('#c9c9d4', x + i * 0.055, 4.914, z + 1.644, 0.017, 1.432, 0.015, 'metal')
      }
      for (const end of sides) {
        box(steel, x, 5.646, z + end * 1.352, 1.868, 0.035, 0.091, 'metal')
        for (const sign of sides) screw(x + sign * 0.792, 5.673, z + end * 1.352, 0.049)
      }
      box(graphite, x, 5.645, z, 1.898, 0.075, 0.866, 'metal', true)
      box(dgx ? '#a2e338' : '#e0b563', x - 0.798, 5.685, z, 0.091, 0.01, 0.721, 'lit')
      face('brand', x + 0.015, 5.686, z, 1.46, 0.589, TOP)
      kit.finishModule()
    }
    layer('gpuSink', [0, 10.68, -1.96], [-1.133, 5.74, 2.184])
  }
  return kit
}
