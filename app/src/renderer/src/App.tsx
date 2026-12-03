import type { JSX } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Requirement, RequirementStatus } from '@shared/types'
import { STATUS_LABELS, TYPE_LABELS } from '@shared/types'
import NewRequirementForm from './components/NewRequirementForm'
import RequirementDetail from './components/RequirementDetail'
import SettingsDialog from './components/SettingsDialog'
import { IconArrowRight, IconPlus, IconSearch, IconSettings, LogoMark } from './components/icons'
import './assets/main.css'

const STATUS_ORDER: RequirementStatus[] = [
  'draft',
  'clarifying',
  'planned',
  'executing',
  'reviewing',
  'awaiting_merge',
  'merged'
]

const CLOSED = ['merged', 'cancelled', 'failed']

export default function App(): JSX.Element {
  const [requirements, setRequirements] = useState<Requirement[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all')
  const [search, setSearch] = useState('')
  const [confidences, setConfidences] = useState<Record<string, number>>({})
  const [showNew, setShowNew] = useState(false)
  const [showSettings, setShowSettings] = useState(false)

  const refresh = useCallback(async () => {
    const list = await window.api.req.list()
    setRequirements(list)
    setConfidences(await window.api.review.confidences().catch(() => ({})))
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const visible = useMemo(
    () =>
      requirements.filter((r) => {
        if (filter === 'open' && CLOSED.includes(r.status)) return false
        if (filter === 'closed' && !CLOSED.includes(r.status)) return false
        if (search.trim() && !r.title.toLowerCase().includes(search.trim().toLowerCase()))
          return false
        return true
      }),
    [requirements, filter, search]
  )

  const selected = requirements.find((r) => r.id === selectedId) ?? null
  const openCount = requirements.filter((r) => !CLOSED.includes(r.status)).length
  const pendingMerge = requirements.filter((r) => r.status === 'awaiting_merge').length

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand">
            <LogoMark />
            <span className="brand-name">CodingFlow</span>
          </div>
          <div className="sidebar-actions">
            <button
              className="icon-btn"
              aria-label="设置"
              title="设置"
              onClick={() => setShowSettings(true)}
            >
              <IconSettings />
            </button>
            <button className="primary" onClick={() => setShowNew(true)}>
              <IconPlus />
              新建需求
            </button>
          </div>
          <div className="search-box">
            <IconSearch />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索需求…"
              aria-label="搜索需求"
              spellCheck={false}
            />
          </div>
        </div>
        <div className="sidebar-stats">
          <span className="stat">
            <b>{openCount}</b> 进行中
          </span>
          <span className="stat stat-merge">
            <b>{pendingMerge}</b> 待合并
          </span>
        </div>
        <div className="sidebar-filter" role="tablist" aria-label="需求筛选">
          {(
            [
              ['all', '全部'],
              ['open', '进行中'],
              ['closed', '已完结']
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={filter === k}
              className={filter === k ? 'active' : ''}
              onClick={() => setFilter(k)}
            >
              {label}
              {k === 'all' && requirements.length > 0 && (
                <i className="count">{requirements.length}</i>
              )}
            </button>
          ))}
        </div>
        <ul className="req-list">
          {visible.map((r) => (
            <li key={r.id}>
              <button
                className={`req-item ${r.id === selectedId ? 'active' : ''}`}
                onClick={() => setSelectedId(r.id)}
              >
                <div className="req-item-title">{r.title}</div>
                <div className="req-item-meta">
                  <span className={`type-badge type-${r.type}`}>{TYPE_LABELS[r.type]}</span>
                  <span className={`status-dot status-${r.status}`}>{STATUS_LABELS[r.status]}</span>
                  {r.status === 'awaiting_merge' && confidences[r.id] !== undefined && (
                    <span
                      className={`conf-chip ${confidences[r.id] >= 90 ? 'high' : confidences[r.id] >= 60 ? 'mid' : 'low'}`}
                    >
                      {confidences[r.id]}%
                    </span>
                  )}
                </div>
              </button>
            </li>
          ))}
          {visible.length === 0 && (
            <li className="req-list-empty">
              <IconSearch width={20} height={20} />
              <p>{search.trim() ? '没有匹配的需求' : '还没有需求'}</p>
              {!search.trim() && (
                <button className="link-btn" onClick={() => setShowNew(true)}>
                  <IconPlus />
                  创建第一个
                </button>
              )}
            </li>
          )}
        </ul>
      </aside>

      <main className="content">
        {selected ? (
          <RequirementDetail
            key={selected.id}
            req={selected}
            onRefresh={refresh}
            onDeleted={() => setSelectedId(null)}
          />
        ) : (
          <div className="placeholder">
            <div className="placeholder-hero">
              <div className="hero-mark">
                <LogoMark size={44} />
              </div>
              <h2>把想法变成被合并的 MR</h2>
              <p>需求驱动的个人多 Agent 编程流编排器</p>
            </div>
            <div className="pipeline">
              {STATUS_ORDER.map((s, i) => (
                <span key={s} className="pipeline-step">
                  {STATUS_LABELS[s]}
                  {i < STATUS_ORDER.length - 1 && (
                    <IconArrowRight width={12} height={12} className="pipe-arrow" />
                  )}
                </span>
              ))}
            </div>
            <div className="placeholder-steps">
              <div className="step-card">
                <span className="step-num">1</span>
                <div>
                  <b>录入 &amp; 澄清</b>
                  <p>一句话需求，AI 访谈逐题盘清边界与验收标准</p>
                </div>
              </div>
              <div className="step-card">
                <span className="step-num">2</span>
                <div>
                  <b>定稿 &amp; 拆分</b>
                  <p>生成 PRD，按垂直切片拆成可并行验证的阶段</p>
                </div>
              </div>
              <div className="step-card">
                <span className="step-num">3</span>
                <div>
                  <b>执行 &amp; 审查</b>
                  <p>TDD 证据回传，AI Review 后提 GitLab MR，你拍板合并</p>
                </div>
              </div>
            </div>
            <button className="primary big" onClick={() => setShowNew(true)}>
              <IconPlus />
              新建需求
            </button>
          </div>
        )}
      </main>

      {showNew && (
        <NewRequirementForm
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false)
            setSelectedId(id)
            refresh()
          }}
        />
      )}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </div>
  )
}
