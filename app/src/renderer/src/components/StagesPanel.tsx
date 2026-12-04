import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Requirement, RequirementStatus, Stage } from '@shared/types'
import { STAGE_STATUS_LABELS } from '@shared/types'
import { IconCheck, IconLayers, IconPause, IconPlay, IconSparkle } from './icons'
import { STATUS_BADGE } from '../status'

const CAN_PLAN = ['planned']
const CAN_RUN = ['planned', 'executing']

export default function StagesPanel({
  req,
  onRefresh
}: {
  req: Requirement
  onRefresh: () => Promise<void>
}): JSX.Element {
  const [stages, setStages] = useState<Stage[]>([])
  const [planning, setPlanning] = useState(false)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [eventLog, setEventLog] = useState<string[]>([])

  const reload = useCallback(async () => {
    try {
      setStages(await window.api.stages.list(req.id))
      setRunning(await window.api.stages.isRunning(req.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [req.id])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    const off = window.api.on.stageEvent((ev) => {
      if (ev.reqId !== req.id) return
      const line =
        ev.type === 'run_started'
          ? `启动执行（provider: ${ev.provider}）`
          : ev.type === 'stage_dispatched'
            ? `派发：${ev.stageTitle}`
            : ev.type === 'stage_completed'
              ? `完成：${ev.stageTitle}`
              : ev.type === 'stage_failed'
                ? `失败：${ev.stageTitle} — ${ev.error ?? ''}`
                : ev.type === 'run_done'
                  ? '全部阶段完成，可进入 AI 审查'
                  : ev.type === 'run_stopped'
                    ? '执行已停止'
                    : ev.type === 'ai_fallback'
                      ? `AI 通道回退直连：${ev.error ?? ''}`
                      : `已拆分 ${ev.count ?? 0} 个阶段`
      setEventLog((prev) => [...prev.slice(-49), line])
      reload()
      if (ev.type === 'run_started' || ev.type === 'run_done') onRefresh()
    })
    return off
  }, [req.id, reload, onRefresh])

  const plan = async (): Promise<void> => {
    setPlanning(true)
    setError('')
    try {
      setStages(await window.api.stages.plan(req.id))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPlanning(false)
    }
  }

  const run = async (): Promise<void> => {
    setError('')
    try {
      const r = await window.api.stages.run(req.id)
      if (!r.started) setError('执行已在进行中')
      setRunning(true)
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const stop = async (): Promise<void> => {
    await window.api.stages.stop(req.id).catch((e: Error) => setError(e.message))
    setRunning(false)
  }

  const retry = async (stageId: string): Promise<void> => {
    try {
      setStages(await window.api.stages.retry(req.id, stageId))
      setRunning(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const allCompleted = stages.length > 0 && stages.every((s) => s.status === 'completed')
  const hasFailed = stages.some((s) => s.status === 'failed')
  const completedCount = stages.filter((s) => s.status === 'completed').length
  const showPlan = CAN_PLAN.includes(req.status)
  const showRun = CAN_RUN.includes(req.status) && stages.length > 0 && !allCompleted

  return (
    <div className="stages">
      {stages.length === 0 ? (
        <div className="card stages-empty">
          <div className="stages-empty-icon">
            <IconLayers width={22} height={22} />
          </div>
          <p>还没有阶段</p>
          <span>
            {showPlan
              ? '基于 PRD 用 AI 拆分成垂直切片阶段（可并行的自动并行）'
              : '先完成澄清并定稿 PRD，再拆分阶段'}
          </span>
          {showPlan && (
            <button
              className="btn primary"
              onClick={plan}
              disabled={planning}
              style={{ marginTop: 8 }}
            >
              <IconSparkle />
              {planning ? 'AI 拆分中…（约 1-3 分钟）' : 'AI 拆分阶段'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="card stage-summary">
            <div>
              <h2>
                {stages.length} 个垂直切片 · {completedCount} 个已完成
              </h2>
              <p>按依赖自动调度，可并行阶段将在独立 worktree 中执行。</p>
            </div>
            {showRun && !running && (
              <button className="btn primary" onClick={run}>
                <IconPlay />
                {hasFailed ? '继续执行' : '开始执行'}
              </button>
            )}
            {running && (
              <button className="btn danger" onClick={stop}>
                <IconPause />
                停止执行
              </button>
            )}
          </div>
          <div className="stage-list">
            {stages.map((s) => (
              <article
                key={s.id}
                className={`card stage-card ${s.status === 'completed' ? 'completed' : s.status === 'running' ? 'running' : s.status === 'failed' ? 'failed' : ''}`}
              >
                <div className="stage-number">
                  {s.status === 'completed' ? <IconCheck width={13} height={13} /> : s.sortOrder}
                </div>
                <div>
                  <div className="stage-name">
                    <h3>
                      {String(s.sortOrder).padStart(2, '0')} · {s.title}
                    </h3>
                    {s.status === 'running' && <i className="spinner" />}
                    <span className={`badge ${STATUS_BADGE[statusToReq(s.status)]}`}>
                      {STAGE_STATUS_LABELS[s.status]}
                    </span>
                  </div>
                  {s.acceptance.length > 0 && (
                    <ul className="stage-acceptance">
                      {s.acceptance.slice(0, 4).map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                      {s.acceptance.length > 4 && (
                        <li className="more">…共 {s.acceptance.length} 条</li>
                      )}
                    </ul>
                  )}
                  <div className="stage-tags">
                    <span className="chip">
                      <IconLayers width={10} height={10} />
                      {s.agentPref || 'claude'}
                    </span>
                    <span className="chip code">
                      {req.repoUrl ? `feature/…-s${s.sortOrder}` : '无 git（串行执行）'}
                    </span>
                    {s.dependsOn.length > 0 && (
                      <span className="chip">
                        依赖 {s.dependsOn.map((d) => stageNo(stages, d)).join('、')}
                      </span>
                    )}
                    {s.status === 'completed' && <span className="chip">证据已存档</span>}
                    {s.status === 'failed' && (
                      <button className="link-btn" onClick={() => retry(s.id)}>
                        重试此阶段
                      </button>
                    )}
                  </div>
                </div>
                <div className="stage-side">
                  {s.status === 'running' ? <time>执行中</time> : null}
                  {s.status === 'completed' ? <time>已完成</time> : null}
                  {s.status === 'failed' ? <time>失败</time> : null}
                  {s.status === 'pending' || s.status === 'ready' ? (
                    <time>{s.status === 'ready' ? '就绪' : '等待依赖'}</time>
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          {allCompleted && (
            <div className="review-done">
              <IconCheck />
              全部阶段完成，执行记录与证据已存档到文档中心，可进入「审查」。
            </div>
          )}
          {!showRun && !running && !allCompleted && req.status === 'executing' && hasFailed && (
            <p className="settings-hint">存在失败阶段，点击阶段卡片上的「重试此阶段」恢复。</p>
          )}
        </>
      )}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {eventLog.length > 0 && (
        <div className="terminal">
          <div className="terminal-head">
            <span>EXECUTION EVENTS</span>
            <span>执行事件流</span>
          </div>
          <div className="terminal-body">
            {eventLog.map((line, i) => (
              <div key={i} className={`terminal-line ${line.startsWith('失败') ? 'warn' : ''}`}>
                {line}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** 阶段状态 → 徽章语义色 */
function statusToReq(status: Stage['status']): RequirementStatus {
  if (status === 'running') return 'executing'
  if (status === 'completed') return 'merged'
  if (status === 'failed') return 'failed'
  return 'planned'
}

function stageNo(stages: Stage[], id: string): string {
  const dep = stages.find((x) => x.id === id)
  return dep ? `${dep.sortOrder}. ${dep.title}` : '？'
}
