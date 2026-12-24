import { useState } from 'react'
import { positions } from './pool'
import { Options, Range } from './Figure'

export function Capacity() {
  const sizes = [4, 8, 16, 32]
  const [index, select] = useState(2)
  const [mib, setMib] = useState(512)
  const [tokens, setTokens] = useState(65)
  const size = sizes[index]
  const blockKiB = (2 * 8 * 128 * 2 * 32 * size) / 1024
  const total = Math.floor((mib * 1024) / blockKiB)
  const needed = Math.ceil(tokens / size)
  const unused = needed * size - tokens
  return (
    <>
      <div className="line">
        每块格数
        <Options choices={sizes.map(String)} label="每块格数" value={index} onPick={select} />
      </div>
      <Range name="KV 预算" unit="MiB" min={64} max={2048} step={64} value={mib} onChange={setMib} />
      <Range name="序列长度" unit="格" min={1} max={1024} value={tokens} onChange={setTokens} />
      <div>
        <div className="line">
          最后一块
          <span>
            已写 {size - unused} 格 · 未用 {unused} 格
          </span>
        </div>
        <div className="bank last" style={{ gridTemplateColumns: 'repeat(' + size + ',1fr)' }}>
          {positions(size).map((i) => (
            <span className={i < size - unused ? 'filled' : 'tail'} key={i} />
          ))}
        </div>
      </div>
      <output>
        每块跨层合计 {blockKiB} KiB，预算可建立 {total} 块，扣除占位块后可用 {total - 1} 块。每条请求需要{' '}
        {needed} 块，<b>最多同时容纳 {Math.floor((total - 1) / needed)} 条同长请求。</b>
      </output>
      <p>只估算单组 KV 容量，假设无填充、无共享、无额外预留。实际并发还受调度上限等因素约束。</p>
    </>
  )
}
export function CopyTail() {
  const [step, set] = useState(0)
  const names = ['部分命中', '重定向', '复制完成', '续写']
  const bodies = [
    '本实验单独假设支持 2 格对齐的细粒度命中。A 的 P1 已存 ABCD，B 的输入为 ABXY，只能命中 AB。B 暂时引用 P1。',
    '管理器取一块私有 P2，把 B 的表项改指 P2，登记待复制的块对。源保留命中引用，目标除请求引用外再临时加一份，防止复制完成前被回收。',
    'Worker 完成复制并释放两端的临时保护后，A 和 B 各持有一块。这里只画 B 的有效前缀，底层复制的字节范围依后端而定。',
    'B 把 XY 写进自己的偏移 2 和 3。A 仍能读到原先的 CD，两个请求的上下文互不影响。',
  ]
  return (
    <>
      <div className="choices">
        <div>
          {names.map((n, i) => (
            <button key={n} aria-pressed={i === step} onClick={() => set(i)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <output>A → P1　　 B → P{step === 0 ? 1 : 2}</output>
      {[
        ['ABCD', step < 2 ? 2 : 1],
        [['', '', 'AB', 'ABXY'][step], [0, 2, 1, 1][step]],
      ].map(([data, refs], i) => (
        <div key={i} className={'copy ' + (i ? 'dest' : 'origin')}>
          P{i + 1}
          <div className="bank">
            {positions(4).map((j) => (
              <span key={j} className={String(data)[j] ? 'filled' : 'free'}>
                {String(data)[j]}
              </span>
            ))}
          </div>
          引用 {refs}
        </div>
      ))}
      <p>{bodies[step]}</p>
      <button className="action" onClick={() => set((step + 1) % 4)}>
        {names[(step + 1) % 4]}
      </button>
    </>
  )
}

export function Hybrid() {
  const [available, set] = useState([true, true, false])
  const [full, setFull] = useState(3)
  const common = available.slice(0, full).lastIndexOf(true) + 1
  return (
    <>
      <p>
        一条 13 格的输入，最多复用前 12
        格。设全注意力组从头连续命中，滑窗组只需候选边界前的最后一个完整块。两组按 4 格对齐。
      </p>
      <Range
        name="全注意力连续命中"
        min={0}
        max={12}
        step={4}
        value={full * 4}
        unit="格"
        onChange={(v) => setFull(v / 4)}
      />
      <p>点选滑窗组仍保存的历史块，看看哪一个边界能同时满足两组。</p>
      <div className="choices">
        <div>
          {available.map((on, i) => (
            <button key={i} aria-pressed={on} onClick={() => set(available.map((v, j) => (i === j ? !v : v)))}>
              L{i} {on ? '在缓存' : '缺失'}
            </button>
          ))}
        </div>
      </div>
      <output>
        共同命中 {common * 4} 格　·　需要计算 {13 - common * 4} 格
      </output>
      <p>
        {common
          ? '从全注意力上限向前找，最远可用边界对应滑窗组 L' + (common - 1) + '。'
          : '两组没有共同可用的正长度边界，从头进行预填充。'}
        全注意力组必须保有整个前缀，滑窗组允许更早的块已经释放。更多组的情况可能需要多次缩短候选并复查。
      </p>
    </>
  )
}
