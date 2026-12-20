import { ArrowUpRight } from 'lucide-react'
import { channelCount, gpuSize, linkOf, machines, titleOf, typeOf, units, type Machine, type Part } from './catalog'
import { Source, Thumb } from './Panels'

interface Route {
  name: string
  paths: string[]
  text: string
}
export function pathsFor(machine: Machine): Route[] {
  const cross = linkOf(machine)
  const paths = [
    {
      name: '本地访存',
      paths: ['c0 m0'],
      text: 'CPU 0 的核心通过本地内存控制器访问左侧 DDR5，不需要经过跨路互连。这里按每路一个 NUMA 节点展示。',
    },
    {
      name: '跨路访存',
      paths: ['c0 c1', 'c1 m1'],
      text:
        '当页面位于节点 1 时，CPU 0 通过 ' +
        cross +
        ' 请求另一颗 CPU 的内存控制器访问 DDR5。返回的数据也要跨路传输。',
    },
    {
      name: 'NVMe 读取',
      paths: ['disk p0', 'p0 c0', 'c0 m0'],
      text: '读取时，SSD 控制器通过 PCIe 进行 DMA，将数据写入主机内存。图中的 CPU 节点包含根端口和内存控制器，无需 CPU 核心逐字节搬运。',
    },
    {
      name: '网卡收包',
      paths: ['nic p1', 'p1 c1', 'c1 m1'],
      text: '网卡接收报文后，通过 PCIe 写入本地内存的接收缓冲区。将处理线程放到同一节点通常能减少跨路读取。',
    },
  ]
  if (machine.gpu)
    paths.push(
      {
        name: '卡间通信',
        paths: ['g0 sw', 'sw g7'],
        text: 'GPU 0 与 GPU 7 通过 NVLink 和 NVSwitch 交换数据。这里把四颗交换芯片合并展示，GPU 间的这次传输不经过主机内存。',
      },
      {
        name: '显存直连',
        paths: ['nic p1', 'p1 g7'],
        text: 'GPUDirect RDMA 允许受支持的网卡经 PCIe 直接读写显存，省去主机内存中转。是否可用取决于 PCIe 拓扑、驱动与平台设置。',
      },
    )
  return paths
}

