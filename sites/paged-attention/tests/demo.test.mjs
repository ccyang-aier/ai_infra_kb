import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, story, lengths } from '../src/demo/story.ts'
import { placement } from '../src/scenarios.ts'
import { B, mapping, positions } from '../src/pool.ts'

for (const length of lengths) {
  test('demo writes and reads ' + length + ' positions in the same order as the article', () => {
    const storySteps = story(length).steps
    const last = storySteps.length - 1
    assert.equal(last, Math.ceil(length / B) + 3)
    for (const step of positions(last + 1)) {
      const state = frame(length, step)
      const written = state.table.flatMap((p) => state.page(p).cells).filter((v) => typeof v === 'number')
      assert.deepEqual([...state.table, ...state.queue], mapping)
      assert.deepEqual(written, positions(state.used))
      assert.equal(state.used, Math.max(0, Math.min(length, (step - 2) * B)))
      if (step < 3) assert.equal(state.table.length, 0)
      if (step === last)
        assert.deepEqual(
          state.pages.map((p) => state.page(p).cells),
          placement(length, true),
        )
    }
  })
}
