import { B, mapping, positions } from '../pool.ts'

export const lengths = [6, 8, 10, 12]
export const names = [
  '立体积木',
  '手绘白板',
  '深色监视器',
  '极简对照',
  '动态连线',
  '论文原理图',
  '双栏对照',
  '时间切片',
  '轴测图解',
]
export const two = (n: number) => String(n).padStart(2, '0')

export function story(n: number) {
  const count = Math.ceil(n / B)
  const order = mapping.slice(0, count)
  const pages = positions(6).map((i) => i + 1)
  const steps = [
    [
      '请求到达',
      '显存还剩 12 格，为什么放不下 ' + n + ' 格？',
      '每格存一个 Token 的 KV。P2、P4、P6 被其他请求占用，空位分散在 P1、P3、P5。',
    ],
    [
      '连续分配',
      '最长空段只有 4 格',
      '试着找一段连续的 ' + n + ' 格。三个空段都太短了，即使总量足够，连续分配也会失败。',
    ],
    [
      '拆成块',
      '把请求 A 拆成 ' + count + ' 个逻辑块',
      '每 4 个位置一组，按文本顺序编号。' +
        n +
        ' ÷ 4 ' +
        (n % B ? '向上取整' : '正好') +
        '得到 ' +
        count +
        ' 块。接下来按空闲队列的顺序取块。',
    ],
    ...order.map((id, i) => [
      '写入 P' + id,
      '把位置 ' + i * B + '～' + (Math.min(n, (i + 1) * B) - 1) + ' 写入 P' + id,
      '从空闲队首取出 P' +
        id +
        '，让 L' +
        i +
        ' 指向它。' +
        (i === count - 1 && n % B
          ? '末块剩下的 ' + (B - (n % B)) + ' 格由 A 保留，后续可以接着写。'
          : '块表现在是 [' + order.slice(0, i + 1).join(', ') + ']。'),
    ]),
    [
      '按序读取',
      '沿着块表，读回完整的 ' + n + ' 个位置',
      '按 ' +
        order.map((id) => 'P' + id).join(' → ') +
        ' 读取有效的 KV，就能还原位置 0～' +
        (n - 1) +
        ' 的顺序。' +
        (n % B ? '最后一块的空格不参与计算。' : '这次所有分配的块都刚好写满。'),
    ],
  ]
  return { n, count, order, pages, steps }
}
export function frame(n: number, step: number, reading = -1) {
  const s = story(n)
  const assigned = Math.min(s.count, Math.max(0, step - 2))
  const final = step === s.steps.length - 1
  const focus = assigned > 0 && !final ? assigned - 1 : -1
  const table = s.order.slice(0, assigned)
  const queue = mapping.slice(assigned)
  const page = (id: number) => {
    const l = table.indexOf(id)
    const busy = !mapping.includes(id)
    const cells = positions(B).map((j) => (busy ? 'busy' : l < 0 ? 'free' : l * B + j < n ? l * B + j : 'tail'))
    return { id, l, busy, cells }
  }
  return {
    ...s,
    step,
    assigned,
    table,
    queue,
    focus,
    final,
    reading: final ? reading : -1,
    page,
    split: step >= 2,
    failed: step === 1,
    used: Math.min(n, assigned * B),
  }
}
export type Frame = ReturnType<typeof frame>
export const ink = ['#4169ec', '#059c7a', '#e27827']
export const pastel = ['#c8daff', '#99efd8', '#ffd2a5']
