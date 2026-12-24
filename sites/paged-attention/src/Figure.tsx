import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'

export function Figure({ title, n, children }: { title: string; n: number; children: ReactNode }) {
  const [key, reset] = useState(0)
  return (
    <figure>
      <figcaption>
        <span>图 {String(n).padStart(2, '0')}</span>
        <strong>{title}</strong>
        <button aria-label={'重置图 ' + n} title="恢复初始状态" onClick={() => reset(key + 1)}>
          <RotateCcw />
        </button>
      </figcaption>
      <div className="experiment" key={key}>
        {children}
      </div>
    </figure>
  )
}

export function Options({
  choices,
  value,
  onPick,
  label,
}: {
  choices: string[]
  value: number
  onPick: (i: number) => void
  label: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {choices.map((name, i) => (
        <button key={name} aria-pressed={value === i} onClick={() => onPick(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}

export function Range({
  name,
  value,
  min,
  max,
  onChange,
  unit = '',
  step = 1,
}: {
  name: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
  unit?: string
  step?: number
}) {
  return (
    <label className="range">
      <span>
        {name}{' '}
        <b>
          {value} {unit}
        </b>
      </span>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        style={{
          background:
            'linear-gradient(to right,var(--green) ' + ((value - min) * 100) / (max - min) + '%,var(--line) 0)',
        }}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  )
}
