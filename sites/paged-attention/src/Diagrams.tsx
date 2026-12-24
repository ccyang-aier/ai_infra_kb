import { useState } from 'react'
import { ArrowRight, Check, ChevronRight, Plus, X } from 'lucide-react'
import { B, mapping, address, positions, type State } from './pool'
import { placement, grow, sharing, lifecycle, slide } from './scenarios'
import { Options, Range } from './Figure'

export function Fragmentation() {
  const [length, change] = useState(10)
  return (
    <>
      <Range name="新请求 A" unit="个位置" min={1} max={14} value={length} onChange={change} />
      {[false, true].map((paged) => {
        const layout = placement(length, paged)
        const ok = layout.flat().includes(0)
        return (
          <div key={String(paged)} className="alloc">
            <div className="line">
              <b>{paged ? '分页分配' : '连续分配'}</b>
              <span className={ok ? 'success' : 'failure'}>
                {ok ? <Check /> : <X />}
                {ok ? '可以放入' : paged ? '总容量不足' : '没有足够长的空段'}
              </span>
            </div>
            <div className="banks">
              {layout.map((row, i) => (
                <div className="bank" key={i}>
                  {row.map((v, j) => (
                    <span key={j} className={typeof v === 'number' ? 'filled' : v}>
                      {typeof v === 'number' ? v : ''}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )
      })}
      <div className="legend">
        <span>
          <i className="busy" />
          其他请求
        </span>
        <span>
          <i className="free" />
          空闲
        </span>
        <span>
          <i className="filled" />
          请求 A
        </span>
        <span>
          <i className="tail" />
          块内余量
        </span>
      </div>
      <output>
        {length > 12
          ? '三段空位一共只有 12 格。分页能利用散落的空间，也不能突破总容量。'
          : length <= 4
            ? '一段就够了。连续分配能按实际长度取用，分页会为 A 取得完整的一块。'
            : '最长空段只有 4 格。分页用 ' +
              Math.ceil(length / B) +
              ' 块容纳 ' +
              length +
              ' 个位置，尾块还有 ' +
              (Math.ceil(length / B) * B - length) +
              ' 格留给 A 继续写。'}
      </output>
    </>
  )
}

export function AddressMap() {
  const [pos, pick] = useState(6)
  const { logical, block, offset, slot } = address(pos)
  return (
    <>
      <div className="line">
        点击位置，追踪它的 KV <b>位置 {pos}</b>
      </div>
      <div className="route">
        <div className="logical">
          {mapping.map((p, l) => (
            <div key={l} className={logical === l ? 'chosen' : ''}>
              <small>逻辑块 {l}</small>
              <div className="bank">
                {positions(4).map((j) => {
                  const n = l * 4 + j
                  return n < 10 ? (
                    <button key={j} aria-label={'位置 ' + n} aria-pressed={pos === n} onClick={() => pick(n)}>
                      {n}
                    </button>
                  ) : (
                    <span className="tail" key={j} />
                  )
                })}
              </div>
              <button className="entry" onClick={() => pick(l * 4)}>
                L{l} <ArrowRight /> P{p}
              </button>
            </div>
          ))}
        </div>
        <svg viewBox="0 0 600 80" width="100%" className="curves" aria-hidden="true">
          {mapping.map((p, l) => {
            const from = 100 + 200 * l,
              to = 100 * p - 50
            return (
              <g key={p} className={logical === l ? 'chosen' : ''}>
                <path
                  d={`M${from} 0 C${from} 48 ${to} 28 ${to} 74`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={logical === l ? 2.5 : 1.4}
                />
                <path fill="currentColor" d={`M${to - 5} 70 h10 l-5 9z`} />
              </g>
            )
          })}
        </svg>
        <div className="banks">
          {positions(6).map((i) => {
            const l = mapping.indexOf(i + 1)
            return (
              <div key={i} className={block === i + 1 ? 'chosen' : ''}>
                <small>P{i + 1}</small>
                <div className="bank">
                  {positions(4).map((j) => (
                    <span
                      className={
                        l < 0 ? 'busy' : l * 4 + j === pos ? 'hot' : l * 4 + j >= 10 ? 'tail' : 'filled'
                      }
                      key={j}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <output>
        {pos} ÷ 4 得 {logical} 余 {offset}。块表把 L{logical} 映射到 P{block}，写入槽位为{' '}
        <b>
          {block} × 4 + {offset} = {slot}
        </b>
        。
      </output>
    </>
  )
}

export function Growth() {
  const [n, set] = useState(12)
  const [ahead, reserve] = useState(0)
  const { rows, blocks } = grow(n, ahead * 2)
  const need = rows.A.table.length
  return (
    <>
      <div className="line">
        <span>解码时的预留空间</span>
        <Options label="前瞻" choices={['不预留', '预留 2 格']} value={ahead} onPick={reserve} />
      </div>
      <Range name="已写入" min={10} max={16} unit="格" value={n} onChange={set} />
      <div className="growth">
        {positions(5).map((l) => {
          const id = rows.A.table[l]
          return (
            <div key={l}>
              <small>{id ? 'P' + id : '未分配'}</small>
              <div className="bank">
                {positions(4).map((i) => (
                  <span
                    key={i}
                    className={!id ? 'free' : blocks[id].data[i] ? (l * 4 + i < 10 ? 'filled' : 'hot') : 'tail'}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="legend">
        <span>
          <i className="filled" />
          预填充
        </span>
        <span>
          <i className="hot" />
          解码写入
        </span>
        <span>
          <i className="tail" />
          块内余量
        </span>
      </div>
      <div className="line">
        <button className="action" disabled={n === 16} onClick={() => set(n + 1)}>
          <Plus />
          写入一格
        </button>
        <span>
          已取 {need} 块，剩 {need * 4 - n} 格
        </span>
      </div>
      <output>
        {n === 10
          ? '预填充刚结束，10 个位置占 3 块，末块还剩 2 格。'
          : n === 16
            ? '已写满 4 块。' + (ahead ? '第 5 块是为前瞻预留的。' : '再写一个位置就得申请第 5 块。')
            : '当前需要容纳 ' +
              n +
              ' 个已写位置' +
              (ahead ? '和 2 个前瞻位置' : '') +
              '。下一轮' +
              (grow(n + 1, ahead * 2).rows.A.table.length > need ? '需要多取一块。' : '可以沿用现有块表。')}
      </output>
    </>
  )
}

export function Prefix() {
  const [v, set] = useState(0)
  const input = ['ABCDEFGHXY', 'ABCDZFGHXY', 'ABCDEFGH'][v]
  const { state, hits } = sharing(input)
  return (
    <>
      <Options
        label="请求 B 的内容"
        choices={['共享前 8 格', '第 5 格分叉', '恰好 8 格']}
        value={v}
        onPick={set}
      />
      {Object.entries(state.rows).map(([key, row]) => (
        <div className="prefix" key={key}>
          <b>{key}</b>
          {row.table.map((id, i) => (
            <div key={i} className={hits.includes(id) ? 'chosen' : ''}>
              <div className="bank">
                {positions(4).map((j) => (
                  <span
                    key={j}
                    className={!row.text[i * 4 + j] ? 'tail' : hits.includes(id) ? 'filled' : 'busy'}
                  >
                    {row.text[i * 4 + j]}
                  </span>
                ))}
              </div>
              <small>
                P{id} · 引用 {state.blocks[id].refs}
              </small>
            </div>
          ))}
        </div>
      ))}
      <output>
        <b>
          B 复用 {hits.length * 4} 格，新算 {input.length - hits.length} 格。
        </b>{' '}
        {
          [
            '两个请求的前两项都指向 P3、P5，各自的后缀单独存放。',
            'E 换成 Z，第二块的前缀键随之改变。后面的 FGH 虽然相同，也要重新计算。',
            '必须留下最后一个位置取得预测分数，命中上限是 7 格。按 4 格对齐后，只能复用第一块。',
          ][v]
        }
      </output>
    </>
  )
}

export function Memory({ state }: { state: State }) {
  const { blocks, rows, queue } = state
  const [id, inspect] = useState(0)
  const selected = blocks[id]
  const owners = Object.entries(rows)
    .filter(([, r]) => r.table.includes(id))
    .map(([k]) => k)
  return (
    <>
      <div className="blocks">
        {blocks.slice(1).map((b) => (
          <button
            key={b.id}
            aria-label={'检查 P' + b.id}
            aria-pressed={b.id === id}
            onClick={() => inspect(id === b.id ? 0 : b.id)}
          >
            <b>P{b.id}</b>
            <span className="bank">
              {positions(4).map((j) => (
                <span key={j} className={b.refs ? (b.data[j] ? 'filled' : 'tail') : b.key ? 'kept' : 'free'}>
                  {b.data[j]}
                </span>
              ))}
            </span>
            <small>{b.refs ? '引用 ' + b.refs : b.key ? '空闲有缓存' : '空闲'}</small>
          </button>
        ))}
      </div>
      <div className="queue">
        <span>空闲队首</span>
        {queue.length
          ? queue.map((p) => (
              <span key={p}>
                <ChevronRight />
                <b className={blocks[p].key ? 'kept' : 'free'}>P{p}</b>
              </span>
            ))
          : '暂无空闲块'}
      </div>
      {id > 0 && (
        <div className="inspect" role="status">
          P{id}　{owners.length ? '持有者 ' + owners.join('、') : '可重新分配'}　·　
          {selected.key ? '缓存前缀为 ' + selected.key : '没有缓存键'}
        </div>
      )}
    </>
  )
}

export function Reclaim() {
  const [step, set] = useState(1)
  const [reuse, toggle] = useState(0)
  const state = lifecycle(step, !!reuse)
  return (
    <>
      <Options label="缓存事件" choices={['A 写入', 'A 结束', 'B 到达', 'C 到达']} value={step} onPick={set} />
      <Memory state={state} />
      <div className="line">
        <span>C 的前缀</span>
        <Options
          choices={['全新', '复用 ABCD']}
          label="C 的前缀"
          value={reuse}
          onPick={(v) => {
            toggle(v)
            set(3)
          }}
        />
      </div>
      <output>
        {
          [
            'A 占满了 3 块。P1、P2 都写满了，P3 只有 IJ，尚无可复用的完整前缀。',
            '先归还无键的 P3。两个带键的块按尾块在前的顺序排队，仍然能被命中。',
            'B 写入 XYZ，取走队首的 P3。下一个可重新分配的是 P2。',
            reuse
              ? 'C 命中 P1，先从队列摘出它，再取 P2 写 K，覆盖原来的 EFGH。'
              : 'C 的 MN 无法复用旧前缀。取出 P2 时移除旧键，P1 仍可命中。',
          ][step]
        }
      </output>
    </>
  )
}

export function Window() {
  const [n, set] = useState(7)
  const [v, pick] = useState(0)
  const w = v ? 6 : 4
  const start = Math.max(0, n - w + 1)
  const { rows } = slide(n, w)
  return (
    <>
      <div className="line">
        窗口宽度
        <Options choices={['4 格', '6 格']} value={v} onPick={pick} label="窗口宽度" />
      </div>
      <Range name="已处理" min={5} max={15} value={n} unit="格" onChange={set} />
      <div className="growth window">
        {positions(4).map((l) => (
          <div key={l}>
            <small>
              {rows.A.table[l] === 0 ? '空占位' : rows.A.table[l] ? 'P' + rows.A.table[l] : '待分配'}
            </small>
            <div className="bank">
              {positions(4).map((j) => {
                const i = 4 * l + j
                return (
                  <span
                    key={i}
                    className={
                      i === n
                        ? 'hot'
                        : i > n
                          ? 'free'
                          : i >= start
                            ? 'filled'
                            : rows.A.table[l]
                              ? 'busy'
                              : 'tail'
                    }
                  >
                    {i}
                  </span>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="legend">
        <span>
          <i className="hot" />
          下一查询
        </span>
        <span>
          <i className="filled" />
          可见历史
        </span>
        <span>
          <i className="busy" />
          仍需保留
        </span>
        <span>
          <i className="tail" />
          已回收
        </span>
      </div>
      <output>
        位置 {n} 的查询能看到 {start}～{n}。前 {start} 格在窗口外，可以释放 {Math.floor(start / 4)}{' '}
        个完整块，另有 {start % 4} 格仍和可见历史共用同一块。
      </output>
    </>
  )
}
