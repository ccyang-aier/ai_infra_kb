import { useState } from 'react'
import { RotateCcw, Undo2 } from 'lucide-react'
import { Pool } from './pool'
import { Memory } from './Diagrams'

const initial = () => ({ state: new Pool(4).state, note: '接入 A 和 B，两条请求可以共享第一块。' })
const prompts = { A: 'ABCDEF', B: 'ABCDXY', C: 'JKLM' }
type Action = '接入' | '恢复' | '追加' | '结束' | '抢占'

export function Sandbox() {
  const [history, save] = useState([initial()])
  const [error, warn] = useState('')
  const { state, note } = history[history.length - 1]
  function perform(id: string, action: Action, input: string) {
    warn('')
    const pool = new Pool(4)
    pool.state = structuredClone(state)
    const row = state.rows[id]
    let message = id + ' · ' + action + '　'
    if (action === '结束' || action === '抢占') {
      pool.release(id, action === '抢占')
      message +=
        '归还 ' +
        (pool.state.queue.length - state.queue.length) +
        ' 块' +
        (action === '抢占' ? '，保留输入序列' : '，撤销块表')
    } else {
      const append = action === '追加'
      const text = append ? row.text + String(row.text.length % 10) : action === '恢复' ? row.text : input
      const hits = append ? [] : pool.lookup(text)
      const compute = append ? 1 : text.length - 4 * hits.length
      if (!pool.schedule(id, text)) {
        warn('空闲容量不足，' + id + ' 本轮未执行。试试结束或抢占另一个请求。')
        return
      }
      message +=
        (append ? '写入尾部' : '命中 ' + hits.length + ' 块') +
        '，新算 ' +
        compute +
        ' 格，空闲 ' +
        pool.state.queue.length +
        ' 块'
    }
    save([...history, { state: pool.state, note: message }])
  }
  return (
    <div className="sandbox">
      <p>
        每次只执行所选操作。块池有 4 个可用块，开启整块前缀缓存。试试让 A、B、C
        同时运行，再抢占一个请求，观察能否恢复。
      </p>
      {Object.entries(prompts).map(([id, input]) => {
        const row = state.rows[id]
        const running = row?.state === '运行'
        const waiting = row?.state === '抢占待恢复'
        const actions: Action[] = running ? ['追加', '抢占', '结束'] : [waiting ? '恢复' : '接入']
        return (
          <div className="ops" key={id}>
            <span>
              <b>{id}</b>　{running || waiting ? row.text : input}
            </span>
            {actions.map((action) => (
              <button
                key={action}
                onClick={() => perform(id, action, input)}
                aria-label={action + id}
                disabled={action === '追加' && row.text.length >= 12}
              >
                {action === '追加' ? '+1 格' : action}
              </button>
            ))}
          </div>
        )
      })}
      <Memory state={state} />
      <output>{error || note}</output>
      <div className="actions">
        <button
          disabled={history.length === 1}
          onClick={() => {
            save(history.slice(0, -1))
            warn('')
          }}
        >
          <Undo2 /> 撤销
        </button>
        <button
          onClick={() => {
            save([initial()])
            warn('')
          }}
        >
          <RotateCcw /> 重新实验
        </button>
      </div>
      <p>每次追加 1 格，单请求演示上限为 12 格。 点物理块可以查看持有者与缓存前缀。</p>
    </div>
  )
}