type Node = [string, Part, string, number, number]
interface TopologyProps {
  machine: Machine
  selected: Part | null
  select: (p: Part | null) => void
  route: number
  setRoute: (n: number) => void
}
export function Topology({ machine, selected, select, route, setRoute }: TopologyProps) {
  const routes = pathsFor(machine)
  const current = routes[route] ?? routes[0]
  const ai = machine.gpu
  const nodes: Node[] = [
    ['m0', 'ram', 'DDR5 · ×' + machine.dimms / 2, 142, 65],
    ['m1', 'ram', 'DDR5 · ×' + machine.dimms / 2, 678, 65],
    ['c0', 'cpu', 'CPU 0', 142, 169],
    ['c1', 'cpu', 'CPU 1', 678, 169],
    ['p0', 'pcie', 'PCIe 5.0', 142, 273],
    ['p1', 'pcie', 'PCIe 5.0', 678, 273],
    ['disk', 'disk', 'NVMe', 320, 273],
    ['nic', 'nic', '网卡', 500, 273],
  ]
  const edges = ['c0 m0', 'c1 m1', 'c0 c1', 'p0 c0', 'p1 c1', 'disk p0', 'nic p1']
  if (ai) {
    nodes.push(
      ['g0', 'gpu', 'GPU 0 – 3', 142, 377],
      ['g7', 'gpu', 'GPU 4 – 7', 678, 377],
      ['sw', 'nv', 'NVSwitch', 410, 377],
    )
    edges.push('p0 g0', 'p1 g7', 'g0 sw', 'sw g7')
  }
  const height = ai ? 437 : 333
  const lit = new Set(current.paths.flatMap((e) => e.split(' ')))
  return (
    <div className="topology">
      <div className="routes">
        {routes.map((r, i) => (
          <button
            key={r.name}
            onClick={() => {
              setRoute(i)
              select(null)
            }}
            aria-pressed={r === current}
          >
            {r.name}
          </button>
        ))}
      </div>
      <div className="graph" style={{ aspectRatio: '820 / ' + height }}>
        <svg viewBox={'0 0 820 ' + height}>
          {[0, 1].map((i) => (
            <g key={i}>
              <rect
                x={i * 412 + 14}
                y="1"
                rx="18"
                width="380"
                height={height - 2}
                fill="#c7e6ff"
                fillOpacity=".02"
                stroke="#3a434c"
                strokeDasharray="5 6"
              />
              <text x={i ? 514 : 306} y="60" fontSize="16" fill="#9dabb3" textAnchor="middle">
                NUMA {i}
              </text>
            </g>
          ))}
          {edges.map((key) => {
            const [a, b] = key.split(' ').map((id) => nodes.find(([n]) => n === id)!)
            const active = current.paths.includes(key)
            return (
              <g key={key}>
                <path
                  d={'M' + a[3] + ' ' + a[4] + ' L' + b[3] + ' ' + b[4]}
                  className={active ? 'active-link' : 'link'}
                />
                {active && <path d={'M' + a[3] + ' ' + a[4] + ' L' + b[3] + ' ' + b[4]} className="flow" />}
              </g>
            )
          })}
          <text x="410" y="153" fill="#d5dee3" fontSize="19" textAnchor="middle">
            {linkOf(machine)}
          </text>
          {ai &&
            [273, 547].map((x) => (
              <text key={x} x={x} y="358" fontSize="15" fill="#d5dee3" textAnchor="middle">
                NVLink
              </text>
            ))}
        </svg>
        {nodes.map(([id, part, label, x, y]) => (
          <button
            key={id}
            className={'node' + (lit.has(id) ? ' lit' : '')}
            aria-pressed={selected === part}
            style={{ left: x / 8.2 + '%', top: (y / height) * 100 + '%' }}
            onClick={() => select(part)}
          >
            <Thumb part={part} machine={machine} />
            {label}
          </button>
        ))}
      </div>
      <section className="route-note" aria-live="polite">
        <h3>{current.name}</h3>
        <p>{current.text}</p>
        <small>逻辑路径示意，仅展示代表性设备。端口归属与实际 NUMA 划分取决于配置。</small>
      </section>
    </div>
  )
}

export function Compare({ choose }: { choose: (m: Machine) => void }) {
  const rows: [string, (m: Machine) => string][] = [
    ['类型', (m) => typeOf(m) + ' · ' + units(m)],
    ['CPU', (m) => m.cpu + ' ×2'],
    ['跨路互连', linkOf],
    ['每路内存通道', (m) => channelCount(m) + ' 通道'],
    ['内存', (m) => 'DDR5 ×' + m.dimms],
    ['数据盘', (m) => 'NVMe ×' + m.drives],
    ['GPU', (m) => (m.gpu ? m.gpu + ' SXM ×8' : '未配置')],
    ['显存总量', (m) => (m.gpu ? (gpuSize(m) * 8).toLocaleString('en-US') + ' GB' : '—')],
    ['GPU 互连', (m) => (m.gpu ? 'NVLink 4 / NVSwitch' : '—')],
    ['网络接口', (m) => m.nic],
    ['电源冗余', (m) => (m.id === 'dgx' ? '4 + 2' : m.gpu ? '3 + 3' : '1 + 1')],
  ]
  return (
    <main className="compare">
      <h1>机型对比</h1>
      <p>以下为教学配置，展示所选部件。点击机型名称进入结构探索。</p>
      <div className="table-frame">
        <table>
          <thead>
            <tr>
              <th>硬件规格</th>
              {machines.map((m) => (
                <th key={m.id}>
                  <button onClick={() => choose(m)} aria-label={titleOf(m)}>
                    <span>
                      {m.brand}
                      <ArrowUpRight />
                    </span>
                    {m.model}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, value]) => (
              <tr key={name}>
                <th>{name}</th>
                {machines.map((m) => (
                  <td key={m.id}>{value(m)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th>参考来源</th>
              {machines.map((m) => (
                <td key={m.id}>
                  <Source machine={m} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  )
}
