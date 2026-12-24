import { useId, useState } from 'react'
import { B, positions } from '../pool'
import type { Frame } from './story'

type Props = { f: Frame; small: boolean }
const ink = '#212327',
  amber = '#ffe0a3',
  red = '#ab3626',
  gray = '#737982'
const slots = positions(B)
const valid = (n: number, i: number) => Math.min(B, n - i * B)

function Hatch({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
        <rect width="8" height="8" fill="#e4e6e8" />
        <path d="M-2 2L2 -2M0 8L8 0M6 10L10 6" stroke="#adb3b9" strokeWidth="1" />
      </pattern>
    </defs>
  )
}
function Arrow({
  x,
  y,
  x2,
  y2,
  color = ink,
  active = false,
}: {
  x: number
  y: number
  x2: number
  y2: number
  color?: string
  active?: boolean
}) {
  const angle = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI
  return (
    <g stroke={color} strokeWidth={active ? 2.5 : 1.5}>
      <path d={`M${x} ${y}L${x2} ${y2}`} pathLength={1} className={active ? 'writeLine' : ''} />
      <path
        transform={`translate(${x2} ${y2}) rotate(${angle})`}
        d="M-11 -4 L0 0 L-11 4 L-8 0 Z"
        fill={color}
        stroke="none"
      />
    </g>
  )
}

function Legend({ pattern, fill, small }: { pattern: string; fill: string; small: boolean }) {
  const step = small ? 118 : 115
  return (
    <g fontSize={small ? 19 : 17}>
      {['请求 A', '其他请求', '空闲', '块内保留'].map((name, i) => (
        <g transform={`translate(${i * step + (i === 2 ? 10 : 0)} 0)`} key={name}>
          <rect width="25" height="19" y="-10" fill={[fill, pattern, 'white', '#fff7eb'][i]} stroke={ink} />
          {i === 3 && (
            <text x={12.5} y="1">
              ·
            </text>
          )}
          <text x={33} y="1" textAnchor="start">
            {name}
          </text>
        </g>
      ))}
    </g>
  )
}

