import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUp, ChevronRight, Clock3, List, Moon, PanelsTopLeft, Sun, X } from 'lucide-react'
import { Article } from './Article'
import { chapters } from './guide'
import logo from '../layers.svg'
import cover from './paging.png'
import '@fontsource-variable/inter'
import './style.css'

function preference(key: string) {
  try {
    return localStorage.getItem('reading-' + key)
  } catch {
    return null
  }
}

function Reader() {
  const [dark, theme] = useState(() => preference('dark') === 'true')
  const [size, font] = useState(() => Number(preference('size')) || 17)
  const [menu, show] = useState('')
  const [active, select] = useState(0)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.style.setProperty('--text', size + 'px')
    try {
      localStorage.setItem('reading-dark', String(dark))
      localStorage.setItem('reading-size', String(size))
    } catch {
      /* Preferences still work for this visit. */
    }
  }, [dark, size])
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll('article section'))
    const root = document.documentElement
    const update = () => {
      const fraction = scrollY / Math.max(1, root.scrollHeight - innerHeight)
      root.style.setProperty('--read', String(Math.min(1, fraction)))
      let current = 0
      sections.forEach((s, i) => {
        if (s.getBoundingClientRect().top <= 140) current = i
      })
      select(fraction >= 0.999 ? sections.length - 1 : current)
    }
    const dismiss = (e: Event) => {
      if (!(e.target as Element).closest('.settings')) show('')
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show('')
    }
    const observer = new ResizeObserver(update)
    observer.observe(root)
    const hash = location.hash.slice(1)
    if (chapters.some(([id]) => id === hash)) document.getElementById(hash)?.scrollIntoView()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', key)
    update()
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('keydown', key)
      observer.disconnect()
    }
  }, [])
  const toc = (
    <nav aria-label="本文目录">
      <h3>
        <List />
        本文目录
      </h3>
      {chapters.map(([id, title], i) => (
        <a
          key={id}
          aria-current={i === active ? 'location' : undefined}
          href={'#' + id}
          onClick={() => show('')}
        >
          <span>{String(i + 1).padStart(2, '0')}</span>
          {title}
        </a>
      ))}
      <a className="top" href="#top" onClick={() => show('')}>
        <ArrowUp />
        回到顶部
      </a>
    </nav>
  )
  return (
    <>
      <header>
        <div className="wrap bar">
          <a href="#top" className="brand">
            <img src={logo} alt="" />
            AI Infra
          </a>
          <div className="crumb">
            大模型推理
            <ChevronRight />
            vLLM
          </div>
          <div className="settings">
            <button
              aria-label="阅读字号"
              aria-expanded={menu === 'font'}
              onClick={() => show(menu === 'font' ? '' : 'font')}
            >
              Aa
            </button>
            <button
              aria-label={dark ? '切换到浅色' : '切换到深色'}
              onClick={() => {
                theme(!dark)
                show('')
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="mobile"
              aria-label="本文目录"
              aria-expanded={menu === 'toc'}
              onClick={() => show(menu === 'toc' ? '' : 'toc')}
            >
              {menu === 'toc' ? <X /> : <List />}
            </button>
            {menu === 'font' && (
              <div className="popover">
                <span>正文字号</span>
                {[15, 17, 19, 21].map((n) => (
                  <button key={n} aria-pressed={size === n} onClick={() => font(n)}>
                    {n}
                  </button>
                ))}
              </div>
            )}
            {menu === 'toc' && <div className="popover mobile">{toc}</div>}
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="cover">
          <div>
            <h1>图解 PagedAttention</h1>
            <p>
              上下文越长，KV Cache 就越占显存。跟随一条推理请求，看 vLLM
              如何把缓存拆成小块，按需分配、共享和回收。
            </p>
            <div className="meta">
              <span>
                <Clock3 />约 15 分钟
              </span>
              <span>
                <PanelsTopLeft />
                10 个交互图解
              </span>
              <span>vLLM V1</span>
            </div>
          </div>
          <img src={cover} width="1536" height="1024" alt="连续的逻辑块映射到显存中分散的物理块" />
        </div>
        <div className="reading">
          <Article />
          <aside className="directory">{toc}</aside>
        </div>
      </main>
      <footer className="wrap">
        AI Infra　/　大模型推理
        <a href="#top">
          回到顶部 <ArrowUp />
        </a>
      </footer>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Reader />)
