import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { Requirement, RequirementStatus } from '@shared/types'
import { ALLOWED_TRANSITIONS, STATUS_LABELS, TYPE_LABELS } from '@shared/types'
import ClarificationChat from './ClarificationChat'
import DocsPanel from './DocsPanel'
import StagesPanel from './StagesPanel'
import ReviewPanel from './ReviewPanel'
import {
  IconChat,
  IconDoc,
  IconFile,
  IconGitBranch,
  IconLayers,
  IconShield,
  IconTrash
} from './icons'

type Tab = 'overview' | 'clarify' | 'docs' | 'stages' | 'review'

export default function RequirementDetail({
  req,
  onRefresh,
  onDeleted
}: {
  req: Requirement
  onRefresh: () => Promise<void>
  onDeleted: () => void
}): JSX.Element {
  const [tab, setTab] = useState<Tab>('overview')
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState('')

  useEffect(() => {
    if (req.status === 'clarifying' && tab === 'overview') setTab('clarify')
  }, [req.status, tab])

  const transition = async (next: RequirementStatus): Promise<void> => {
    setBusyAction(next)
    setError('')
    try {
      await window.api.req.transition(req.id, next)
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyAction('')
    }
  }

  const finalizePrd = async (): Promise<void> => {
    setBusyAction('prd')
    setError('')
    try {
      await window.api.docs.finalizePrd(req.id)
      await onRefresh()
      setTab('docs')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyAction('')
    }
  }

  const remove = async (): Promise<void> => {
    if (!confirm(`删除需求「${req.title}」？（仅草稿/已取消可删）`)) return
    try {
      await window.api.req.delete(req.id)
      onDeleted()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const transitions = ALLOWED_TRANSITIONS[req.status]

  return (
    <div className="detail">
      <header className="detail-header">
        <div>
          <h2>{req.title}</h2>
          <div className="detail-meta">
            <span className={`type-badge type-${req.type}`}>{TYPE_LABELS[req.type]}</span>
            <span className={`status-dot status-${req.status}`}>{STATUS_LABELS[req.status]}</span>
            {req.repoUrl && (
              <span className="repo">
                <IconGitBranch width={12} height={12} />
                {req.repoUrl}
              </span>
            )}
          </div>
        </div>
        <div className="detail-actions">
          {transitions.includes('cancelled') && (
            <button disabled={!!busyAction} onClick={() => transition('cancelled')}>
              取消需求
            </button>
          )}
          {req.status === 'draft' && (
            <button
              className="primary"
              disabled={!!busyAction}
              onClick={() => transition('clarifying')}
            >
              <IconChat />
              开始澄清
            </button>
          )}
          {req.status === 'clarifying' && (
            <button className="primary" disabled={!!busyAction} onClick={finalizePrd}>
              <IconDoc />
              {busyAction === 'prd' ? '生成 PRD 中…' : '定稿并生成 PRD'}
            </button>
          )}
          {(req.status === 'draft' || req.status === 'cancelled') && (
            <button className="danger" onClick={remove}>
              <IconTrash />
              删除
            </button>
          )}
        </div>
      </header>

      <nav className="tabs" role="tablist" aria-label="需求详情">
        {(
          [
            ['overview', '概况', <IconFile key="i" />],
            ['clarify', '澄清访谈', <IconChat key="i" />],
            ['docs', '文档', <IconDoc key="i" />],
            ['stages', '阶段', <IconLayers key="i" />],
            ['review', '审查', <IconShield key="i" />]
          ] as const
        ).map(([k, label, icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'active' : ''}
            onClick={() => setTab(k)}
          >
            {icon}
            {label}
            {k === 'stages' && <i className="tag">P2</i>}
          </button>
        ))}
      </nav>

      {error && (
        <div className="error banner" role="alert">
          {error}
        </div>
      )}

      <div className="detail-body">
        {tab === 'overview' && (
          <div className="overview">
            <section>
              <h3>描述</h3>
              <pre className="desc">{req.description || '（无描述，靠澄清访谈补齐）'}</pre>
            </section>
            <section>
              <h3>下一步</h3>
              <p className="hint">
                {req.status === 'draft'
                  ? '点击右上「开始澄清」进入 AI 访谈。'
                  : req.status === 'clarifying'
                    ? '在「澄清访谈」页和 AI 逐题对齐，完成后点「定稿并生成 PRD」。'
                    : req.status === 'planned'
                      ? 'PRD 已定稿。到「阶段」页用 AI 拆分垂直切片，然后开始多 Agent 执行（Orca 优先，CLI 兜底）。'
                      : `当前状态：${STATUS_LABELS[req.status]}。`}
              </p>
            </section>
            <section>
              <h3>时间线</h3>
              <div className="timeline">
                <span>创建于 {new Date(req.createdAt).toLocaleString('zh-CN')}</span>
                <span>更新于 {new Date(req.updatedAt).toLocaleString('zh-CN')}</span>
              </div>
            </section>
          </div>
        )}
        {tab === 'clarify' && <ClarificationChat req={req} />}
        {tab === 'docs' && <DocsPanel req={req} />}
        {tab === 'stages' && <StagesPanel req={req} onRefresh={onRefresh} />}
        {tab === 'review' && <ReviewPanel req={req} onRefresh={onRefresh} />}
      </div>
    </div>
  )
}
