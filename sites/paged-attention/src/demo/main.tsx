import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowUpRight,
  Box,
  BookOpen,
  Columns2,
  ChartGantt,
  Layers,
  ChartNoAxesColumn,
  ChevronDown,
  LayoutGrid,
  Maximize,
  Minimize,
  Monitor,
  Network,
  PanelsTopLeft,
  Pause,
  PenLine,
  Play,
  Repeat2,
  RotateCcw,
  StepBack,
  StepForward,
} from 'lucide-react'
import { frame, lengths, names, story, two, type Frame } from './story'
import { Scene } from './Scenes'
import logo from '../../layers.svg'
import '@fontsource-variable/inter'
import './demo.css'
import './plates.css'

const icons = [Box, PenLine, Monitor, ChartNoAxesColumn, Network, BookOpen, Columns2, ChartGantt, Layers]
const themes = ['keys', 'paper', 'scope', 'print', 'network', 'journal', 'contrast', 'slices', 'axon']
const styleHints = [
  '看积木落入空位',
  '沿着笔迹理解映射',
  '检查块池和队列',
  '比较两种分配结果',
  '跟踪数据的流向',
  '沿箭头核对逻辑块、块表与物理块',
  '在同一份显存上比较两种分配方式',
  '逐列看每次写入如何改变显存',
  '沿着立体图看数据落在哪一块',
]
const speedOptions = [0.5, 1, 1.5, 2]
const wantsMotion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
const duration = 3600
const original = [0, 1, 2, 3, 4]
const research = [5, 6, 7, 8, 1]
function route() {
  const hash = location.hash
  const id =
    hash === '#baseline' ? 1 : hash === '#all' ? 0 : /^#[1-9]$/.test(hash) ? Number(hash.slice(1)) - 1 : 5
  return { id, second: id >= 5 || hash === '#baseline', all: hash === '#all' || hash === '#papers' }
}

