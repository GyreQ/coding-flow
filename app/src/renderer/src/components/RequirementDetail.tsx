import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { ChatMessage, DocMeta, Requirement, RequirementStatus, Stage } from '@shared/types'
import { ALLOWED_TRANSITIONS, STATUS_LABELS, TYPE_LABELS } from '@shared/types'
import ClarificationChat from './ClarificationChat'
import DocsPanel from './DocsPanel'
import StagesPanel from './StagesPanel'
import ReviewPanel from './ReviewPanel'
import type { DetailTab } from '../App'
import { flowFromStatus, relTime, STATUS_BADGE } from '../status'
import {
  IconBot,
  IconChat,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconDoc,
  IconExternal,
  IconFile,
  IconLayers,
  IconShield,
  IconTrash
} from './icons'

const FLOW_STEPS = ['澄清', 'PRD 定稿', '阶段执行', 'AI 审查', '合并']

const TABS: [DetailTab, string][] = [
  ['overview', '概况'],
  ['clarify', '澄清访谈'],
  ['docs', '文档'],
  ['stages', '阶段'],
  ['review', '审查']
]

export default function RequirementDetail({
  req,
  tab,
  onTabChange,
  onRefresh,
  onDeleted
}: {
  req: Requirement
  tab: DetailTab
  onTabChange: (tab: DetailTab) => void
  onRefresh: () => Promise<void>
  onDeleted: () => void
}): JSX.Element {
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [stages, setStages] = useState<Stage[]>([])
  const [docs, setDocs] = useState<DocMeta[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])

  // 概况指标 & 标签页计数（全部来自本地库的真实数据）
  useEffect(() => {
    let cancelled = false
    window.api.stages
      .list(req.id)
      .then((s) => !cancelled && setStages(s))
      .catch(() => !cancelled && setStages([]))
    window.api.docs
      .list(req.id)
      .then((d) => !cancelled && setDocs(d))
      .catch(() => !cancelled && setDocs([]))
    window.api.chat
      .messages(req.id)
      .then((m) => !cancelled && setMessages(m))
      .catch(() => !cancelled && setMessages([]))
    return () => {
      cancelled = true
    }
  }, [req.id, req.status, req.updatedAt])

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
      onTabChange('docs')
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
  const flow = flowFromStatus(req.status)
  const completedStages = stages.filter((s) => s.status === 'completed').length
  const lastAi = [...messages].reverse().find((m) => m.role === 'ai')
  const clarifyDone = lastAi?.content.startsWith('CLARIFICATION_DONE')

  // 下一步引导：状态 → 目标标签页
  const nextStep: { label: string; desc: string; cta: string; target: DetailTab } | null =
    req.status === 'draft'
      ? {
          label: '开始澄清访谈',
          desc: 'AI 工程师会一次一问盘清需求边界与验收标准。',
          cta: '进入澄清访谈',
          target: 'clarify'
        }
      : req.status === 'clarifying'
        ? {
            label: '定稿并生成 PRD',
            desc: '在澄清访谈中和 AI 对齐后，定稿生成 PRD 并拆分阶段。',
            cta: '查看澄清访谈',
            target: 'clarify'
          }
        : req.status === 'planned'
          ? {
              label: '拆分阶段并开始执行',
              desc: '基于 PRD 用 AI 拆成垂直切片阶段，多 Agent 并行执行。',
              cta: '查看阶段',
              target: 'stages'
            }
          : req.status === 'executing'
            ? {
                label: '多 Agent 执行中',
                desc: '阶段按依赖自动调度，完成后进入 AI 审查。',
                cta: '查看执行进度',
                target: 'stages'
              }
            : req.status === 'reviewing'
              ? {
                  label: 'AI 审查进行中',
                  desc: 'AI 以挑刺姿态对照验收标准审查执行证据。',
                  cta: '查看审查',
                  target: 'review'
                }
              : req.status === 'awaiting_merge'
                ? {
                    label: '等待确认合并',
                    desc: '审查已通过，确认后在 GitLab 合并 MR。',
                    cta: '查看审查与 MR',
                    target: 'review'
                  }
                : null

  return (
    <div className="detail">
      <header className="detail-head">
        <div className="detail-topline">
          <div className="breadcrumb">
            <span>需求</span>
            <IconChevronRight width={11} height={11} />
            <b>{req.id}</b>
          </div>
          <div className="head-tools">
            {req.repoUrl && (
              <a
                className="icon-btn"
                aria-label="在 GitLab 中打开"
                title="在 GitLab 中打开"
                href={req.repoUrl}
                target="_blank"
                rel="noreferrer"
              >
                <IconExternal />
              </a>
            )}
            {(req.status === 'draft' || req.status === 'cancelled') && (
              <button className="icon-btn" aria-label="删除需求" title="删除需求" onClick={remove}>
                <IconTrash />
              </button>
            )}
          </div>
        </div>
        <div className="title-row">
          <div className="title-copy">
            <h1>{req.title}</h1>
            <div className="title-meta">
              <span className={`badge ${STATUS_BADGE[req.status]}`}>
                {STATUS_LABELS[req.status]}
              </span>
              <span>{TYPE_LABELS[req.type]}</span>
              <span className="meta-sep">/</span>
              <span>创建于 {relTime(req.createdAt)}</span>
              <span className="meta-sep">/</span>
              <span>更新于 {relTime(req.updatedAt)}</span>
            </div>
          </div>
          <div className="detail-actions">
            {transitions.includes('cancelled') && (
              <button
                className="btn"
                disabled={!!busyAction}
                onClick={() => transition('cancelled')}
              >
                取消需求
              </button>
            )}
            {req.status === 'draft' && (
              <button
                className="btn primary"
                disabled={!!busyAction}
                onClick={() => transition('clarifying')}
              >
                <IconChat />
                开始澄清
              </button>
            )}
            {req.status === 'clarifying' && (
              <button className="btn primary" disabled={!!busyAction} onClick={finalizePrd}>
                <IconDoc />
                {busyAction === 'prd' ? '生成 PRD 中…' : '定稿并生成 PRD'}
              </button>
            )}
            {req.status === 'failed' && transitions.includes('planned') && (
              <button
                className="btn primary"
                disabled={!!busyAction}
                onClick={() => transition('planned')}
              >
                重新规划
              </button>
            )}
            {req.status === 'executing' && (
              <button className="btn primary" onClick={() => onTabChange('stages')}>
                <IconLayers />
                查看执行
              </button>
            )}
          </div>
        </div>
        <ol className="flow" aria-label="需求交付流程">
          {FLOW_STEPS.map((label, i) => {
            const cls = i < flow.complete ? 'complete' : i === flow.current ? 'current' : ''
            return (
              <li key={label} className={`flow-step ${cls}`}>
                <span className="flow-dot">
                  {i < flow.complete ? (
                    <IconCheck width={10} height={10} />
                  ) : i === flow.current ? (
                    ''
                  ) : (
                    i + 1
                  )}
                </span>
                <span>{label}</span>
              </li>
            )
          })}
        </ol>
        <nav className="tabs" role="tablist" aria-label="需求详情">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              className={`tab ${tab === k ? 'active' : ''}`}
              onClick={() => onTabChange(k)}
            >
              {label}
              {k === 'docs' && docs.length > 0 && <span className="tab-count">{docs.length}</span>}
              {k === 'stages' && stages.length > 0 && (
                <span className="tab-count">{stages.length}</span>
              )}
            </button>
          ))}
        </nav>
      </header>

      {error && (
        <div className="error banner" role="alert">
          {error}
        </div>
      )}

      <div className="detail-body">
        {tab === 'overview' && (
          <div className="tab-panel">
            <div className="metrics">
              <div className="metric">
                <div className="metric-label">
                  <IconLayers width={12} height={12} />
                  交付进度
                </div>
                <div className="metric-value">
                  {stages.length > 0 ? (
                    <>
                      {completedStages}
                      <small>/ {stages.length} 阶段</small>
                    </>
                  ) : (
                    STATUS_LABELS[req.status]
                  )}
                </div>
                <div className="metric-note">
                  {stages.length > 0
                    ? stages.some((s) => s.status === 'running')
                      ? '有阶段正在执行'
                      : completedStages === stages.length
                        ? '全部阶段完成'
                        : '等待执行'
                    : '尚未拆分阶段'}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">
                  <IconChat width={12} height={12} />
                  澄清消息
                </div>
                <div className="metric-value">
                  {messages.length}
                  <small>条</small>
                </div>
                <div className={`metric-note ${clarifyDone ? 'good' : ''}`}>
                  {clarifyDone ? '澄清已覆盖' : 'AI 访谈记录'}
                </div>
              </div>
              <div className="metric">
                <div className="metric-label">
                  <IconDoc width={12} height={12} />
                  文档
                </div>
                <div className="metric-value">
                  {docs.length}
                  <small>份</small>
                </div>
                <div className="metric-note">PRD / 方案 / 报告</div>
              </div>
              <div className="metric">
                <div className="metric-label">
                  <IconFile width={12} height={12} />
                  需求类型
                </div>
                <div className="metric-value">{TYPE_LABELS[req.type]}</div>
                <div className="metric-note">{req.repoUrl ? '关联远程仓库' : '本地执行'}</div>
              </div>
            </div>

            <div className="overview-grid">
              <div className="stack">
                <section className="card">
                  <div className="card-head">
                    <h2 className="card-title">
                      <IconDoc />
                      需求摘要
                    </h2>
                    {docs.length > 0 && (
                      <button className="card-link" onClick={() => onTabChange('docs')}>
                        查看 PRD
                        <IconChevronRight width={11} height={11} />
                      </button>
                    )}
                  </div>
                  <div className="card-body brief">
                    <pre>{req.description || '（无描述，细节靠澄清访谈补齐）'}</pre>
                  </div>
                </section>
                <section className="card">
                  <div className="card-head">
                    <h2 className="card-title">
                      <IconClock />
                      最近动态
                    </h2>
                  </div>
                  <div className="activity-list">
                    <div className="activity">
                      <span className="activity-dot">
                        <IconCheck width={10} height={10} />
                      </span>
                      <div className="activity-copy">
                        <b>当前状态：{STATUS_LABELS[req.status]}</b>
                        <span>更新于 {relTime(req.updatedAt)}</span>
                      </div>
                    </div>
                    <div className="activity">
                      <span className="activity-dot">
                        <IconBot width={10} height={10} />
                      </span>
                      <div className="activity-copy">
                        <b>澄清 {messages.length} 条消息</b>
                        <span>{clarifyDone ? 'AI 判断已覆盖' : '进行中或未开始'}</span>
                      </div>
                    </div>
                    <div className="activity">
                      <span className="activity-dot">
                        <IconLayers width={10} height={10} />
                      </span>
                      <div className="activity-copy">
                        <b>
                          {stages.length > 0
                            ? `${completedStages}/${stages.length} 个阶段完成`
                            : '尚未拆分阶段'}
                        </b>
                        <span>创建于 {new Date(req.createdAt).toLocaleString('zh-CN')}</span>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
              <div className="stack">
                {nextStep ? (
                  <section className="card next-step">
                    <div className="next-icon">
                      <IconShield />
                    </div>
                    <h3>下一步：{nextStep.label}</h3>
                    <p>{nextStep.desc}</p>
                    <button className="btn" onClick={() => onTabChange(nextStep.target)}>
                      {nextStep.cta}
                    </button>
                  </section>
                ) : (
                  <section className="card next-step">
                    <div className="next-icon">
                      <IconCheck />
                    </div>
                    <h3>需求已完结</h3>
                    <p>
                      {req.status === 'merged'
                        ? 'MR 已合并，全部文档与证据保留在文档中心。'
                        : '该需求已关闭。'}
                    </p>
                  </section>
                )}
              </div>
            </div>
          </div>
        )}
        {tab === 'clarify' && (
          <div className="tab-panel">
            <ClarificationChat req={req} />
          </div>
        )}
        {tab === 'docs' && (
          <div className="tab-panel">
            <DocsPanel req={req} />
          </div>
        )}
        {tab === 'stages' && (
          <div className="tab-panel">
            <StagesPanel req={req} onRefresh={onRefresh} />
          </div>
        )}
        {tab === 'review' && (
          <div className="tab-panel">
            <ReviewPanel req={req} onRefresh={onRefresh} />
          </div>
        )}
      </div>
    </div>
  )
}
