import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Requirement } from '@shared/types'
import { IconSend, IconSparkle } from './icons'
import { relTime } from '../status'

export default function ClarificationChat({ req }: { req: Requirement }): JSX.Element {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    window.api.chat
      .messages(req.id)
      .then(setMessages)
      .catch((e) => setError((e as Error).message))
  }, [req.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busy])

  const closed = req.status === 'merged' || req.status === 'cancelled'

  const send = async (): Promise<void> => {
    const content = text.trim()
    if (!content || busy) return
    setBusy(true)
    setError('')
    setText('')
    try {
      const updated = await window.api.chat.send(req.id, content)
      setMessages(updated)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const lastAi = [...messages].reverse().find((m) => m.role === 'ai')
  const done = lastAi?.content.startsWith('CLARIFICATION_DONE')

  return (
    <section className="card chat-card">
      <div className="card-head">
        <h2 className="card-title">
          <IconSparkle />
          澄清访谈
        </h2>
        <span className={`badge ${done ? 'done' : 'neutral'}`}>
          {done ? '已完成' : '进行中'} · {messages.length} 条消息
        </span>
      </div>
      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 && !busy && (
          <div className="chat-empty">
            <p>
              澄清还没开始。发送第一条消息，AI 工程师会<b>一次一问</b>把需求盘清楚
              <br />
              （附推荐答案，覆盖边界条件与验收标准）
            </p>
          </div>
        )}
        {messages.map((m) =>
          m.content.startsWith('CLARIFICATION_DONE') ? (
            <div key={m.id} className="message">
              <div className="message-avatar">
                <IconSparkle width={14} height={14} />
              </div>
              <div className="message-content">
                <div className="message-role">CODINGFLOW AI · {relTime(m.createdAt)}</div>
                <div className="bubble">
                  {m.content.replace('CLARIFICATION_DONE', '【澄清完成】')}
                </div>
              </div>
            </div>
          ) : (
            <div key={m.id} className={`message ${m.role === 'user' ? 'user' : ''}`}>
              <div className="message-avatar">
                {m.role === 'user' ? '我' : <IconSparkle width={14} height={14} />}
              </div>
              <div className="message-content">
                <div className="message-role">
                  {m.role === 'user' ? '我' : 'CODINGFLOW AI'} · {relTime(m.createdAt)}
                </div>
                <div className="bubble">{m.content}</div>
              </div>
            </div>
          )
        )}
        {busy && (
          <div className="message">
            <div className="message-avatar">
              <IconSparkle width={14} height={14} />
            </div>
            <div className="message-content">
              <div className="message-role">CODINGFLOW AI</div>
              <div className="bubble typing">思考中…（claude CLI 无头调用）</div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
      {done && <div className="chat-done">AI 判断澄清已覆盖足够，可以定稿 PRD 了。</div>}
      {error && (
        <div className="error" role="alert" style={{ padding: '0 16px' }}>
          {error}
        </div>
      )}
      <div className="chat-input">
        <textarea
          rows={3}
          value={text}
          disabled={busy || closed}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={closed ? '需求已关闭' : '回答 AI 的问题，或补充新信息（Ctrl+Enter 发送）'}
        />
        <button
          className="btn primary"
          onClick={send}
          disabled={busy || closed || !text.trim()}
          aria-label="发送消息"
        >
          <IconSend />
          发送
        </button>
      </div>
    </section>
  )
}
