import { Check, ChevronsUpDown } from 'lucide-react'

const modes = [
  ['结构探索', '旋转、拆解和查看部件'],
  ['互连拓扑', '追踪内存与设备之间的数据流'],
  ['机型对比', '并排查看服务器规格'],
] as const

function Preview({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 64 46"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinejoin="round"
      aria-hidden
    >
      {index === 0 ? (
        [18, 10, 2].map((y, i) => (
          <g key={y} transform={`translate(0 ${y})`}>
            <path d="M7 10 36 3 57 11 28 19Z" fill={i === 2 ? '#e2ebfb' : '#fff'} />
            <path d="M7 10v5l21 8v-4z" fill="#b9cbed" />
            <path d="M28 19v4l29-8v-4z" fill="#799bde" />
            <path d="m34 19 9-2" stroke="white" />
          </g>
        ))
      ) : index === 1 ? (
        <g>
          <path d="M15 11h34M15 11v24h34V11M32 11v24" stroke="#6688bd" />
          {[11, 35].flatMap((y) =>
            [15, 49].map((x) => (
              <rect key={x + '-' + y} x={x - 8} y={y - 6} width="16" height="12" rx="3" fill="#f8fbff" />
            )),
          )}
          <rect x="25" y="17" width="14" height="12" rx="3" fill="#89aaed" />
        </g>
      ) : (
        [7, 34].map((x, i) => (
          <g key={x} transform={`translate(${x} 6)`}>
            <rect width="22" height="34" rx="3" fill={i === 0 ? '#fff' : '#e2ebfb'} />
            <path d="M0 9h22M5 15h12M5 21h9M5 27h11" />
            <path d="M4 5h7" stroke="#4577de" strokeWidth="2.5" />
          </g>
        ))
      )}
    </svg>
  )
}

export function WorkspacePicker({ current, navigate }: { current: number; navigate: (index: number) => void }) {
  return (
    <nav aria-label="工作区">
      <button className="mode-trigger" popoverTarget="modes" title="切换工作区">
        {modes[current][0]} <ChevronsUpDown />
      </button>
      <div id="modes" popover="auto">
        {modes.map(([name, desc], i) => (
          <button
            key={name}
            aria-label={name}
            aria-current={current === i ? 'page' : undefined}
            onClick={(event) => {
              event.currentTarget.parentElement?.hidePopover()
              navigate(i)
            }}
          >
            <Preview index={i} />
            <span>
              {name}
              <small>{desc}</small>
            </span>
            {i === current && <Check />}
          </button>
        ))}
      </div>
    </nav>
  )
}
