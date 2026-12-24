import { B, Pool, positions, mapping } from './pool.ts'

// Two allocators see the same six physical blocks. Each number is a token
// position in A, 'busy' belongs to another request, 'tail' is internal waste.
export function placement(length: number, paged: boolean) {
  const fits = length <= (paged ? mapping.length * B : B)
  const order = paged ? mapping : [1]
  return positions(6).map((index) => {
    const id = index + 1
    const logical = order.indexOf(id)
    return positions(B).map((offset) => {
      if (!mapping.includes(id)) return 'busy'
      if (!fits || logical < 0 || logical * B >= length) return 'free'
      const pos = logical * B + offset
      if (pos < length) return pos
      return paged ? 'tail' : 'free'
    })
  })
}

export function grow(n: number, ahead: number) {
  const pool = new Pool(5, false)
  pool.state.queue = [...mapping, 4, 2]
  const text = 'ABCDEFGHIJKLMNOP'
  // Prefill the first ten positions, then decode one new input per round.
  for (let i = 10; i <= n; i++) pool.schedule('A', text.slice(0, i), i > 10 ? ahead : 0)
  return pool.state
}

export function sharing(input: string) {
  const pool = new Pool(6)
  pool.state.queue = [...mapping, 4, 2, 6]
  pool.schedule('A', 'ABCDEFGHIJ')
  const hits = pool.lookup(input)
  pool.schedule('B', input)
  return { state: pool.state, hits }
}

export function lifecycle(step: number, reuse: boolean) {
  const pool = new Pool(3)

  pool.schedule('A', 'ABCDEFGHIJ')
  if (step >= 1) pool.release('A')
  if (step >= 2) pool.schedule('B', 'XYZ')
  if (step >= 3) pool.schedule('C', reuse ? 'ABCDK' : 'MN')
  return pool.state
}

export function slide(n: number, width: number) {
  const pool = new Pool(4, false)
  pool.schedule('A', 'ABCDEFGHIJKLMNOP'.slice(0, n))
  pool.slide('A', width)
  return pool.state
}
