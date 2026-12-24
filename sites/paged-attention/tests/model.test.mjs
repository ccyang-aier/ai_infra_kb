import assert from 'node:assert/strict'
import test from 'node:test'
import { Pool, address } from '../src/pool.ts'
import { placement, grow, sharing, lifecycle, slide } from '../src/scenarios.ts'

test('slot_mapping crosses the physical boundary in logical order', () => {
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => address(i).slot),
    [12, 13, 14, 15, 20, 21, 22, 23, 4, 5],
  )
})

test('a zero-reference hit must be included in admission, failure is atomic', () => {
  const pool = new Pool(2)
  pool.schedule('A', 'ABCDEFGH')
  pool.release('A')
  assert.deepEqual(pool.lookup('ABCDEFGH'), [1])
  assert.deepEqual(pool.lookup('ABCDEFGHX'), [1, 2])
  const before = structuredClone(pool.state)
  assert.equal(pool.schedule('B', 'ABCDEFGHX'), false)
  assert.deepEqual(pool.state, before)
  assert.equal(pool.schedule('B', 'ABCDX'), true)
  assert.equal(pool.state.blocks[2].key, '')
})

test('reverse release, reference counting, LRU and touch', () => {
  const p = new Pool(4)
  p.schedule('A', 'ABCDEFGHI')
  p.schedule('B', 'ABCDX')
  assert.equal(p.state.blocks[1].refs, 2)
  p.release('A')
  assert.deepEqual(p.state.queue, [3, 2])
  p.release('B')
  assert.deepEqual(p.state.queue, [4, 3, 2, 1])
  p.schedule('C', 'ABCDEFGHY')
  assert.deepEqual(p.state.rows.C.table, [1, 2, 4])
  assert.deepEqual(p.state.queue, [3])
})
test('fragmentation, allocation and address examples use the same layout', () => {
  for (let n = 1; n <= 14; n++) {
    for (const paged of [false, true]) {
      const slots = placement(n, paged).flat()
      const written = slots.filter((x) => typeof x === 'number')
      assert.equal(written.length, n <= (paged ? 12 : 4) ? n : 0)
      if (paged) for (const pos of written) assert.equal(slots[address(pos).slot - 4], pos)
    }
  }
  assert.deepEqual(grow(10, 0).rows.A.table, [3, 5, 1])
  assert.equal(grow(12, 0).rows.A.table.length, 3)
  assert.equal(grow(11, 2).rows.A.table.length, 4)
  assert.equal(grow(11, 2).blocks[4].data, '')
})

test('APC, eviction and whole-block sliding boundaries', () => {
  assert.deepEqual(sharing('ABCDEFGHXY').hits, [3, 5])
  assert.deepEqual(sharing('ABCDZFGHXY').hits, [3])
  assert.deepEqual(sharing('ABCDEFGH').hits, [3])
  assert.deepEqual(lifecycle(1, false).queue, [3, 2, 1])
  assert.deepEqual(lifecycle(3, false).queue, [1])
  assert.deepEqual(lifecycle(3, true).rows.C.table, [1, 2])
  assert.deepEqual(slide(7, 4).rows.A.table, [0, 2])
  assert.deepEqual(slide(7, 6).rows.A.table, [1, 2])
})

test('free blocks and references stay consistent in every example', () => {
  const states = []
  for (let n = 10; n <= 16; n++) states.push(grow(n, 0), grow(n, 2))
  for (let n = 5; n <= 15; n++) states.push(slide(n, 4), slide(n, 6))
  for (let n = 0; n < 4; n++) states.push(lifecycle(n, false), lifecycle(n, true))
  for (const text of ['ABCDEFGHXY', 'ABCDZFGHXY', 'ABCDEFGH']) states.push(sharing(text).state)
  for (const { blocks, queue, rows } of states) {
    assert.equal(new Set(queue).size, queue.length)
    assert.ok(!queue.includes(0))
    for (const b of blocks.slice(1)) {
      const owners = Object.values(rows).filter((row) => row.table.includes(b.id))
      assert.equal(b.refs, owners.length)
      assert.equal(queue.includes(b.id), b.refs === 0)
      if (b.key) assert.equal(b.data, b.key.slice(-4))
      for (const row of owners) {
        const start = 4 * row.table.indexOf(b.id)
        assert.equal(b.data, row.text.slice(start, start + 4))
      }
    }
  }
})

test('one full pool can admit a tail write but block a crossing until preemption', () => {
  const p = new Pool(4)
  for (const [name, text] of Object.entries({ A: 'ABCDEF', B: 'ABCDXY', C: 'JKLM' }))
    assert.ok(p.schedule(name, text))
  assert.equal(p.state.queue.length, 0)
  assert.equal(p.schedule('A', 'ABCDEF6'), true)
  assert.equal(p.schedule('C', 'JKLM4'), false)
  p.release('B', true)
  assert.equal(p.schedule('C', 'JKLM4'), true)
  assert.equal(p.schedule('B', 'ABCDXY'), false)
  p.release('C')
  assert.ok(p.schedule('B', 'ABCDXY'))
})