export function Figure({ f, small: s, running }: Props & { running: boolean }) {
  const id = useId(),
    hatch = 'url(#' + id + ')'
  const w = s ? 600 : 1040,
    x = s ? 48 : 63,
    bw = s ? 136 : 224,
    h = s ? 46 : 42,
    mid = s ? 233 : 383,
    mw = s ? 116 : 200,
    px = s ? 409 : 754
  const py = (p: number) => (s ? 128 : 104) + (p - 1) * h
  const ly = (i: number) => py(1) + (2.5 + i - (f.count - 1) / 2) * h
  const row = ly(0) - h / 2
  const cw = s ? 32 : 31
  const left = s ? 146 : 156
  const titleY = s ? 435 : 385
  const [hover, setHover] = useState(-1)
  const lit = !running && hover >= 0 && hover < f.assigned ? hover : f.final ? f.reading : f.focus
  const inspect = (l: number) => ({ onMouseEnter: () => setHover(l), onMouseLeave: () => setHover(-1) })
  return (
    <svg
      className="graphic plate figure"
      viewBox={`0 0 ${w} ${s ? 456 : 404}`}
      fontSize={s ? 22 : 21}
      fill={ink}
    >
      <Hatch id={id} />
      <g fontSize={s ? 20 : 18}>
        <text x={left - 15} y="32" textAnchor="end">
          A 的位置编号
        </text>
        {positions(f.n).map((k) => (
          <g
            key={k}
            className="blockShift"
            style={{ transform: 'translateX(' + (f.split ? Math.floor(k / B) * 11 : 0) + 'px)' }}
          >
            <rect x={left + cw * k} y="16" width={cw} height="30" stroke={ink} fill={amber} />
            <text x={left + cw * (k + 0.5)} y="33">
              {k}
            </text>
          </g>
        ))}
        <g transform={s ? 'translate(69 79)' : 'translate(580 32)'}>
          <Legend fill={amber} small={s} pattern={hatch} />
        </g>
      </g>
      <path d={`M16 ${s ? 106 : 65}H${w - 16}`} stroke={ink} />
      {f.pages.map((p) => {
        const page = f.page(p),
          y = py(p),
          active = page.l >= 0 && lit === page.l
        return (
          <g key={p} {...inspect(page.l)}>
            <text x={px + bw + 10} y={y + h / 2 + 1} textAnchor="start">
              P{p}
            </text>
            {page.cells.map((v, j) => (
              <g key={j}>
                <rect
                  x={px + (j * bw) / B}
                  y={y}
                  width={bw / B}
                  height={h}
                  stroke={ink}
                  fill={v === 'busy' ? hatch : v === 'tail' ? '#fff7eb' : v === 'free' ? 'white' : amber}
                  className={active && page.l === f.focus ? 'writeSlot' : ''}
                />
                <text x={px + ((j + 0.5) * bw) / B} y={y + h / 2 + 2}>
                  {typeof v === 'number' ? v : v === 'tail' ? '·' : ''}
                </text>
              </g>
            ))}
            {f.failed && !page.busy && (
              <rect x={px} y={y} width={bw} height={h} fill="none" stroke={red} strokeWidth="2.5" />
            )}
            {f.failed && !page.busy && (
              <text x={px - 12} y={y + h / 2} textAnchor="end" fontSize={s ? 18 : 19} fill={red}>
                4 格
              </text>
            )}
          </g>
        )
      })}
      {f.split ? (
        <g>
          <rect x={mid} y={row - h} width={mw} height={h * (f.count + 1)} fill="#f1f2f4" />
          <path
            stroke={ink}
            strokeWidth="2"
            d={`M${mid} ${row - h}h${mw} M${mid} ${row + f.count * h}h${mw}`}
          />
          <path stroke={ink} d={`M${mid} ${row}h${mw} M${mid + mw / 2} ${row - h}v${h * (1 + f.count)}`} />
          <g fontSize={s ? 18 : 17}>
            <text x={mid + 0.25 * mw} y={row - h / 2 + 1}>
              {s ? '块号' : '物理块号'}
            </text>
            <text x={mid + 0.75 * mw} y={row - h / 2 + 1}>
              {s ? '已写' : '已写格数'}
            </text>
          </g>
          {positions(f.count).map((i) => {
            const y = ly(i),
              p = f.table[i],
              active = lit === i
            return (
              <g key={i} {...inspect(p ? i : -1)}>
                <rect x={x - 38} y={y - h / 2} width={mid + mw - x + 38} height={h} fill="transparent" />
                <text x={x - 8} y={y + 1} textAnchor="end">
                  L{i}
                </text>
                {slots.map((j) => (
                  <g key={j}>
                    <rect
                      x={x + (bw * j) / B}
                      y={y - h / 2}
                      height={h}
                      width={bw / B}
                      stroke={ink}
                      fill={i * B + j < f.n ? amber : '#fff7eb'}
                    />
                    <text x={x + ((j + 0.5) * bw) / B} y={y + 2}>
                      {i * B + j < f.n ? i * B + j : '·'}
                    </text>
                  </g>
                ))}
                <Arrow x={x + bw + 3} y={y} x2={mid - 3} y2={y} color={active ? red : ink} />
                {i > 0 && <path d={`M${mid} ${y - h / 2}h${mw}`} stroke="#94989a" />}
                <g fill={active ? red : ink} fontWeight={active ? 700 : 400}>
                  <text x={mid + 0.25 * mw} y={y + 2}>
                    {p ? 'P' + p : '–'}
                  </text>
                  <text x={mid + 0.75 * mw} y={y + 2}>
                    {p ? valid(f.n, i) : 0}
                  </text>
                </g>
                {p && (
                  <Arrow
                    key={p}
                    x={mid + mw + 2}
                    y={y}
                    x2={px - 3}
                    y2={py(p) + h / 2}
                    color={active ? red : ink}
                    active={i === f.focus}
                  />
                )}
                {active && (
                  <g fill="none" stroke={red} strokeWidth="2.3" pointerEvents="none">
                    <rect x={x} y={y - h / 2} width={bw} height={h} />
                    <rect x={mid} y={y - h / 2} width={mw} height={h} />
                    <rect x={px} y={py(p)} width={bw} height={h} />
                  </g>
                )}
              </g>
            )
          })}
        </g>
      ) : (
        <g fontSize={s ? 22 : 23}>
          <text x={(x + mid + mw) / 2} y={py(2)} fontWeight="bold">
            需要连续的 {f.n} 格
          </text>
          {positions(f.n).map((k) => (
            <rect
              key={k}
              x={(x + mid + mw) / 2 + (k - f.n / 2) * (s ? 24 : 35)}
              y={py(3) - h * 0.36}
              width={s ? 24 : 35}
              height={h * 0.72}
              stroke={ink}
              fill={amber}
            />
          ))}
          <text x={(x + mid + mw) / 2} y={py(4) + 5} fill={f.failed ? red : gray}>
            {f.failed ? '最长空段 4 格，分配失败' : '空闲 12 格，分布在 3 处'}
          </text>
        </g>
      )}
      <g fontSize={s ? 21 : 20} fontWeight="bold">
        {f.split ? (
          <>
            <text x={x + bw / 2} y={titleY}>
              (a) 逻辑块
            </text>
            <text x={mid + mw / 2} y={titleY}>
              (b) 块表
            </text>
          </>
        ) : (
          <text x={(x + mid + mw) / 2} y={titleY}>
            (a) 连续分配
          </text>
        )}
        <text x={px + bw / 2} y={titleY}>
          {f.split ? '(c)' : '(b)'} 物理块
        </text>
      </g>
    </svg>
  )
}

