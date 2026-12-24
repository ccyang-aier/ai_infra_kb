import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3 } from 'three'
import { createServer } from 'vite'
import { machines } from '../src/catalog.ts'

// Load the same TS modules as the application. Only texture painting needs a DOM.
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
})
after(() => vite.close())
const { buildServer } = await vite.ssrLoadModule('/src/scene/model.ts')

for (const machine of machines) {
  test(machine.model + ' frames a single module and restores all instances', (t) => {
    const context = new Proxy({}, { get: () => () => {} })
    globalThis.document = { createElement: () => ({ getContext: () => context }) }
    t.after(() => {
      delete globalThis.document
    })
    const model = buildServer(machine)
    t.after(() => model.dispose())
    const repeated = ['cpu', 'sink', 'ram', 'fan', 'disk', 'psu', 'pcie']
    if (machine.gpu) repeated.push('gpu', 'gpuSink')
    assert.deepEqual(
      model.layers
        .filter((l) => l.sampleBounds)
        .map((l) => l.id)
        .sort(),
      repeated.sort(),
    )
    for (const layer of model.layers) {
      const bounds = new Box3().setFromObject(layer.group)
      assert(!bounds.isEmpty() && [...bounds.min, ...bounds.max].every(Number.isFinite), layer.id)
      if (!layer.sampleBounds) continue
      assert(!layer.sampleBounds.isEmpty() && bounds.expandByScalar(0.001).containsBox(layer.sampleBounds))
      const counts = () => layer.group.children.map((mesh) => mesh.count)
      const full = counts()
      layer.showSample(true)
      const one = counts()
      assert(one.some((n) => n > 0) && one.some((n, i) => n < full[i]), layer.id)
      layer.showSample(false)
      assert.deepEqual(counts(), full, layer.id)
    }
  })
}
