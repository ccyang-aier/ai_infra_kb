import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { ChevronDown, CircleHelp, List, Search } from 'lucide-react'
import { machines, titleOf, typeOf, units, type Machine, type Part } from './catalog'
import { Help, MachineMenu, SearchBox, SidePanel } from './Panels'
import { Compare, Topology } from './Architecture'
import type { ViewState } from './scene/viewer'
import '@fontsource-variable/inter/index.css'
import { WorkspacePicker } from './WorkspacePicker'
import './style.css'

const Workbench = lazy(() => import('./Workbench'))
const initial: ViewState = {
  separation: 0,
  pan: false,
  single: true,
  view: 'overview',
  isolate: false,
  spinning: false,
  zoom: 100,
  reset: 0,
  selected: null,
  labels: true,
}
type Popup = 'help' | 'search' | 'machines' | null

function App() {
  const [machine, setMachine] = useState(machines[0])
  const [tab, setTab] = useState(0)
  const [state, setState] = useState(initial)
  const [popup, setPopup] = useState<Popup>(null)
  const [collapsed, collapse] = useState(false)
  const [full, setFull] = useState(false)
  const [route, setRoute] = useState(0)
  const change = useCallback((patch: Partial<ViewState>) => setState((s) => ({ ...s, ...patch })), [])
  const close = () => setPopup(null)
  const select = useCallback(
    (selected: Part | null) => {
      const covered =
        selected &&
        (selected === 'board' ||
          selected === 'cable' ||
          (machine.gpu && !['gpu', 'disk', 'fan'].includes(selected)))
      setState((s) => ({
        ...s,
        selected,
        isolate: false,
        view: covered || s.isolate ? 'overview' : s.view,
        zoom: s.isolate || covered ? 100 : s.zoom,
        separation: covered ? 100 : s.separation,
        spinning: false,
      }))
      if (selected) {
        collapse(false)
        setFull(false)
      }
    },
    [machine],
  )
  function choose(m: Machine) {
    setMachine(m)
    setState(initial)
    setRoute(0)
    setTab(0)
    collapse(false)
    setFull(false)
    close()
  }
  function navigate(i: number) {
    if (i === tab) return
    setTab(i)
    change({ spinning: false, isolate: false, selected: null, zoom: 100 })
    close()
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPopup('search')
      }
      if (e.key === 'Escape' && document.querySelector(':popover-open')) return
      if (e.key === 'Escape' && !popup) {
        if (full) setFull(false)
        else if (state.isolate) change({ isolate: false, zoom: 100 })
        else select(null)
      } else if (e.key === 'Escape' && popup === 'machines') close()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [full, popup, state.isolate, change, select])
  const selected = state.selected
  const showPanel = !collapsed && !full
  return (
    <div className={'app' + (full ? ' full' : '')}>
      {!full && (
        <header>
          <div className="brand">
            <img alt="" src="./layers.svg" />
            Server Atlas
          </div>
          <WorkspacePicker current={tab} navigate={navigate} />
          <div className="utilities">
            <button className="search" aria-label="搜索组件" onClick={() => setPopup('search')}>
              <Search />
              <span>搜索组件</span>
              <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd>
            </button>
            <button aria-label="操作指南" title="操作指南" onClick={() => setPopup('help')}>
              <CircleHelp />
            </button>
          </div>
        </header>
      )}
      {tab === 2 ? (
        <Compare choose={choose} />
      ) : (
        <div className="workspace">
          <main className={'main' + (tab === 1 ? ' map' : state.zoom > 115 || state.pan ? ' magnified' : '')}>
            <div className={'machine' + (titleOf(machine).length > 21 ? ' long' : '')}>
              <h1>
                <button onClick={() => setPopup('machines')} aria-expanded={popup === 'machines'}>
                  {titleOf(machine)}
                  <ChevronDown />
                </button>
              </h1>
              <div className="subhead">
                {typeOf(machine)}
                <span />
                {units(machine)} 机架式
                <span />
                {machine.gpu ? '8 × NVIDIA ' + machine.gpu : '双路 ' + machine.cpu}
              </div>
            </div>
            {popup === 'machines' && <MachineMenu current={machine} choose={choose} close={close} />}
            {tab === 0 ? (
              <Suspense fallback={<div className="notice">正在加载三维模型…</div>}>
                <Workbench
                  key={machine.id}
                  machine={machine}
                  state={state}
                  change={change}
                  select={select}
                  full={full}
                  expand={() => setFull(!full)}
                />
              </Suspense>
            ) : (
              <Topology machine={machine} route={route} setRoute={setRoute} selected={selected} select={select} />
            )}
            {!showPanel && !full && (
              <button className="open-directory" onClick={() => collapse(false)}>
                <List />
                组件目录
              </button>
            )}
          </main>
          {showPanel && (
            <SidePanel
              machine={machine}
              selected={selected}
              select={select}
              collapse={() => collapse(true)}
              isolate={state.isolate}
              focus={() => {
                setTab(0)
                change({
                  isolate: !state.isolate,
                  single: true,
                  pan: false,
                  view: 'overview',
                  zoom: 100,
                  spinning: false,
                })
              }}
              topology={() => {
                setTab(1)
                setRoute(
                  selected === 'gpu' || selected === 'nv'
                    ? 4
                    : selected === 'nic'
                      ? 3
                      : selected === 'disk' || selected === 'pcie' || selected === 'cable'
                        ? 2
                        : 1,
                )
                select(null)
              }}
            />
          )}
        </div>
      )}
      {popup === 'search' && (
        <SearchBox
          machine={machine}
          select={(p) => {
            setTab(0)
            select(p)
          }}
          choose={choose}
          close={close}
        />
      )}
      {popup === 'help' && <Help machine={machine} close={close} />}
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
root.render(<App />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
