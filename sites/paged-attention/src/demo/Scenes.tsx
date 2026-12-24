import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, CircleX, Cpu, Terminal } from 'lucide-react'
import { B, positions } from '../pool'
import { ink, pastel, two, type Frame } from './story'
import type { CSSProperties } from 'react'
import { Figure, Comparison, Snapshots, Axonometric } from './Plates'

type SceneProps = { f: Frame; small: boolean }
const paint = (i: number) => (i < 0 ? '#667589' : ink[i])
const fill = (i: number) => (i < 0 ? '#d5dbe3' : pastel[i])
const move = (x: number, y: number) => ({ '--dx': x + 'px', '--dy': y + 'px' }) as CSSProperties
const center = (width: number, count: number, index: number) => (width * (index + 0.5)) / count
const cells = positions(B)
const nudge = (j: number) => [0, -1, 2, -2, 1, 1][j % 6]

// Shallow extruded keys: the top face, bevel and contact shadow move as one unit.
function Keycap({
  x,
  y,
  w,
  h,
  label,
  color,
  code,
  cap = false,
}: {
  x: number
  y: number
  w: number
  h: number
  label: string
  color: number
  code: string
  cap?: boolean
}) {
  const r = Math.min(w / 4, 9)
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x={-w / 2 + 1}
        y={-h / 2 + 11}
        width={w}
        height={h}
        rx={r}
        fill="#283762"
        opacity=".14"
        filter={'url(#' + code + 'blur)'}
      />
      <rect
        x={-w / 2}
        y={-h / 2 + 2}
        width={w}
        height={h + 7}
        rx={r}
        fill={color < 0 ? '#95a3bc' : ink[color]}
        stroke={color < 0 ? '#8996b2' : ink[color]}
      />
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={r}
        fill={'url(#' + code + 'key' + (color + 1) + ')'}
        stroke={color < 0 ? '#bdc7d9' : ink[color]}
        strokeOpacity=".65"
      />
      <path d={`M${-w / 2 + 5} ${-h / 2 + 3}h${w - 10}`} stroke="white" opacity=".75" strokeWidth="2" />
      {cap ? (
        <path d="M-6 1h12" stroke="#8995ab" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <text y="1" fontWeight="690" fill={color < 0 ? '#4d5c74' : ['#20489c', '#005f4b', '#934210'][color]}>
          {label}
        </text>
      )}
    </g>
  )
}

