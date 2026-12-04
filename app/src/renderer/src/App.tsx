import type { JSX } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppSettings, Requirement } from '@shared/types'
import { STATUS_LABELS, TYPE_LABELS } from '@shared/types'
import NewRequirementForm from './components/NewRequirementForm'
import RequirementDetail from './components/RequirementDetail'
import SettingsDialog from './components/SettingsDialog'
import { dayLabel, relTime, STATUS_BADGE } from './status'
import {
  IconChat,
  IconChevronRight,
  IconDoc,
  IconInbox,
  IconLayers,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShield,
  IconSun,
  LogoMark
} from './components/icons'
import './assets/main.css'

const CLOSED = ['merged', 'cancelled', 'failed']

const PIPELINE_STEPS = ['澄清', 'PRD 定稿', '阶段执行', 'AI 审查', '合并']

export type DetailTab = 'overview' | 'clarify' | 'docs' | 'stages' | 'review'

export default function App(): JSX.Element {
  const [requirements, setRequirements] = useState<Requirement[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all')
  const [search, setSearch] = useState('')
  const [confidences, setConfidences] = useState<Record<string, number>>({})
  const [showNew, setShowNew] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('overview')
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('cf-theme') === 'dark' ? 'dark' : 'light'
  )
  const searchRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(async () => {
    const list = await window.api.req.list()
    setRequirements(list)
    setConfidences(await window.api.review.confidences().catch(() => ({})))
  }, [])

  useEffect(() => {
    refresh()
    window.api.settings
      .get()
      .then(setSettings)
      .catch(() => setSettings(null))
  }, [refresh])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return requirements
      .filter((r) => {
        if (filter === 'open' && CLOSED.includes(r.status)) return false
        if (filter === 'closed' && !CLOSED.includes(r.status)) return false
        if (q && !`${r.title} ${r.id}`.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  }, [requirements, filter, search])

  /** 按天分组（今天 / 昨天 / 更早），保持倒序 */
  const groups = useMemo(() => {
    const map = new Map<string, Requirement[]>()
    for (const r of visible) {
      const day = dayLabel(r.updatedAt || r.createdAt)
      if (!map.has(day)) map.set(day, [])
      map.get(day)!.push(r)
    }
    return [...map.entries()]
  }, [visible])

  const selected = requirements.find((r) => r.id === selectedId) ?? null
  const openCount = requirements.filter((r) => !CLOSED.includes(r.status)).length
  const executingCount = requirements.filter((r) => r.status === 'executing').length
  const reviewCount = requirements.filter(
    (r) => r.status === 'reviewing' || r.status === 'awaiting_merge'
  ).length

  const gitlabConnected = !!settings?.gitlabHost && !!settings?.gitlabToken

  const goToTab = (tab: DetailTab): void => {
    if (tab === 'overview' || selectedId) setDetailTab(tab)
  }

  return (
    <>
      <header className="window-bar">
        <div className="window-left">
          <span className="window-path">个人工作区 / codingflow</span>
        </div>
        <button
          className="command-trigger"
          aria-label="快速搜索"
          onClick={() => searchRef.current?.focus()}
        >
          <IconSearch width={13} height={13} />
          <span>搜索需求、文档或执行命令…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="window-right">
          <button
            className="icon-btn"
            aria-label="切换明暗主题"
            title="切换明暗主题"
            onClick={() => {
              const next = theme === 'dark' ? 'light' : 'dark'
              localStorage.setItem('cf-theme', next)
              setTheme(next)
            }}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <button
            className="icon-btn"
            aria-label="设置"
            title="设置"
            onClick={() => setShowSettings(true)}
          >
            <IconSettings />
          </button>
        </div>
      </header>

      <div className="app">
        <aside className="nav-sidebar">
          <div className="brand">
            <div className="brand-mark">
              <LogoMark />
            </div>
            <div className="brand-copy">
              <div className="brand-name">CodingFlow</div>
              <div className="brand-version">DESKTOP · 0.1</div>
            </div>
          </div>
          <div className="workspace">
            <span className="workspace-avatar">CF</span>
            <span className="workspace-copy">
              <b>个人工作区</b>
              <span>{openCount} 个活跃需求</span>
            </span>
          </div>
          <nav>
            <div className="nav-section">
              <div className="nav-label">工作台</div>
              <button
                className={`nav-item ${detailTab === 'overview' ? 'active' : ''}`}
                onClick={() => goToTab('overview')}
              >
                <IconInbox />
                <span>需求</span>
                <span className="nav-count">{requirements.length}</span>
              </button>
              <button
                className={`nav-item ${detailTab === 'stages' ? 'active' : ''}`}
                onClick={() => goToTab('stages')}
              >
                <IconLayers />
                <span>执行中心</span>
                {executingCount > 0 && <span className="nav-count">{executingCount}</span>}
              </button>
              <button
                className={`nav-item ${detailTab === 'review' ? 'active' : ''}`}
                onClick={() => goToTab('review')}
              >
                <IconShield />
                <span>审查与合并</span>
                {reviewCount > 0 && <span className="nav-count">{reviewCount}</span>}
              </button>
            </div>
            <div className="nav-section">
              <div className="nav-label">知识库</div>
              <button
                className={`nav-item ${detailTab === 'docs' ? 'active' : ''}`}
                onClick={() => goToTab('docs')}
              >
                <IconDoc />
                <span>文档中心</span>
              </button>
              <button
                className={`nav-item ${detailTab === 'clarify' ? 'active' : ''}`}
                onClick={() => goToTab('clarify')}
              >
                <IconChat />
                <span>澄清记录</span>
              </button>
            </div>
          </nav>
          <div className="nav-bottom">
            <div className="connection">
              <div className={`connection-head ${gitlabConnected ? 'ok' : 'off'}`}>
                {gitlabConnected ? 'GitLab 已连接' : 'GitLab 未配置'}
              </div>
              <p>
                {gitlabConnected
                  ? settings!.gitlabHost.replace(/^https?:\/\//, '')
                  : '在设置中填写'}
              </p>
            </div>
            <div className="profile">
              <div className="avatar">CF</div>
              <div className="profile-copy">
                <b>个人开发者</b>
                <span>本地工作区</span>
              </div>
            </div>
          </div>
        </aside>

        <aside className="request-panel">
          <div className="request-head">
            <div className="request-title-row">
              <h2 className="request-title">
                需求 <span>{visible.length}</span>
              </h2>
              <button className="btn primary small" onClick={() => setShowNew(true)}>
                <IconPlus />
                新建需求
              </button>
            </div>
            <label className="search">
              <IconSearch />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索标题或编号…"
                aria-label="搜索需求"
                spellCheck={false}
              />
            </label>
            <div className="filters" role="group" aria-label="需求筛选">
              {(
                [
                  ['all', '全部'],
                  ['open', '进行中'],
                  ['closed', '已完结']
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  className={`filter ${filter === k ? 'active' : ''}`}
                  onClick={() => setFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="request-list">
            {groups.map(([day, items]) => (
              <div key={day}>
                <div className="request-day">{day}</div>
                {items.map((r) => (
                  <button
                    key={r.id}
                    className={`request-item ${r.id === selectedId ? 'active' : ''}`}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <div className="request-top">
                      <span className="request-id">{r.id}</span>
                      <span className="request-time">{relTime(r.updatedAt || r.createdAt)}</span>
                    </div>
                    <h3 className="request-name">{r.title}</h3>
                    <div className="request-meta">
                      <span className={`badge ${STATUS_BADGE[r.status]}`}>
                        {STATUS_LABELS[r.status]}
                      </span>
                      <span className="type">{TYPE_LABELS[r.type]}</span>
                      {r.status === 'awaiting_merge' && confidences[r.id] !== undefined && (
                        <span
                          className={`conf-chip ${confidences[r.id] >= 90 ? 'high' : confidences[r.id] >= 60 ? 'mid' : 'low'}`}
                        >
                          {confidences[r.id]}%
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            ))}
            {visible.length === 0 && (
              <div className="empty-search">
                <IconSearch width={20} height={20} />
                <p>{search.trim() ? '没有匹配的需求' : '还没有需求'}</p>
                {!search.trim() && (
                  <button className="link-btn" onClick={() => setShowNew(true)}>
                    <IconPlus />
                    创建第一个
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>

        <main className="main">
          {selected ? (
            <RequirementDetail
              key={selected.id}
              req={selected}
              tab={detailTab}
              onTabChange={setDetailTab}
              onRefresh={refresh}
              onDeleted={() => {
                setSelectedId(null)
                setDetailTab('overview')
              }}
            />
          ) : (
            <div className="placeholder">
              <div className="placeholder-hero">
                <div className="hero-mark">
                  <LogoMark size={36} />
                </div>
                <h2>把想法变成被合并的 MR</h2>
                <p>需求驱动的个人多 Agent 编程流编排器</p>
              </div>
              <div className="pipeline">
                {PIPELINE_STEPS.map((s, i) => (
                  <span key={s} className="pipeline-step">
                    {s}
                    {i < PIPELINE_STEPS.length - 1 && (
                      <IconChevronRight width={11} height={11} className="pipe-arrow" />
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
              <button className="btn primary big" onClick={() => setShowNew(true)}>
                <IconPlus />
                新建需求
              </button>
            </div>
          )}
        </main>
      </div>

      {showNew && (
        <NewRequirementForm
          onClose={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false)
            setSelectedId(id)
            setDetailTab('clarify')
            refresh()
          }}
        />
      )}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </>
  )
}
