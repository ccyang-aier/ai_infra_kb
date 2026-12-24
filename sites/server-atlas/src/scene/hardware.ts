import { TOP, X, type assembly, type Point } from './assembly'

const sides = [-1, 1]
const steel = '#9ba3ae',
  alloy = '#ccd1d7',
  brass = '#c9964a',
  nylon = '#24282e',
  dark = '#10141a'
const back: Point = [0, Math.PI, 0]

export function hardware(kit: ReturnType<typeof assembly>) {
  const { add, box, cyl, face, screw } = kit
  function mesh(x: number, y: number, z: number, w: number, h: number, reverse = false) {
    const rows = Math.max(2, Math.round(h / 0.075))
    const r = h / (1.5 * rows + 0.5),
      stride = r * Math.sqrt(3)
    const count = Math.floor(w / stride)
    for (let i = 0; i < rows; i++) {
      const n = count - (i % 2)
      for (let j = 0; j < n; j++)
        add(
          'cell',
          'satin',
          '#505760',
          [x + (j - (n - 1) / 2) * stride, y + (i - (rows - 1) / 2) * 1.5 * r, z],
          [r, r, r],
          reverse ? back : undefined,
        )
    }
  }

  function carrier(x: number, h: number, w: number, row: number) {
    mesh(x - 0.04, h, 7.099, w - 0.46, row * 0.595)
    const top = h + row * 0.455
    box('#292e36', x, top, 6.392, w * 0.84, 0.018, 0.657, 'satin')
    face('ssd', x, top + 0.012, 6.39, Math.min(w * 0.6, 1.08), 0.48, TOP)
    for (const s of sides) {
      for (const z of [6.12, 6.65]) screw(x + s * w * 0.365, top + 0.012, z, 0.034)
      box(steel, x + s * w * 0.468, h, 6.38, 0.064, row * 0.68, 0.84, 'metal')
      for (const t of sides) cyl(steel, x - w * 0.45, h + t * row * 0.318, 7.131, 0.031, 0.018, X)
    }
    box('#1b1f26', x, h, 5.87, w * 0.63, row * 0.58, 0.078)
    for (let i = 0; i < 22; i++) box(brass, x + (i - 10.5) * w * 0.024, h, 5.826, 0.018, row * 0.27, 0.018, 'gold')
    for (let i = -1; i <= 1; i++) box('#636b75', x - w * 0.451, h + i * 0.041, 7.131, 0.093, 0.017, 0.025)
  }

  function blower(x: number, h: number, f: number, size: number) {
    cyl('#121518', x, h, f + 0.194, size * 0.096, 0.018, X, 'satin')
    add('hoop', 'metal', '#838c98', [x, h, f + 0.207], [size * 0.094, size * 0.094, 0.15])
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      cyl(steel, x + size * 0.072 * Math.cos(a), h + size * 0.072 * Math.sin(a), f + 0.207, 0.009, 0.008, X)
    }
    cyl(steel, x, h, f + 0.211, size * 0.038, 0.012, X)
    cyl(nylon, x, h, f + 0.221, size * 0.025, 0.012, X)
    for (const s of sides) {
      const cx = x + s * size * 0.473
      box(dark, cx, h, f + 0.04, 0.046, size * 0.65, 0.064, 'satin', true)
      for (let i = -3; i <= 3; i++) box('#565c63', cx, h + size * i * 0.079, f + 0.074, 0.035, 0.016, 0.014)
    }
    box('#1d242b', x + size * 0.272, h + size * 0.447, f + 0.042, 0.14, 0.069, 0.04)
    box('#46e8a0', x + size * 0.272, h + size * 0.447, f + 0.065, 0.076, 0.028, 0.012, 'lit')
    const deck = h + size * 0.518 + 0.016
    face('fan', x, deck, f - size * 0.652, size * 0.4, size * 0.124, TOP, '#d7dde0')
    box(alloy, x, deck, f - size * 0.535, 0.017, 0.006, 0.1)
    for (const s of sides)
      box(alloy, x + 0.026 * s, deck, f - size * 0.554, 0.015, 0.007, 0.079, 'satin', false, [0, s * 0.72, 0])
    box(nylon, x, h, f - size * 0.8 - 0.015, size * 0.86, size * 0.86, 0.055, 'satin', true)
    cyl(dark, x, h, f - size * 0.8 - 0.055, size * 0.403, 0.039, X)
    for (const r of [0.18, 0.28, 0.375])
      add('hoop', 'metal', steel, [x, h, f - size * 0.8 - 0.081], [r * size, r * size, 0.4])
    for (const a of [0, Math.PI / 2])
      box(steel, x, h, f - size * 0.8 - 0.09, size * 0.8, 0.027, 0.023, 'metal', false, [0, 0, a])
    cyl(nylon, x, h, f - size * 0.8 - 0.1, size * 0.149, 0.04, X)
  }

  function socket(x: number, y: number) {
    face('socket', x, y + 0.499, 0.14, 1.54, 1.95, TOP)
    for (const s of sides) {
      box(steel, x + s * 0.916, y + 0.48, 0.14, 0.09, 0.067, 2.47, 'metal')
      box(alloy, x, y + 0.465, 0.14 + s * 1.21, 1.8, 0.062, 0.1, 'metal')
      for (const t of sides) {
        const px = x + 0.916 * s,
          pz = 0.14 + t * 1.284
        cyl(steel, px, y + 0.458, pz, 0.097, 0.18)
        add('nut', 'gold', brass, [px, y + 0.552, pz], [0.077, 0.039, 0.077])
        cyl(dark, px, y + 0.574, pz, 0.04, 0.014)
      }
    }
    for (let i = -2; i <= 2; i++)
      for (let j = -5; j <= 5; j++) {
        box('#7e7664', x + i * 0.079, y + 0.51, 0.14 + j * 0.081, 0.051, 0.022, 0.035)
      }
  }

  function packageEdge(x: number, y: number) {
    for (const s of sides) {
      for (let i = -6; i <= 6; i++) {
        const z = 0.14 + i * 0.142
        box('#755934', x + s * 0.847, y + 0.587, z, 0.057, 0.038, 0.085, 'satin')
        for (const t of sides) box(alloy, x + s * 0.847, y + 0.592, z + t * 0.037, 0.058, 0.038, 0.018, 'metal')
      }
      for (const t of sides) cyl(brass, x + s * 0.841, y + 0.578, 0.14 + t * 1.064, 0.032, 0.02)
    }
    box('#4a5059', x - 0.498, y + 0.708, -0.621, 0.099, 0.006, 0.099, 'satin', false, [0, 0.785, 0])
    for (let i = 0; i < 3; i++)
      box('#767b83', x - 0.08, y + 0.709, 0.68 + i * 0.059, 0.7 - i * 0.099, 0.005, 0.016)
  }

  function cooler(x: number, y: number) {
    for (const s of sides) {
      for (const t of sides) {
        const px = x + s * 0.915,
          pz = 0.14 + t * 1.294
        cyl('#797d82', px, y + 1.098, pz, 0.043, 0.71)
        add('spring', 'metal', alloy, [px, y + 0.965, pz], [1, 1, 1])
        cyl(steel, px, y + 1.377, pz, 0.096, 0.056)
        add('nut', 'metal', alloy, [px, y + 1.43, pz], [0.092, 0.059, 0.092])
        cyl('#343841', px, y + 1.461, pz, 0.05, 0.01)
        for (let i = 0; i < 3; i++)
          box(dark, px, y + 1.47, pz, 0.118, 0.009, 0.028, 'dark', false, [0, (i * Math.PI) / 3, 0])
      }
      for (const z of [-0.5, 0.14, 0.78]) {
        cyl('#c98247', x + s * 0.925, y + 1.117, z, 0.085, 0.065, [0, 0, Math.PI / 2], 'gold')
        cyl('#db945d', x + s * 0.966, y + 1.117, z, 0.054, 0.024, [0, 0, Math.PI / 2], 'gold')
      }
    }
  }

  function memory(x: number, y: number, idx: number) {
    // Split the edge at the key so the notch stays open from both sides.
    box('#164837', x, y + 0.943, 0.22, 0.042, 0.89, 3.52, 'satin')
    for (const s of sides) {
      const rot: Point = [0, (s * Math.PI) / 2, 0]
      face('dramBoard', x + s * 0.022, y + 0.943, 0.22, 3.51, 0.89, rot)
      const cz = 0.22 + s * 0.897
      box('#164837', x, y + 0.419, cz, 0.042, 0.158, 1.726, 'satin')
      for (let i = 0; i < 72; i++) {
        const z = 0.22 + s * (0.05 + i * 0.023)
        box('#d9aa4e', x, y + 0.423, z, 0.049, 0.148, 0.018, 'gold')
      }
      for (let i = 0; i < 9; i++) {
        const z = 0.22 + (i - 4) * 0.382
        face('ram', x + s * 0.046, y + 0.97, z, 0.26, 0.38, rot, '#979fa4')
        box('#a59460', x + s * 0.026, y + 0.592, z, 0.016, 0.053, 0.078, 'metal')
        box(steel, x + s * 0.026, y + 1.334, z, 0.012, 0.031, 0.078)
      }
      if (idx % 4 === 0) face('dimm', x + s * 0.049, y + 0.973, 0.54, 1.21, 0.426, rot)
    }
  }
  return { mesh, carrier, blower, socket, packageEdge, cooler, memory }
}
