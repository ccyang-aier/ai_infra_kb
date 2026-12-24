import { test } from 'node:test'
import assert from 'node:assert/strict'
import { machines, partsOf, subtitles, titles, lesson, channelCount, gpuSize, linkOf } from '../src/catalog.ts'

test('Each profile has a distinct key and vendor documentation', () => {
  assert.equal(new Set(machines.map((m) => m.id)).size, machines.length)
  for (const machine of machines) {
    assert.equal(new URL(machine.source).protocol, 'https:')
    assert.ok(machine.note)
  }
})

for (const machine of machines) {
  test(machine.model + ' offers complete, reachable lessons with topology-compatible configurations', () => {
    const parts = partsOf(machine)
    assert.equal(new Set(parts).size, parts.length)
    assert.equal(parts.includes('gpu'), !!machine.gpu)
    assert.equal(parts.includes('nv'), !!machine.gpu)
    assert.equal(machine.dimms % (channelCount(machine) * 2), 0)
    assert.equal(machine.fans % (machine.gpu ? 2 : 1), 0)
    assert.equal(machine.drives % 2, 0)
    for (const part of parts) {
      const item = lesson(machine, part)
      assert.ok(titles[part] && subtitles(machine)[part])
      assert.ok(item.intro && item.principle.every(Boolean) && item.observe && item.keywords)
      assert.ok(item.specs.every(([label, value]) => label && value && !value.includes('undefined')))
      assert.ok(item.related.every((other) => other !== part && parts.includes(other)))
    }
    assert.ok(lesson(machine, 'cpu').principle[1].includes(linkOf(machine)))
    if (machine.gpu) {
      const total = (gpuSize(machine) * 8).toLocaleString('en-US')
      assert.ok(lesson(machine, 'gpu').specs.some(([, value]) => value === total + ' GB'))
    }
  })
}
