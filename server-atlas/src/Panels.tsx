import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronRight, Focus, Link2, PanelRightClose, Search, X } from 'lucide-react'
import {
  allParts,
  lesson,
  machines,
  partsOf,
  subtitles,
  titleOf,
  titles,
  typeOf,
  units,
  type Machine,
  type Part,
} from './catalog'

export function Thumb({ part, machine }: { part: Part; machine: Machine }) {
  const variant =
    part === 'cpu' && machine.cpu.startsWith('AMD')
      ? 0
      : part === 'gpu' && machine.gpu === 'H200'
        ? 1
        : part === 'nic' && machine.gpu
          ? 2
          : -1
  if (variant >= 0)
    return <span className="thumb variant" aria-hidden style={{ backgroundPosition: variant * 50 + '% 50%' }} />
  const index = allParts.indexOf(part)
  const x = (index % 3) * 50
  const y = (Math.floor(index / 3) * 100) / 3
  return <span className="thumb" aria-hidden style={{ backgroundPosition: x + '% ' + y + '%' }} />
}

export function Source({ machine }: { machine: Machine }) {
  return (
    <a href={machine.source} target="_blank" rel="noreferrer">
      原厂资料
      <ArrowUpRight />
    </a>
  )
}

interface PanelProps {
  machine: Machine
  selected: Part | null
  select: (p: Part | null) => void
  collapse: () => void
  isolate?: boolean
  focus: () => void
  topology: () => void
}

export function SidePanel({ machine, selected, select, collapse, isolate, focus, topology }: PanelProps) {
  const desc = subtitles(machine)
  const parts = partsOf(machine)
  if (!selected)
    return (
      <aside>
        <div className="rail-heading">
          <h2>组件目录</h2>
          <span>{parts.length}</span>
          <button title="收起目录" aria-label="收起目录" onClick={collapse}>
            <PanelRightClose />
          </button>
        </div>
        <div className="catalog" style={{ '--count': parts.length } as React.CSSProperties}>
          {parts.map((p) => (
            <button key={p} onClick={() => select(p)}>
              <Thumb part={p} machine={machine} />
              <span className="entry">
                <b>{titles[p]}</b>
                <small>{desc[p]}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </aside>
    )
  const data = lesson(machine, selected)
  return (
    <aside className="details" key={selected}>
      <div className="rail-heading">
        <button onClick={() => select(null)}>
          <ArrowLeft />
          组件目录
        </button>
        <button onClick={() => select(null)} aria-label="关闭详情" title="关闭详情">
          <X />
        </button>
      </div>
      <article>
        <div className="part-heading">
          <Thumb part={selected} machine={machine} />
          <div>
            <h2>{titles[selected]}</h2>
            <small>{desc[selected]}</small>
          </div>
        </div>
        <p>{data.intro}</p>
        <div className="part-actions">
          <button className="primary" onClick={focus}>
            <Focus />
            {isolate ? '返回整机' : '单独查看'}
          </button>
          <button onClick={topology}>
            <Link2 />
            互连拓扑
          </button>
        </div>
        <dl>
          {data.specs.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <h3>{data.principle[0]}</h3>
        <p>{data.principle[1]}</p>
        <h3>观察要点</h3>
        <p>{data.observe}</p>
        <h3>相关组件</h3>
        <div className="related">
          {data.related.map((p) => (
            <button key={p} onClick={() => select(p)}>
              {titles[p]}
              <ChevronRight />
            </button>
          ))}
        </div>
        <div className="footnote">
          教学示意 · {machine.note} <Source machine={machine} />
        </div>
      </article>
    </aside>
  )
}

export function Modal({ children, close, name }: { children: ReactNode; close: () => void; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={name}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">{children}</div>
    </dialog>
  )
}

export function SearchBox({
  machine,
  select,
  choose,
  close,
}: {
  machine: Machine
  select: (p: Part) => void
  choose: (m: Machine) => void
  close: () => void
}) {
  const [q, setQ] = useState('')
  const desc = subtitles(machine)
  const word = q.trim().toLowerCase()
  const matches = partsOf(machine).filter((p) =>
    (titles[p] + desc[p] + lesson(machine, p).keywords).toLowerCase().includes(word),
  )
  const machinesFound = machines.filter((m) =>
    (titleOf(m) + typeOf(m) + m.cpu + (m.gpu ?? '')).toLowerCase().includes(word),
  )
  const jump = (p: Part) => {
    select(p)
    close()
  }
  return (
    <Modal close={close} name="搜索组件与机型">
      <div className="searchbox">
        <Search />
        <input
          autoFocus
          placeholder="搜索组件、知识点或机型"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (matches[0]) jump(matches[0])
              else if (machinesFound[0]) choose(machinesFound[0])
            }
          }}
        />
        <button onClick={close} aria-label="关闭搜索">
          <X />
        </button>
      </div>
      <div className="results" key={q}>
        {!!matches.length && <small>{titleOf(machine)} · 组件</small>}
        {matches.map((p) => (
          <button key={p} onClick={() => jump(p)}>
            <Thumb part={p} machine={machine} />
            {titles[p]}
            <small>{desc[p]}</small>
            <ChevronRight />
          </button>
        ))}
        {!!machinesFound.length && <small>切换机型</small>}
        {machinesFound.map((m) => (
          <button key={m.id} onClick={() => choose(m)}>
            {titleOf(m)}
            <ChevronRight />
          </button>
        ))}
        {!machinesFound.length && !matches.length && <p>未找到匹配项，试试 NUMA、PCIe 或 H100。</p>}
      </div>
    </Modal>
  )
}

export function Help({ machine, close }: { machine: Machine; close: () => void }) {
  return (
    <Modal close={close} name="操作指南">
      <div className="help">
        <button onClick={close} aria-label="关闭指南">
          <X />
        </button>
        <h2>操作指南</h2>
        <h3>从整机到组件</h3>
        <p>
          点击顶部工作区名称切换结构探索、互连拓扑和机型对比。点击机型名称切换服务器。通过「视角」切换透视、俯视、正面或背面。拖动模型旋转，滚轮以指针为中心缩放，按住
          Shift
          或右键拖动平移。触屏可双指缩放和平移。拖动底部刻度尺可调节拆解程度。点击「拆解整机」分离各层，再点零件、标注或目录查看讲解。用「单独查看」隐藏其他组件。内存、硬盘等部件可在单件特写与整组之间切换。
        </p>
        <h3>追踪数据路径</h3>
        <p>
          进入「互连拓扑」选择访问场景，沿高亮路径查看各节点。按 Ctrl / ⌘ + K 搜索知识点，按 Esc
          退出当前详情或全屏视图。
        </p>
        <h3>{titleOf(machine)}</h3>
        <p>{machine.note}</p>
        <p>三维结构、位置、网口和线缆为简化教学示意。图标代表组件类别，实际布局与支持的配置以厂商资料为准。</p>
        <Source machine={machine} />
      </div>
    </Modal>
  )
}

export function MachineMenu({
  current,
  choose,
  close,
}: {
  current: Machine
  choose: (m: Machine) => void
  close: () => void
}) {
  return (
    <>
      <div className="backdrop" onClick={close} />
      <div className="model-picker">
        {machines.map((m) => (
          <button key={m.id} aria-pressed={current === m} onClick={() => choose(m)}>
            <span>
              {titleOf(m)}
              <small>
                {typeOf(m)} · {units(m)} · {m.gpu ? '8 × ' + m.gpu : m.cpu}
              </small>
            </span>
            {current === m ? <i /> : <ChevronRight />}
          </button>
        ))}
      </div>
    </>
  )
}