export function Comparison({ f, small: s }: Props) {
  const id = useId(),
    hatch = 'url(#' + id + ')'
  const w = s ? 600 : 1040,
    panel = w / 2,
    cell = s ? 40 : 68,
    top = s ? 151 : 128,
    ch = s ? 44 : 38,
    first = (panel - 6 * cell) / 2
  const green = '#006550',
    rose = '#ac3830'
  return (
    <svg
      className="graphic plate compareFigure"
      viewBox={`0 0 ${w} ${s ? 456 : 404}`}
      fill={ink}
      fontSize={s ? 21 : 19}
    >
      <Hatch id={id} />
      <text x={w / 2} y="29" fontWeight="600" fontSize={s ? 23 : 21}>
        请求 A 需要 {f.n} 格，显存共空闲 12 格
      </text>
      <path d={`M18 55H${w - 18} M${panel} 73V${s ? 389 : 345}`} stroke="#bbc0bf" />
      {[false, true].map((right) => {
        const done = right ? f.assigned === f.count : f.step > 0
        return (
          <g key={Number(right)} transform={`translate(${right ? panel : 0} 0)`}>
            <text x={panel / 2} y={s ? 93 : 86} fontSize={s ? 23 : 21} fontWeight="bold">
              {right ? '(b) 分页分配' : '(a) 连续分配'}
            </text>
            {f.pages.map((p) => {
              const page = f.page(p),
                x = first + cell * (p - 1),
                active = right && page.l >= 0 && (page.l === f.focus || page.l === f.reading),
                fail = !right && done && !page.busy
              const edge = fail ? rose : active ? green : '#475253'
              return (
                <g key={p}>
                  <text x={x + cell / 2} y={top - 18} fontSize={s ? 19 : 16} fill="#495758">
                    P{p}
                  </text>
                  {page.cells.map((v, j) => {
                    const filled = right && typeof v === 'number'
                    return (
                      <g key={j}>
                        <rect
                          x={x + 2}
                          y={top + j * ch}
                          width={cell - 4}
                          height={ch}
                          fill={
                            page.busy ? hatch : filled ? '#b6e4d5' : right && v === 'tail' ? '#fff7eb' : 'white'
                          }
                          stroke={edge}
                          className={active && !f.final ? 'writeSlot' : ''}
                        />
                        <text x={x + cell / 2} y={top + (j + 0.5) * ch + 1}>
                          {filled ? v : right && v === 'tail' ? '·' : ''}
                        </text>
                      </g>
                    )
                  })}
                  {fail && (
                    <path
                      d={`M${x + 7} ${top + 6}l${cell - 14} ${ch * 4 - 12}m0 -${ch * 4 - 12}l-${cell - 14} ${ch * 4 - 12}`}
                      stroke={rose}
                      strokeWidth="2.2"
                      fill="none"
                    />
                  )}
                  {active && (
                    <rect
                      x={x + 2}
                      y={top}
                      width={cell - 4}
                      height={4 * ch}
                      stroke={green}
                      strokeWidth="3"
                      fill="none"
                    />
                  )}
                  {!page.busy && (
                    <text
                      x={x + cell / 2}
                      y={top + ch * 4 + 21}
                      fontSize={s ? 17 : 18}
                      fill={right ? green : done ? rose : gray}
                    >
                      {right && page.l >= 0 ? 'L' + page.l : right ? '空' : '4 格'}
                    </text>
                  )}
                </g>
              )
            })}
            <text
              x={panel / 2}
              y={s ? 383 : 339}
              fontWeight="bold"
              fill={done ? (right ? green : rose) : gray}
              fontSize={s ? 22 : 20}
            >
              {right
                ? done
                  ? '成功，已写入 ' + f.n + ' 格'
                  : f.split
                    ? '已写入 ' + f.used + ' / ' + f.n + ' 格'
                    : '可用 3 个空闲块'
                : done
                  ? '失败，4 < ' + f.n
                  : '最长空段 4 格'}
            </text>
          </g>
        )
      })}
      <g transform={`translate(${w / 2 - 230} ${s ? 432 : 380})`}>
        <Legend pattern={hatch} fill="#b6e4d5" small={s} />
      </g>
    </svg>
  )
}

