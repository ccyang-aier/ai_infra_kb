import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Layers,
  Maximize,
  Minimize,
  Minus,
  Mouse,
  Orbit,
  Pause,
  Plus,
  RotateCcw,
  Tag,
  Tags,
} from 'lucide-react'
import type { Machine, Part } from './catalog'
import type { Piece } from './scene/assembly'
import { createViewer, type ViewState } from './scene/viewer'

const standard: [Piece, string][] = [
  ['sink', 'CPU 处理器'],
  ['ram', 'DDR5 内存'],
  ['fan', '散热风扇'],
  ['psu', '电源模块'],
  ['disk', 'NVMe 硬盘'],
]
const accelerated: [Piece, string][] = [
  ['gpu', 'GPU 模组'],
  ['nv', 'NVSwitch'],
  ['fan', '散热风扇'],
  ['disk', 'NVMe 硬盘'],
]

const rear: [Piece, string][] = [
  ['nic', '网络接口'],
  ['pcie', 'PCIe 扩展'],
  ['cable', '内部线缆'],
]

function Axes() {
  return (
    <svg className="axes" viewBox="-51 -51 102 102" aria-hidden>
      {['#ff6357', '#57df69', '#299ffd'].map((color, i) => (
        <g data-axis={i} key={color}>
          <line stroke={color} strokeWidth="3.5" markerEnd={'url(#arr' + i + ')'} />
          <defs>
            <marker id={'arr' + i} markerWidth="3" markerHeight="3" refX="2.3" refY="1.5" orient="auto">
              <path d="M0 0 3 1.5 0 3Z" fill={color} />
            </marker>
          </defs>
          <text textAnchor="middle" fontWeight={500} fontSize="13" fill="white">
            {'XYZ'[i]}
          </text>
        </g>
      ))}
    </svg>
  )
}

interface Props {
  machine: Machine
  state: ViewState
  change: (patch: Partial<ViewState>) => void
  select: (part: Part | null) => void
  full: boolean
  expand: () => void
}

export default function Workbench({ machine, state, change, select, full, expand }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null)
  const [error, setError] = useState(false)
  const zoomTo = (zoom: number) => change({ zoom: Math.round(Math.min(260, Math.max(50, zoom))) })
  const { zoom, exploded, isolate, labels, spinning } = state
  const toggleFull = full ? '退出全屏' : '全屏查看'
  const spin = spinning ? '暂停旋转' : '自动旋转'

  useEffect(() => {
    try {
      viewer.current = createViewer(host.current!, machine, state, {
        select,
        zoomTo,
        stop: () => change({ spinning: false }),
      })
      return () => viewer.current?.dispose()
    } catch (err) {
      console.error(err)
      setError(true)
    }
  }, [machine, select, change])
  useEffect(() => {
    viewer.current?.update(state)
  }, [state])

  return (
    <>
      <div className="stage" ref={host}>
        <canvas aria-label="服务器三维模型，可拖动旋转、滚轮缩放、点击组件" />
        {error && (
          <div className="notice">
            三维视图需要 WebGL 2。请在浏览器中开启硬件加速后刷新。
            <br />
            你仍可浏览组件目录和互连拓扑。
          </div>
        )}
        {!error &&
          [...(machine.gpu ? accelerated : standard), ...rear].map(([id, text]) => (
            <button
              key={id}
              className="marker"
              data-piece={id}
              onClick={() => select(id === 'sink' ? 'cpu' : (id as Part))}
            >
              <span>{text}</span>
              <svg width="1" height="1" aria-hidden>
                <polyline fill="none" />
              </svg>
              <i />
            </button>
          ))}
        <Axes />
      </div>
      <div className="view-actions">
        {!isolate && (
          <button
            onClick={() => change({ labels: !labels })}
            aria-pressed={labels}
            aria-label="标注"
            className="label-switch"
          >
            {labels ? <Tag /> : <Tags />}
            <span>标注</span>
          </button>
        )}
        <button onClick={expand} aria-label={toggleFull} title={toggleFull}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="dock">
        <button
          className="primary"
          onClick={() => {
            if (isolate) change({ isolate: false, zoom: 100 })
            else {
              select(null)
              change({ exploded: !exploded, zoom: 100, spinning: false })
            }
          }}
        >
          {exploded || isolate ? <Box /> : <Layers />}
          {isolate ? '返回整机' : exploded ? '组装整机' : '拆解整机'}
        </button>
        <em />
        <button aria-label="缩小" title="缩小" disabled={zoom === 50} onClick={() => zoomTo(zoom - 10)}>
          <Minus />
        </button>
        <button className="zoom" title="恢复缩放" onClick={() => zoomTo(100)}>
          {zoom}%
        </button>
        <button aria-label="放大" title="放大" disabled={zoom === 260} onClick={() => zoomTo(zoom + 10)}>
          <Plus />
        </button>
        <em />
        <button
          aria-pressed={spinning}
          title={spin}
          aria-label={spin}
          onClick={() => change({ spinning: !spinning })}
        >
          {spinning ? <Pause /> : <Orbit />}
        </button>
        <button
          title="重置视角"
          aria-label="重置视角"
          onClick={() => change({ zoom: 100, spinning: false, reset: state.reset + 1 })}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="tips">
        <Mouse />
        拖动旋转<span>滚轮缩放</span>
      </div>
    </>
  )
}