function usePlayer() {
  const [n, setN] = useState(10)
  const [step, go] = useState(() => (route().second ? story(10).steps.length - 1 : 0))
  const [playing, play] = useState(wantsMotion)
  const [loop, repeat] = useState(true)
  const [speed, rate] = useState(1)
  const [hidden, background] = useState(document.hidden)
  const elapsed = useRef(0)
  const track = useRef<HTMLDivElement>(null)
  const [reading, setReading] = useState(-1)
  const f = frame(n, step, reading)
  const max = f.steps.length - 1
  const running = playing && !hidden
  function reset() {
    setReading(-1)
    elapsed.current = 0
    track.current?.style.setProperty('--progress', '0%')
  }
  function seek(index: number, keep = false) {
    reset()
    if (!keep) play(false)
    go(Math.max(0, Math.min(max, index)))
  }
  function change(length: number) {
    reset()
    const next = story(length)
    go(f.final ? next.steps.length - 1 : Math.min(step, next.steps.length - 2))
    setN(length)
  }
  function toggle() {
    if (!playing && f.final && elapsed.current === 0) seek(0, true)
    play(!playing)
  }
  useEffect(() => {
    const visibility = () => background(document.hidden)
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    let raf: number
    let prevRead = -1
    function tick(now: number) {
      elapsed.current += Math.min(150, now - last) * speed
      last = now
      const pct = Math.min(1, elapsed.current / duration)
      track.current?.style.setProperty('--progress', pct * 100 + '%')
      if (step === max) {
        const currentRead = Math.floor(pct * f.count)
        if (currentRead !== prevRead) {
          setReading(currentRead)
          prevRead = currentRead
        }
      }
      if (pct < 1) raf = requestAnimationFrame(tick)
      else {
        reset()
        if (step === max && !loop) play(false)
        else go((step + 1) % (max + 1))
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [step, max, loop, running, speed, n])
  return {
    f,
    n,
    step,
    playing,
    running,
    loop,
    repeat,
    speed,
    rate,
    track,
    seek,
    change,
    toggle,
    restart: () => {
      seek(0, true)
      play(true)
    },
  }
}
type Player = ReturnType<typeof usePlayer>

function Caption({ f }: { f: Frame }) {
  const [, title, detail] = f.steps[f.step]
  return (
    <div className="caption">
      <div className="counter">
        {two(f.step + 1)}
        <span> / {two(f.steps.length)}</span>
      </div>
      <div>
        <h2>{title}</h2>
        <p>{detail}</p>
      </div>
    </div>
  )
}

function Transport({ player: p, large, expand }: { player: Player; large: boolean; expand: () => void }) {
  const { f, step } = p
  const scrubbing = useRef(false)
  return (
    <div className="deck">
      <div
        className="timeline"
        ref={p.track}
        onPointerDown={(e) => {
          if (e.button === 0) {
            scrubbing.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            const i = Math.floor(
              ((e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.clientWidth) *
                f.steps.length,
            )
            p.seek(i)
          }
        }}
        onPointerMove={(e) => {
          if (scrubbing.current) {
            const i = Math.floor(
              ((e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.clientWidth) *
                f.steps.length,
            )
            if (i !== step) p.seek(i)
          }
        }}
        onLostPointerCapture={() => {
          scrubbing.current = false
        }}
      >
        {f.steps.map(([name], i) => (
          <button
            key={i}
            className={i < step ? 'done' : i === step ? 'now' : ''}
            onClick={(e) => {
              if (e.detail === 0) p.seek(i)
            }}
            aria-current={step === i ? 'step' : undefined}
            aria-label={name}
          >
            <span />
            <em>{name}</em>
          </button>
        ))}
      </div>
      <div className="controls">
        <div className="core">
          <button title="从头播放" aria-label="从头播放" onClick={p.restart}>
            <RotateCcw />
          </button>
          <button title="上一步（←）" aria-label="上一步" disabled={!step} onClick={() => p.seek(step - 1)}>
            <StepBack />
          </button>
          <button
            className="play"
            title={p.playing ? '暂停（空格）' : '播放（空格）'}
            aria-label={p.playing ? '暂停' : '播放'}
            onClick={p.toggle}
          >
            {p.playing ? <Pause /> : <Play />}
          </button>
          <button title="下一步（→）" aria-label="下一步" disabled={f.final} onClick={() => p.seek(step + 1)}>
            <StepForward />
          </button>
        </div>
        <span className="current">{p.playing ? '自动播放中' : '已暂停'}</span>
        <div className="aux">
          <button
            title={p.loop ? '关闭循环' : '开启循环'}
            aria-label="循环播放"
            aria-pressed={p.loop}
            onClick={() => p.repeat(!p.loop)}
          >
            <Repeat2 />
          </button>
          <label className="select" title="播放速度">
            <select aria-label="播放速度" value={p.speed} onChange={(e) => p.rate(Number(e.target.value))}>
              {speedOptions.map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button
            title={large ? '退出放大（Esc）' : '放大演示'}
            aria-label={large ? '退出放大' : '放大演示'}
            onClick={expand}
          >
            {large ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </div>
  )
}

function StyleName({ id }: { id: number }) {
  const Icon = icons[id]
  return (
    <>
      <i>
        <Icon />
      </i>
      <span>{two(id + 1)}</span>
      {names[id]}
    </>
  )
}

function App() {
  const [{ id, second, all }, navigate] = useState(route)
  const visible = second ? research : original
  const [large, zoom] = useState(false)
  const player = usePlayer()
  const { f } = player
  function pick(i: number, group = i === 1 || i < 0 ? second : i >= 5) {
    const nextId = i >= 0 ? i : group === second ? id : group ? 5 : 0
    navigate({ id: nextId, second: group, all: i < 0 })
    const hash = i < 0 ? (group ? '#papers' : '#all') : group && i === 1 ? '#baseline' : '#' + (i + 1)
    history.replaceState(null, '', hash)
    window.scrollTo(0, 0)
  }
  function expand() {
    if (all) pick(id)
    zoom(!large)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const hash = () => {
      navigate(route())
      zoom(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape') zoom(false)
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        player.seek(player.step + (e.key === 'ArrowRight' ? 1 : -1))
      }
      if (
        e.code === 'Space' &&
        (!(e.target instanceof HTMLButtonElement) || !e.target.matches(':focus-visible'))
      ) {
        e.preventDefault()
        if (!e.repeat) player.toggle()
      }
      if (/^[1-9]$/.test(e.key)) pick(+e.key - 1)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('hashchange', hash)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('hashchange', hash)
    }
  })
  const style = { '--speed': player.speed } as CSSProperties
  return (
    <div
      className={'demo ' + (large ? 'large ' : '') + (all ? 'all ' : themes[id]) + (second ? ' research' : '')}
      style={style}
    >
      <header>
        <div className="wrap">
          <div className="brand">
            <img src={logo} alt="" />
            AI Infra
          </div>
          <span>PagedAttention</span>
          <button className="groupSwitch" onClick={() => pick(all ? -1 : second ? 0 : 5, !second)}>
            {second ? '第一组 01–05' : '新方案 06–09'}
          </button>
          <a href="./index.html#fragmentation">
            <ArrowLeft />
            返回正文
          </a>
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <h1>{second ? '论文插图风格预览' : '交互图解风格预览'}</h1>
          <button className="mode" onClick={() => pick(all ? id : -1)}>
            {all ? <PanelsTopLeft /> : <LayoutGrid />}
            {all ? '单独预览' : '同步对比'}
          </button>
        </div>
        {!all && (
          <nav aria-label="选择图解风格">
            {visible.map((i) => (
              <button
                key={i}
                title={styleHints[i]}
                className={themes[i]}
                onClick={() => pick(i)}
                aria-pressed={i === id}
              >
                <StyleName id={i} />
              </button>
            ))}
          </nav>
        )}
        <div className="options">
          <h3>显存碎片与分页分配</h3>
          <label>
            请求长度
            <div className="select">
              <select
                value={player.n}
                aria-label="请求长度"
                onChange={(e) => player.change(Number(e.target.value))}
              >
                {lengths.map((n) => (
                  <option key={n} value={n}>
                    {n} 格
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </label>
        </div>
        {all ? (
          <div className="gallery">
            {visible.map((i) => (
              <button
                key={i}
                className={'tile ' + themes[i]}
                onClick={() => pick(i)}
                aria-label={'单独查看' + names[i]}
              >
                <div>
                  <StyleName id={i} />
                  <ArrowUpRight />
                </div>
                <Scene styleId={i} f={f} running={player.running} />
              </button>
            ))}
          </div>
        ) : (
          <section className="stage" aria-label={names[id]}>
            <button
              className="surface"
              aria-label={player.playing ? '点击画面暂停' : '点击画面播放'}
              onClick={player.toggle}
            >
              <Scene styleId={id} f={f} running={player.running} />
            </button>
            <Caption f={f} />
            <Transport player={player} large={large} expand={expand} />
          </section>
        )}
        {all && (
          <div className="shared">
            <div className="sharedTitle">
              <LayoutGrid />
              同步播放<span>点击任一图解放大</span>
            </div>
            <Caption f={f} />
            <Transport player={player} large={large} expand={expand} />
          </div>
        )}
        {!all && (
          <footer>
            按 1–9 切换风格
            <span />
            点击画面或按空格播放、暂停
            <span />
            方向键切步
          </footer>
        )}
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