const range = (i: number, n: number) => i * B + '–' + (i * B + valid(n, i) - 1)
export function Snapshots({ f, small: s }: Props) {
  const id = useId(),
    hatch = 'url(#' + id + ')'
  const w = s ? 600 : 1040,
    x = s ? 70 : 136,
    cw = (w - x - (s ? 18 : 100)) / (1 + f.count),
    h = s ? 47 : 42,
    top = s ? 109 : 100
  const active = '#174988',
    blue = '#c7dffb'
  return (
    <svg
      className="graphic plate slicesFigure"
      viewBox={`0 0 ${w} ${s ? 456 : 404}`}
      fontSize={s ? 20 : 18}
      fill={ink}
    >
      <Hatch id={id} />
      <text x={x} textAnchor="start" y={28} fontWeight="bold">
        写入进度
      </text>
      <Arrow x={x + 98} y={28} x2={x + cw * (1 + f.count)} y2={28} />
      <text x={x - 16} y={top - 23} textAnchor="end">
        块号
      </text>
      {f.pages.map((p) => (
        <text key={p} x={x - 16} y={top + h * (p - 0.5)} textAnchor="end">
          P{p}
        </text>
      ))}
      {positions(1 + f.count).map((i) => {
        const left = x + i * cw,
          now = i === f.assigned,
          present = i <= f.assigned,
          header = i ? '写入 P' + f.order[i - 1] : f.failed ? '连续分配失败' : '初始状态'
        return (
          <g key={i}>
            <text
              x={left + cw / 2}
              y={top - 23}
              fill={now ? active : present ? ink : gray}
              fontWeight={now ? 'bold' : 'normal'}
              fontSize={s ? 19 : 18}
            >
              {header}
            </text>
            {f.pages.map((p) => {
              const page = f.page(p),
                l = page.l,
                visible = present && l >= 0 && l < i,
                start = visible && l === i - 1,
                y = top + (p - 1) * h
              return (
                <g key={p}>
                  <rect
                    x={left}
                    y={y}
                    width={cw}
                    height={h}
                    fill={!present ? '#fafbfc' : page.busy ? hatch : start ? active : visible ? blue : '#fff'}
                    stroke={present ? '#616b79' : '#ccd2dc'}
                    className={start && now ? 'writeSlot' : ''}
                  />
                  {now && visible && f.reading === l && (
                    <rect x={left} y={y} width={cw} height={h} fill="none" stroke="#be5411" strokeWidth="4" />
                  )}
                  {visible ? (
                    <text x={left + cw / 2} y={y + h / 2 + 1} fill={start ? 'white' : ink}>
                      {s ? range(l, f.n) : 'L' + l + '   (' + range(l, f.n) + ')'}
                    </text>
                  ) : (
                    !present && (
                      <text x={left + cw / 2} y={y + h / 2 + 1} fill="#aeb6be">
                        ···
                      </text>
                    )
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
      <rect
        x={x + cw * f.assigned}
        y={top}
        width={cw}
        height={6 * h}
        fill="none"
        stroke={f.failed ? red : active}
        strokeWidth="3"
        className="timeCursor"
      />
      <g transform={`translate(${w / 2 - (s ? 276 : 321)} ${s ? 429 : 380})`}>
        {['本次写入', '此前写入', '其他请求', '空闲'].map((label, i) => (
          <g key={label} transform={`translate(${(s ? 148 : 174) * i} 0)`}>
            <rect
              x={0}
              y={-10}
              width="29"
              height="20"
              fill={[active, blue, hatch, 'white'][i]}
              stroke="#596573"
            />
            <text x={39} y={2} textAnchor="start">
              {label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

const pigments = [
  ['#b7d7f7', '#799fc7', '#87b0dc', '#225182'],
  ['#b3e6da', '#67ac9f', '#86c2af', '#126350'],
  ['#ffdb9e', '#d59d5d', '#e9b472', '#8b4e08'],
]
const occupied = ['#d7dbe1', '#a1a7ae', '#bbc2ca', '#555b61']
const blank = ['#fff', '#d9dfe3', '#edf1f5', '#4a5967']

function Strip({ l, width, n, active }: { l: number; width: number; n: number; active: boolean }) {
  const a = width / 4,
    dx = 31,
    dy = 21,
    h = 23
  const tone = l === -2 ? occupied : l === -1 ? blank : pigments[l]
  return (
    <g stroke="#394652" strokeLinejoin="round" className={active ? 'writeSlot' : ''}>
      <path d={`M${width} 0l${dx} -${dy}v${h}l-${dx} ${dy}Z`} fill={tone[1]} />
      {slots.map((j) => {
        const k = l * B + j,
          tail = k >= n
        return (
          <g key={j} transform={`translate(${a * j} 0)`}>
            <rect width={a} height={h} fill={tail ? '#fff5e8' : tone[2]} />
            <path d={`M0 0l${dx} -${dy}h${a}l-${dx} ${dy}Z`} fill={tail ? '#fffaf2' : tone[0]} />
            {l >= 0 && (
              <text x={a / 2} y={h / 2 + 1} stroke="none" fontSize={18} fontWeight={600}>
                {tail ? '·' : k}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}

export function Axonometric({ f, small: s }: Props) {
  const w = s ? 600 : 1040,
    width = s ? 145 : 228,
    x = s ? 54 : 136,
    px = s ? 358 : 625,
    dy = s ? 59 : 50
  const py = (p: number) => (s ? 98 : 87) + dy * (p - 1)
  const ly = (l: number) => py(1) + (2.5 + 1.56 * (l - (f.count - 1) / 2)) * dy
  const right = x + width + 33
  return (
    <svg className="graphic plate" viewBox={`0 0 ${w} ${s ? 456 : 404}`} fontSize={s ? 21 : 19} fill={ink}>
      <text x={x + (width + 31) / 2} y="35" fontSize={s ? 23 : 22} fontWeight="bold">
        {f.split ? '逻辑顺序' : '请求 A'}
      </text>
      <text x={px + (width + 31) / 2} y="35" fontSize={s ? 23 : 22} fontWeight="bold">
        物理显存
      </text>
      {f.split ? (
        positions(f.count).map((l) => {
          const y = ly(l),
            p = f.table[l],
            active = l === f.focus || l === f.reading,
            c = pigments[l][3]
          return (
            <g key={l}>
              <text x={x - 9} y={y + 6} textAnchor="end" fill={c}>
                L{l}
              </text>
              <g transform={`translate(${x} ${y})`}>
                <Strip l={l} width={width} n={f.n} active={false} />
              </g>
              {p && (
                <g key={p}>
                  <path
                    d={`M${right} ${y - 5} C${right + (px - right) * 0.53} ${y - 5}, ${px - (px - right) * 0.53} ${py(p) + 6}, ${px - 5} ${py(p) + 6}`}
                    fill="none"
                    stroke={c}
                    strokeWidth={active ? 3.5 : 2}
                    pathLength="1"
                    className={l === f.focus ? 'writeLine' : ''}
                  />
                  <path d={`M${px - 3} ${py(p) + 6}l-12 -5v10Z`} fill={c} />
                </g>
              )}
            </g>
          )
        })
      ) : (
        <g>
          <text x={x + (width + 31) / 2} y={py(3)} fontSize={24} fontWeight="bold">
            {f.n} 个连续位置
          </text>
          <text x={x + (width + 31) / 2} y={py(4)} fill={f.failed ? red : gray}>
            {f.failed ? '找不到足够长的空段' : '检查显存空位'}
          </text>
        </g>
      )}
      {f.pages.map((p) => {
        const page = f.page(p)
        return (
          <g key={p} transform={`translate(${px} ${py(p)})`}>
            <Strip
              l={page.busy ? -2 : page.l}
              n={f.n}
              width={width}
              active={page.l >= 0 && page.l === f.focus}
            />
            {page.l >= 0 && page.l === f.reading && (
              <path d={`M0 0h${width}v23H0Z`} fill="none" stroke={pigments[page.l][3]} strokeWidth={2.5} />
            )}
            <text
              x={width + 42}
              y={-5}
              textAnchor="start"
              fill={page.l >= 0 ? pigments[page.l][3] : page.busy ? gray : f.failed ? red : ink}
            >
              P{p}
            </text>
            {f.failed && !page.busy && (
              <text x={-15} textAnchor="end" y={7} fill={red}>
                仅 4 格
              </text>
            )}
          </g>
        )
      })}
      <text x={w / 2} y={s ? 435 : 377} fontSize={s ? 19 : 18}>
        {f.assigned ? '块表顺序  ' + f.table.map((p) => 'P' + p).join('  →  ') : '灰色为其他请求，白色为空闲块'}
      </text>
    </svg>
  )
}
