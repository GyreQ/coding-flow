import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { DocMeta, Requirement } from '@shared/types'
import { IconChat, IconCode, IconDoc, IconShield } from './icons'
import { relTime } from '../status'

const KIND_ICON: Record<string, JSX.Element> = {
  prd: <IconDoc />,
  spec: <IconCode />,
  review: <IconShield />,
  transcript: <IconChat />
}

export default function DocsPanel({ req }: { req: Requirement }): JSX.Element {
  const [docs, setDocs] = useState<DocMeta[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [contents, setContents] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setDocs([])
    setSelectedId(null)
    setContents({})
    window.api.docs
      .list(req.id)
      .then((list) => {
        if (cancelled) return
        setDocs(list)
        setSelectedId(list[0]?.id ?? null)
      })
      .catch((e) => setError((e as Error).message))
    return () => {
      cancelled = true
    }
  }, [req.id])

  useEffect(() => {
    if (!selectedId || contents[selectedId] !== undefined) return
    let cancelled = false
    window.api.docs
      .read(selectedId)
      .then((r) => {
        if (cancelled) return
        setContents((prev) => ({ ...prev, [r.meta.id]: r.content }))
      })
      .catch((e) => setError((e as Error).message))
    return () => {
      cancelled = true
    }
  }, [selectedId, contents])

  const current = docs.find((d) => d.id === selectedId)

  return (
    <div className="docs-layout">
      <aside className="docs-nav">
        {docs.map((d) => (
          <button
            key={d.id}
            className={`doc-nav-item ${selectedId === d.id ? 'active' : ''}`}
            onClick={() => setSelectedId(d.id)}
          >
            {KIND_ICON[d.kind] ?? <IconDoc />}
            <span>
              <b>{d.title}</b>
              <span>
                {d.kind.toUpperCase()} · v{d.version}
              </span>
            </span>
          </button>
        ))}
        {docs.length === 0 && (
          <div className="docs-empty">
            <IconDoc width={20} height={20} />
            <p>暂无文档</p>
            <span>定稿 PRD 后会生成在这里</span>
          </div>
        )}
      </aside>
      <article className="document">
        {current ? (
          <>
            <div className="document-label">
              {current.kind.toUpperCase()} / {current.reqId} / V{current.version}
            </div>
            <h1>{current.title}</h1>
            <div className="document-meta">
              创建于 {relTime(current.createdAt)} · v{current.version}
            </div>
            <pre>{contents[current.id] ?? '加载中…'}</pre>
          </>
        ) : (
          docs.length > 0 && <div className="docs-empty">选择左侧文档查看</div>
        )}
      </article>
      {error && <div className="error">{error}</div>}
    </div>
  )
}
