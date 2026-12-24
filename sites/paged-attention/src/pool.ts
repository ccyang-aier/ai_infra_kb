// Single cache group, CP=1. Each operation represents a completed scheduling round.
// Symbolic prefix keys retain the actual prefix to make equality visible in the UI.
export const B = 4
export const positions = (n: number) => Array.from({ length: n }, (_, i) => i)
export const mapping = [3, 5, 1]
export function address(pos: number, table = mapping) {
  const logical = Math.floor(pos / B)
  const offset = pos % B
  const block = table[logical]
  return { logical, offset, block, slot: block * B + offset }
}
export type Block = { id: number; refs: number; key: string; data: string }
export type Row = { text: string; table: number[]; state: string }
export type State = { blocks: Block[]; queue: number[]; rows: Record<string, Row> }

export class Pool {
  state: State
  caching: boolean
  constructor(count: number, caching = true) {
    this.caching = caching
    this.state = {
      blocks: positions(count + 1).map((id) => ({ id, refs: 0, key: '', data: '' })),
      queue: positions(count).map((i) => i + 1),
      rows: {},
    }
  }

  // FullAttentionManager, alignment == block size. A generator needs final logits.
  lookup(text: string) {
    const hits: number[] = []
    if (this.caching) {
      for (let end = B; end < text.length; end += B) {
        const hit = this.state.blocks.find((b) => b.key === text.slice(0, end))
        if (!hit) break
        hits.push(hit.id)
      }
    }
    return hits
  }

  schedule(name: string, text: string, lookahead = 0) {
    const { rows, queue, blocks } = this.state
    const prev = rows[name]
    const running = prev?.state === '运行'
    if (running && !text.startsWith(prev.text)) throw Error('Cannot rewrite a running prefix')
    const hits = running ? [] : this.lookup(text)
    const table = running ? prev.table : []
    const needed = Math.max(0, Math.ceil((text.length + lookahead) / B) - table.length - hits.length)
    const demand = needed + hits.filter((id) => !blocks[id].refs).length
    if (demand > queue.length) return false
    for (const id of hits) {
      if (blocks[id].refs++ === 0) queue.splice(queue.indexOf(id), 1)
      table.push(id)
    }
    for (const id of queue.splice(0, needed)) {
      Object.assign(blocks[id], { refs: 1, data: '', key: '' })
      table.push(id)
    }
    const start = running ? prev.text.length : hits.length * B
    for (let pos = start; pos < text.length; pos++) {
      const b = blocks[table[Math.floor(pos / B)]]
      if (!b.id || b.refs !== 1 || b.key) throw Error('Block is not writable')
      b.data += text[pos]
      if (this.caching && b.data.length === B) b.key = text.slice(0, pos + 1)
    }
    rows[name] = { text, table, state: '运行' }
    return true
  }

  private drop(ids: number[]) {
    const { blocks, queue } = this.state
    const first: number[] = []
    for (const id of ids.reverse()) {
      if (id && --blocks[id].refs === 0) {
        if (blocks[id].key) queue.push(id)
        else {
          blocks[id].data = ''
          first.push(id)
        }
      }
    }
    queue.unshift(...first)
  }

  release(name: string, preempt = false) {
    const row = this.state.rows[name]
    this.drop(row.table)
    row.table = []
    row.state = preempt ? '抢占待恢复' : '已结束'
  }

  slide(name: string, window: number) {
    const row = this.state.rows[name]
    const count = Math.max(0, Math.floor((row.text.length - window + 1) / B))
    this.drop(row.table.slice(0, count))
    row.table.fill(0, 0, count)
  }
}
