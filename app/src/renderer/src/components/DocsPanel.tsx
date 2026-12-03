import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import type { DocMeta, Requirement } from '@shared/types'
import { IconDoc } from './icons'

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
    <div className="docs">
      <div className="docs-list">
        {docs.map((d) => (
          <button
            key={d.id}
            className={`doc-item ${selectedId === d.id ? 'active' : ''}`}
            onClick={() => setSelectedId(d.id)}
          >
            <span className="doc-icon">
              <IconDoc />
            </span>
            <span className="doc-body">
              <span className="doc-title">{d.title}</span>
              <span className={`doc-kind kind-${d.kind}`}>{d.kind.toUpperCase()}</span>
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
      </div>
      <div className="doc-view">
        {current ? (
          <pre>{contents[current.id] ?? '加载中…'}</pre>
        ) : (
          <div className="empty">选择左侧文档查看</div>
        )}
      </div>
      {error && <div className="error">{error}</div>}
    </div>
  )
}