function Bricks({ f, small }: SceneProps) {
  const code = 'brick' + useId().replace(/[^a-z0-9]/gi, '')
  const w = small ? 540 : 1000
  const height = small ? 505 : 380
  const pitch = small ? 34 : 51
  const cols = small ? 2 : 3
  const keyW = pitch - 4
  const firstY = small ? 83 : 81
  const rowY = (id: number) => (small ? 242 : 230) + Math.floor((id - 1) / cols) * (small ? 93 : 88)
  const bx = (id: number) => center(w, cols, (id - 1) % cols) + (small ? 20 : 21)
  const tx = (i: number) => center(w, f.count, i)
  const sx = (l: number, j: number) =>
    f.split
      ? tx(l) + (j - (Math.min(4, f.n - 4 * l) - 1) / 2) * pitch
      : w / 2 + (l * 4 + j - (f.n - 1) / 2) * pitch
  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      className="graphic brick"
      fontSize={small ? 19 : 20}
      role="img"
      aria-label="请求中的每个位置对应一枚积木，分组后填入显存槽位"
    >
      <defs>
        <filter id={code + 'blur'} x="-50%" y="-50%" width="200%" height="220%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        {[-1, 0, 1, 2].map((i) => (
          <linearGradient id={code + 'key' + (i + 1)} key={i} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={i < 0 ? '#f4f6fa' : ['#e5eeff', '#d7fff4', '#ffebd9'][i]} />
            <stop offset="1" stopColor={fill(i)} />
          </linearGradient>
        ))}
      </defs>
      <g fill="#465371" fontSize={small ? 19 : 16} fontWeight="620">
        <text x="22" y="27" textAnchor="start">
          请求 A
        </text>
        <text x={w - 22} y="27" textAnchor="end">
          {f.n} 个位置
        </text>
        <path d={`M22 148H${w - 22}`} stroke="#cdd5e6" strokeDasharray="4 5" />
        <text x="22" y="176" textAnchor="start">
          GPU 显存
        </text>
        <text x={w - 22} y="176" textAnchor="end" fill={f.failed ? '#c44535' : '#586b91'}>
          {f.failed
            ? '每段最多 4 格'
            : f.queue.length
              ? '空闲队列　' + f.queue.map((p) => 'P' + p).join(' → ')
              : '空闲队列已空'}
        </text>
      </g>
      {f.pages.map((id) => {
        const { l, busy, cells: values } = f.page(id)
        const x = bx(id),
          y = rowY(id),
          hot = (f.failed && !busy) || (l >= 0 && f.focus === l)
        return (
          <g key={id}>
            <text
              x={x - pitch * 2 - 30}
              y={y + 4}
              fontSize={small ? 18 : 17}
              fontWeight="650"
              fill={l >= 0 ? ink[l] : '#65728b'}
            >
              P{id}
            </text>
            <rect
              x={x - pitch * 2 - 6}
              y={y - 29}
              width={pitch * 4 + 12}
              height="68"
              rx="13"
              stroke={hot ? (f.failed ? '#d95b51' : ink[l]) : '#c3cbdd'}
              strokeWidth={hot ? 2.5 : 1.2}
              strokeDasharray={f.failed && !busy ? '5 3' : ''}
              fill="#dce3f1"
            />
            {values.map((v, j) => {
              const cx = x + (j - 1.5) * pitch
              return (
                <g key={j}>
                  <rect
                    x={cx - keyW / 2}
                    y={y - 20}
                    width={keyW}
                    height="48"
                    rx="7"
                    fill={v === 'tail' ? '#fff3e2' : '#f7faff'}
                    stroke="#bcc8dd"
                    strokeDasharray="4 3"
                  />
                  {v === 'busy' && <Keycap x={cx} y={y} code={code} w={keyW} h={42} label="" color={-1} cap />}
                  {typeof v === 'number' && (
                    <g
                      className={f.focus === l ? 'landing' : f.final ? 'readBack' : ''}
                      style={{
                        ...move(sx(l, j) - cx, firstY - y),
                        animationDelay: (f.final ? l * 0.48 : j * 0.06) + 's',
                      }}
                    >
                      <Keycap x={cx} y={y} code={code} w={keyW} h={42} label={String(v)} color={l} />
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
      {f.order.map((id, l) => (
        <g key={l}>
          {cells.map((j) =>
            l * 4 + j < f.n ? (
              <g key={j} className="splitMove" style={{ transform: 'translateX(' + sx(l, j) + 'px)' }}>
                <Keycap
                  x={0}
                  y={firstY}
                  w={keyW}
                  h={small ? 43 : 46}
                  code={code}
                  color={f.split ? l : 0}
                  label={String(4 * l + j)}
                />
              </g>
            ) : null,
          )}
          {f.split && (
            <text x={tx(l)} y={firstY + 48} fontWeight="680" fill={ink[l]} fontSize={small ? 18 : 16}>
              L{l}
              {l < f.assigned ? ' → P' + id : ''}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

function Whiteboard({ f, small }: SceneProps) {
  const w = small ? 540 : 1000,
    h = small ? 440 : 380
  const logical = (i: number) => center(w, f.count, i)
  const phy = (i: number) => center(w, 6, i - 1)
  const a = small ? 34 : 51,
    b = small ? 20 : 35
  const bottom = small ? 325 : 283
  const arrow = useId().replace(/[^a-z0-9]/gi, '') + 'tip'
  const handBox = (x: number, y: number, d: number, c: string, bg: string, i: number) => {
    const k = nudge(i)
    return (
      <path
        d={`M${x} ${y}q${d / 2} ${k} ${d} 0 l${k * 0.45} 40 q${-d / 2} ${k} ${-d} 0 z`}
        stroke={c}
        fill={bg}
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    )
  }
  return (
    <svg
      className="graphic sketch"
      viewBox={`0 0 ${w} ${h}`}
      fontSize={small ? 21 : 22}
      aria-label="手绘示意图，按颜色追踪逻辑块与物理块的对应关系"
      role="img"
    >
      <defs>
        {ink.map((c, i) => (
          <marker key={i} id={arrow + i} markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto">
            <path
              d="M1 1L7 4L1 7"
              fill="none"
              stroke={c}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </marker>
        ))}
      </defs>
      <text x="23" y="30" textAnchor="start">
        请求 A · {f.n} 格
      </text>
      <path d="M21 47q60 -7 129 -3" fill="none" stroke="#eca13c" strokeWidth="3" strokeLinecap="round" />
      <text x={w - 20} y="31" textAnchor="end" fill="#69736d" fontSize="19">
        每块放 4 格
      </text>
      {positions(f.n).map((i) => {
        const l = Math.floor(i / 4)
        const x = f.split
          ? logical(l) + a * ((i % 4) - Math.min(4, f.n - 4 * l) / 2)
          : w / 2 + (i - f.n / 2) * a
        return (
          <g key={i} style={{ transform: 'translateX(' + x + 'px)' }} className="splitMove">
            {handBox(0, 72, a, '#37403f', f.split ? fill(l) : '#cde5ff', i)}
            <text x={a / 2} y={93 + nudge(i)}>
              {i}
            </text>
          </g>
        )
      })}
      {f.split &&
        f.order.map((p, l) => (
          <text x={logical(l)} y="137" key={p} fontSize="20" fill={paint(l)}>
            L{l}
          </text>
        ))}
      {!f.assigned ? (
        <g transform={`translate(${w / 2},${bottom - 93}) rotate(-2)`}>
          <path d="M-155 9Q-20 4 160 10" fill="none" stroke="#ffdf75" strokeWidth="17" opacity=".64" />
          <text fill="#293641" fontSize={small ? 23 : 26}>
            {f.failed
              ? '三段各 4 格，无法连成一段'
              : f.split
                ? '分开存，按顺序读！'
                : '还剩 12 格，能直接放进去吗？'}
          </text>
        </g>
      ) : (
        f.table.map((id, l) => {
          const x = logical(l),
            end = phy(id)
          return (
            <path
              key={id}
              className={f.focus === l ? 'trace' : ''}
              d={`M${x} 154 C${x + 12} ${bottom - 72},${end - 10} 175,${end} ${bottom - 39}`}
              strokeWidth="2.7"
              fill="none"
              stroke={ink[l]}
              markerEnd={'url(#' + arrow + l + ')'}
            />
          )
        })
      )}
      {f.pages.map((id) => {
        const { l, busy, cells: values } = f.page(id)
        const x = phy(id)
        return (
          <g key={id}>
            <text x={x} y={bottom - 17} fill={l >= 0 ? ink[l] : '#41443e'}>
              P{id}
            </text>
            {values.map((v, j) => (
              <g key={j}>
                {handBox(
                  x + b * (j - 2),
                  bottom,
                  b,
                  '#39423b',
                  typeof v === 'number'
                    ? fill(l)
                    : v === 'busy'
                      ? '#e0e0db'
                      : v === 'tail'
                        ? '#ffecd5'
                        : '#fff',
                  id + j,
                )}
                {v === 'busy' ? (
                  <path
                    d={`M${x + b * (j - 2) + 3} ${bottom + 34}l${b - 6} -28`}
                    stroke="#a9aba5"
                    strokeWidth="1.5"
                  />
                ) : (
                  <text x={x + b * (j - 1.5)} y={bottom + 21} fontSize={small ? 17 : 21}>
                    {typeof v === 'number' ? v : ''}
                  </text>
                )}
              </g>
            ))}
            {f.failed && !busy && (
              <ellipse
                cx={x}
                cy={bottom + 21}
                rx={b * 2 + 5}
                ry="30"
                transform={`rotate(-4 ${x} ${bottom + 20})`}
                fill="none"
                stroke="#d35a40"
                strokeWidth="2.3"
                className="trace"
              />
            )}
          </g>
        )
      })}
      <text x={w / 2} y={bottom + 79} fontSize={small ? 19 : 21} fill="#40697c">
        {f.table.length ? '块表　[ ' + f.table.join('，') + ' ]' : '斜线表示其他请求已经占用的格子'}
      </text>
    </svg>
  )
}

function Console({ f }: SceneProps) {
  return (
    <div className="monitor">
      <div className="monTop">
        <span>
          <Cpu /> KV BLOCK POOL
        </span>
        <span>GPU 0　/　每块 4 格</span>
      </div>
      <div className="monGrid">
        <div className="monRows">
          {f.pages.map((id) => {
            const { l, cells: slots, busy } = f.page(id)
            return (
              <div key={id} className={l >= 0 && f.focus === l ? 'liveRow' : f.failed && !busy ? 'badRow' : ''}>
                <b>P{id}</b>
                {slots.map((v, j) => (
                  <span key={j} className={typeof v === 'number' ? 'stored' : v}>
                    {typeof v === 'number' ? two(v) : v === 'busy' ? '////' : v === 'tail' ? '··' : '—'}
                  </span>
                ))}
                <em>{l >= 0 ? 'A / L' + l : busy ? '占用' : '空闲'}</em>
              </div>
            )
          })}
        </div>
        <div className="readout">
          <div>
            <span>已写入</span>
            <strong>
              {two(f.used)}
              <small> / {two(f.n)}</small>
            </strong>
          </div>
          <div>
            <span>空闲块数</span>
            <strong>{two(f.queue.length)}</strong>
          </div>
          <div className="monTable">块表　[{f.table.join(', ')}]</div>
          <div className="monTable">队列　{f.queue.map((id) => 'P' + id).join('　') || '空'}</div>
        </div>
      </div>
      <div className={'log' + (f.failed ? ' rejected' : '')}>
        <Terminal />
        <span key={f.step}>
          {f.failed
            ? '找不到足够长的连续地址'
            : f.final
              ? '读取顺序　' + f.order.map((id) => 'P' + id).join(' → ')
              : f.split && !f.assigned
                ? '已拆分为 ' + f.count + ' 块'
                : f.focus >= 0
                  ? '写入完成　L' + f.focus + ' → P' + f.order[f.focus]
                  : '等待分配　请求 A · ' + f.n + ' 个位置'}
        </span>
        <i />
      </div>
    </div>
  )
}

function Editorial({ f }: SceneProps) {
  return (
    <div className="editorial">
      <div className="fraction">
        <div>
          <small>请求长度</small>
          <strong>
            {f.n}
            <em> 格</em>
          </strong>
        </div>
        <div>
          <small>最长连续空段</small>
          <strong>
            4<em> 格</em>
          </strong>
        </div>
        <div>
          <small>分页已写入</small>
          <strong key={f.used}>
            {f.used}
            <em> 格</em>
          </strong>
        </div>
      </div>
      {[0, 1].map((row) => (
        <div className="track" key={row}>
          <div>
            <strong>{row ? '分页分配' : '连续分配'}</strong>
            <span>
              {row ? (
                f.final ? (
                  <>
                    <Check /> 已完成
                  </>
                ) : f.split ? (
                  '块表　[ ' + f.table.join(', ') + ' ]'
                ) : (
                  '等待拆分'
                )
              ) : f.step ? (
                <>
                  <CircleX /> 最长仅 4 格
                </>
              ) : (
                '可用 12 格'
              )}
            </span>
          </div>
          <div className="film">
            {f.pages.map((id) => {
              const { cells: slots, busy, l } = f.page(id)
              return (
                <div key={id} className={f.failed && !busy && row === 0 ? 'reject' : ''}>
                  {slots.map((v, j) => (
                    <i
                      key={j}
                      className={busy ? 'busy' : row === 0 ? 'free' : typeof v === 'number' ? 'painted' : v}
                      style={{ animationDelay: j * 0.06 + 's' }}
                    >
                      {row === 1 && typeof v === 'number' ? v : ''}
                    </i>
                  ))}
                  <em>
                    {row === 1 && l >= 0 ? 'L' + l + ' → ' : ''}P{id}
                  </em>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function Routes({ f, small }: SceneProps) {
  const w = small ? 540 : 1000,
    h = small ? 510 : 380
  const left = small ? 180 : 272,
    right = w - (small ? 178 : 270)
  const x = small ? 14 : 37
  const ly = (l: number) => 62 + ((h - 82) * (l + 0.5)) / f.count
  const ry = (id: number) => 62 + ((h - 82) * (id - 0.5)) / 6
  const code = useId().replace(/[^a-z0-9]/gi, '') + 'wire'
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="graphic wires"
      fontSize={small ? 18 : 17}
      role="img"
      aria-label="左侧为请求的位置，右侧为物理块，连线展示分配过程"
    >
      <text x={(left + x) / 2} y="33" fontWeight="620">
        请求 A · {f.n} 格
      </text>
      <text x={w / 2} y="33" fill="#9189c5" fontSize="15">
        {f.failed ? '需要连续空间' : f.final ? '按序读取' : '块表映射'}
      </text>
      <text x={w - (left + x) / 2} y="33" fontWeight="620">
        物理块
      </text>
      <path d={`M${x} 58H${w - x}`} stroke="#cfcce9" strokeDasharray="3 6" />
      {!f.split ? (
        <g>
          <rect x={x} y={h / 2 - 31} width={left - x} height="120" rx="20" fill="white" stroke="#a49ad8" />
          <text x={(left + x) / 2} y={h / 2 + 1}>
            位置 0～{f.n - 1}
          </text>
          {positions(f.n).map((j) => (
            <rect
              key={j}
              x={x + 12 + (j * (left - x - 21)) / f.n}
              y={h / 2 + 26}
              width={(left - x - 21) / f.n - 3}
              height="32"
              rx="3"
              fill="#9183eb"
            />
          ))}
          <path d={`M${left} ${h / 2 + 30}H${w / 2 - 27}`} stroke="#a494de" strokeWidth="2" />
          <circle cx={w / 2} cy={h / 2 + 30} r="23" fill={f.failed ? '#fee0d9' : '#e7dffd'} />
          <text x={w / 2} y={h / 2 + 30} fontSize="27" fill={f.failed ? '#bb504b' : '#7b5fc2'}>
            {f.failed ? '×' : '?'}
          </text>
        </g>
      ) : (
        f.order.map((id, l) => {
          const y = ly(l),
            end = ry(id)
          const done = l < f.assigned
          const d = `M${left} ${y} C${w * 0.48} ${y},${w * 0.52} ${end},${right} ${end}`
          return (
            <g key={l}>
              <path
                d={d}
                stroke={done ? ink[l] : '#bab5da'}
                strokeWidth={done ? 3 : 1.6}
                opacity={done ? 0.7 : 0.5}
                strokeDasharray={done ? '' : '5 6'}
                fill="none"
                id={code + l}
              />
              {done && (
                <g>
                  {[16, 7].map((width) => (
                    <path
                      key={width}
                      d={d}
                      pathLength="100"
                      fill="none"
                      stroke={ink[l]}
                      strokeWidth={width}
                      strokeDasharray=".1 99.9"
                      strokeLinecap="round"
                      strokeDashoffset="-50"
                      opacity={width > 10 ? 0.15 : 1}
                      className={'traveler' + (f.final ? ' inverse' : '')}
                    />
                  ))}
                </g>
              )}{' '}
              <rect
                x={x}
                y={y - 28}
                width={left - x}
                height="56"
                rx="13"
                fill="#fff"
                stroke={ink[l]}
                strokeOpacity=".55"
              />
              <text x={x + (small ? 23 : 37)} y={y} fontWeight="680" fill={ink[l]}>
                L{l}
              </text>
              {cells.map((j) => (
                <text x={left - (3.6 - j) * (small ? 29 : 39)} y={y} key={j}>
                  {4 * l + j < f.n ? 4 * l + j : '·'}
                </text>
              ))}
              <circle cx={left} cy={y} r="5" fill={ink[l]} />
            </g>
          )
        })
      )}
      {f.pages.map((id) => {
        const { l, busy, cells: slots } = f.page(id)
        const y = ry(id)
        return (
          <g key={id}>
            <rect
              x={right}
              y={y - 19}
              width={w - x - right}
              height="38"
              rx="10"
              stroke={l >= 0 ? ink[l] : busy ? '#d6d5e6' : f.failed ? '#dc7067' : '#b6afd6'}
              strokeDasharray={!busy && l < 0 ? '5 4' : ''}
              fill={l >= 0 ? fill(l) : busy ? '#e2e2ee' : 'white'}
            />
            <circle cx={right} cy={y} r="5" fill={l >= 0 ? ink[l] : '#aaa5c4'} />
            <text x={right + (small ? 27 : 38)} y={y} fontWeight="660">
              P{id}
            </text>
            {l < 0 ? (
              <text x={right + (w - x - right) * 0.66} y={y} fill="#716d8e" fontSize={small ? 16 : 15}>
                {busy ? '已占用' : '空闲 4 格'}
              </text>
            ) : (
              slots.map((v, j) => (
                <text key={j} x={w - x - (3.6 - j) * (small ? 28 : 39)} y={y}>
                  {typeof v === 'number' ? v : '·'}
                </text>
              ))
            )}
          </g>
        )
      })}
    </svg>
  )
}

const scenes = [Bricks, Whiteboard, Console, Editorial, Routes, Figure, Comparison, Snapshots, Axonometric]
export function Scene({ styleId, f, running }: { styleId: number; f: Frame; running: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [small, size] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current!
    const resize = () => size(el.clientWidth < 640)
    const obs = new ResizeObserver(resize)
    obs.observe(el)
    resize()
    return () => obs.disconnect()
  }, [])
  const Render = scenes[styleId]
  return (
    <div className="scene" data-running={running} ref={ref}>
      <Render f={f} small={small} running={running} />
    </div>
  )
}
