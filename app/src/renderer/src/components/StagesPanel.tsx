import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Requirement, Stage } from '@shared/types'
import { STAGE_STATUS_LABELS } from '@shared/types'
import { IconLayers, IconSparkle, IconX } from './icons'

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
      const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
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
                  ? '全部阶段完成，可进入 AI Review（P3）'
                  : ev.type === 'run_stopped'
                    ? '执行已停止'
                    : ev.type === 'ai_fallback'
                      ? `AI 通道回退直连：${ev.error ?? ''}`
                      : `已拆分 ${ev.count ?? 0} 个阶段`
      setEventLog((prev) => [...prev.slice(-49), `${time}  ${line}`])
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
  const showPlan = CAN_PLAN.includes(req.status)
  const showRun = CAN_RUN.includes(req.status) && stages.length > 0 && !allCompleted

  return (
    <div className="stages">
      {stages.length === 0 ? (
        <div className="stages-empty">
          <div className="chat-empty-icon">
            <IconLayers width={22} height={22} />
          </div>
          <p>还没有阶段</p>
          <span>
            {showPlan
              ? '基于 PRD 用 AI 拆分成垂直切片阶段（可并行的自动并行）'
              : '先完成澄清并定稿 PRD，再拆分阶段'}
          </span>
          {showPlan && (
            <button className="primary" onClick={plan} disabled={planning}>
              <IconSparkle />
              {planning ? 'AI 拆分中…（约 1-3 分钟）' : 'AI 拆分阶段'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="stage-list">
            {stages.map((s) => (
              <div key={s.id} className={`stage-card status-${s.status}`}>
                <div className="stage-order">{s.sortOrder}</div>
                <div className="stage-main">
                  <div className="stage-head">
                    <b>{s.title}</b>
                    <span className={`stage-status status-${s.status}`}>
                      {s.status === 'running' && <i className="spinner" />}
                      {STAGE_STATUS_LABELS[s.status]}
                    </span>
                  </div>
                  {s.dependsOn.length > 0 && (
                    <div className="stage-deps">
                      依赖：
                      {s.dependsOn.map((depId, i) => {
                        const dep = stages.find((x) => x.id === depId)
                        return (
                          <span key={depId} className="dep-chip">
                            {dep ? `${dep.sortOrder}. ${dep.title}` : '？'}
                            {i < s.dependsOn.length - 1 ? '' : ''}
                          </span>
                        )
                      })}
                    </div>
                  )}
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
                  <div className="stage-meta">
                    <span className="agent-chip">{s.agentPref || 'claude'}</span>
                    <span className="branch-chip">
                      {req.repoUrl ? `feature/…-s${s.sortOrder}` : '无 git（串行执行）'}
                    </span>
                    {s.status === 'completed' && <span className="done-chip">✓ 证据已存档</span>}
                    {s.status === 'failed' && (
                      <button className="link-btn" onClick={() => retry(s.id)}>
                        重试此阶段
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="stage-toolbar">
            {showRun && !running && (
              <button className="primary" onClick={run}>
                <IconLayers />
                {hasFailed ? '继续执行' : '开始执行'}
              </button>
            )}
            {running && (
              <button className="danger" onClick={stop}>
                <IconX />
                停止执行
              </button>
            )}
            {allCompleted && (
              <div className="stage-all-done">
                全部阶段完成，执行记录与证据已存档到文档中心。AI Review + GitLab MR 将在 P3 接入。
              </div>
            )}
            {!showRun && !running && !allCompleted && req.status === 'executing' && hasFailed && (
              <div className="hint">存在失败阶段，点击阶段卡片上的「重试此阶段」恢复。</div>
            )}
          </div>
        </>
      )}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {eventLog.length > 0 && (
        <div className="event-log">
          <div className="event-log-title">执行事件流</div>
          {eventLog.map((line, i) => (
            <div key={i} className="event-line">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
