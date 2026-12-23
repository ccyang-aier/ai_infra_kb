import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Hand,
  Boxes,
  Maximize,
  Minimize,
  Minus,
  Mouse,
  Orbit,
  Pause,
  Plus,
  RotateCcw,
  ChevronDown,
  View,
  ScanLine,
  FlipVertical2,
} from 'lucide-react'
import type { Machine, Part } from './catalog'
import type { Piece } from './scene/assembly'
import { createViewer, type CameraView, type ViewState } from './scene/viewer'

const views = [
  ['overview', '透视', Box],
  ['top', '俯视', View],
  ['front', '正面', ScanLine],
  ['rear', '背面', FlipVertical2],
] as const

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
      {['#ee665f', '#20a883', '#3672eb'].map((color, i) => (
        <g data-axis={i} key={color}>
          <line stroke={color} strokeWidth="3.5" markerEnd={'url(#arr' + i + ')'} />
          <defs>
            <marker id={'arr' + i} markerWidth="3" markerHeight="3" refX="2.3" refY="1.5" orient="auto">
              <path d="M0 0 3 1.5 0 3Z" fill={color} />
            </marker>
          </defs>
          <text textAnchor="middle" fontWeight={500} fontSize="13" fill="#647086">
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
  const menu = useRef<HTMLDivElement>(null)
  const viewer = useRef<ReturnType<typeof createViewer> | null>(null)
  const [error, setError] = useState(false)
  const zoomTo = (zoom: number) => change({ zoom: Math.round(Math.min(800, Math.max(50, zoom))) })
  const { zoom, separation, isolate, labels, spinning, pan } = state
  const adjust = (amount: number) => {
    if (state.selected) select(null)
    change({
      separation: amount,
      spinning: false,
      ...(state.view !== 'overview' || separation === 0 || amount === 0
        ? { view: 'overview', zoom: 100, reset: state.reset + 1 }
        : {}),
    })
  }
  const toggleFull = full ? '退出全屏' : '全屏查看'
  const setView = (view: CameraView) =>
    change({ view, reset: state.reset + 1, spinning: false, pan: false, zoom: 100 })
  const spin = spinning ? '暂停旋转' : '自动旋转'

  useEffect(() => {
    const hideMenu = () => menu.current?.hidePopover()
    window.addEventListener('resize', hideMenu)
    return () => window.removeEventListener('resize', hideMenu)
  }, [])

  useEffect(() => {
    try {
      setError(false)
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
        <canvas data-pan={pan} aria-label="服务器三维模型，可拖动旋转、滚轮缩放、点击组件" />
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
              aria-label={text}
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
        {isolate &&
          state.selected &&
          ['cpu', 'ram', 'disk', 'gpu', 'pcie', 'psu', 'fan'].includes(state.selected) && (
            <button
              className="sample-toggle"
              onClick={() =>
                change({ single: !state.single, zoom: 100, reset: state.reset + 1, pan: false, spinning: false })
              }
            >
              {state.single ? <Boxes /> : <Box />}
              {state.single ? '查看整组' : '单件特写'}
            </button>
          )}
        {!isolate && (
          <>
            <button
              popoverTarget="camera-views"
              title="切换视角"
              aria-label="切换视角"
              className="view-picker"
              onClick={(e) => {
                const { left, bottom } = e.currentTarget.getBoundingClientRect()
                if (menu.current) {
                  menu.current.style.left = left + 'px'
                  menu.current.style.top = bottom + 'px'
                }
              }}
            >
              <Box />
              <span>视角</span>
              <ChevronDown />
            </button>
            <div ref={menu} id="camera-views" popover="auto">
              {views.map(([view, name, Icon]) => (
                <button
                  key={view}
                  onClick={(e) => {
                    e.currentTarget.parentElement?.hidePopover()
                    setView(view)
                  }}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </div>
            <button
              onClick={() => change({ labels: !labels })}
              aria-pressed={labels}
              aria-label="标注"
              className="label-switch"
            >
              <span>标注</span>
              <i aria-hidden />
            </button>
          </>
        )}
        <button onClick={expand} aria-label={toggleFull} title={toggleFull}>
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="dock" role="group" aria-label="模型操作">
        <button
          className="assembly-control"
          onClick={() =>
            isolate ? change({ isolate: false, zoom: 100, pan: false }) : adjust(separation ? 0 : 100)
          }
        >
          <svg viewBox="0 0 28 28" fill="none" aria-hidden>
            {[1, 0, -1].map((i) => (
              <g key={i} transform={`translate(0 ${i * (3.4 + separation * 0.035)})`}>
                <path d="m2 13 12-5.6L26 13v2l-12 5.6L2 15Z" fill="#758cb2" stroke="#1b2331" strokeWidth="1.1" />
                <path d="m2 13 12-5.6L26 13l-12 5.6Z" fill={i === -1 ? '#f6faff' : '#acc8fa'} />
              </g>
            ))}
          </svg>
          {isolate ? '返回整机' : separation ? '组装整机' : '拆解整机'}
        </button>
        {!isolate && (
          <input
            type="range"
            className="separation"
            aria-label="拆解程度"
            title="拖动调节拆解程度"
            min="0"
            max="100"
            value={separation}
            onChange={(e) => adjust(e.target.valueAsNumber)}
          />
        )}
        <em />
        <button
          aria-label="缩小"
          title="缩小"
          disabled={zoom === 50}
          onClick={() => zoomTo(zoom - (zoom > 200 ? 50 : 10))}
        >
          <Minus />
        </button>
        <button className="zoom" title="恢复缩放" onClick={() => zoomTo(100)}>
          {zoom}%
        </button>
        <button
          aria-label="放大"
          title="放大"
          disabled={zoom === 800}
          onClick={() => zoomTo(zoom + (zoom >= 200 ? 50 : 10))}
        >
          <Plus />
        </button>
        <em />
        <button
          aria-label="平移"
          title="平移 · 也可按住 Shift 拖动"
          aria-pressed={pan}
          onClick={() => change({ pan: !pan, spinning: false })}
        >
          <Hand />
        </button>
        <button
          aria-pressed={spinning}
          title={spin}
          aria-label={spin}
          onClick={() => change({ spinning: !spinning })}
        >
          {spinning ? <Pause /> : <Orbit />}
        </button>
        <button title="重置视角" aria-label="重置视角" onClick={() => setView('overview')}>
          <RotateCcw />
        </button>
      </div>
      <div className="tips">
        <Mouse />
        {pan ? '拖动平移' : '拖动旋转'}
        <span>滚轮缩放</span>
      </div>
    </>
  )
}
