import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Requirement } from '@shared/types'
import { IconArrowRight, IconGitBranch, IconSparkle } from './icons'

export default function ReviewPanel({
  req,
  onRefresh
}: {
  req: Requirement
  onRefresh: () => Promise<void>
}): JSX.Element {
  const [state, setState] = useState<{
    confidence: number
    blockers: string[]
    reportPath: string
  } | null>(null)
  const [mr, setMr] = useState<{ iid: number | null; branch: string; status: string } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{
    verdict: 'approve' | 'fix_first'
    summary: string
    confidence: number
    mrWebUrl: string | null
    blockers: string[]
    nonBlockers: string[]
    autoMerged: boolean
  } | null>(null)

  const reload = useCallback(async () => {
    try {
      const s = await window.api.review.state(req.id)
      setState(s.review)
      setMr(s.mr)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [req.id])

  useEffect(() => {
    reload()
  }, [reload])

  const canReview = req.status === 'executing'
  const showMerge = req.status === 'awaiting_merge'

  const runReview = async (): Promise<void> => {
    setRunning(true)
    setError('')
    setResult(null)
    try {
      const r = await window.api.review.run(req.id)
      setResult(r)
      await reload()
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
      await onRefresh()
    } finally {
      setRunning(false)
    }
  }

  const doMerge = async (): Promise<void> => {
    if (
      !confirm(
        `确认合并「${req.title}」？${mr?.iid ? '将通过 GitLab API 合并 MR。' : '（无 MR，直接标记完成）'}`
      )
    ) {
      return
    }
    setError('')
    try {
      const r = await window.api.review.merge(req.id)
      if (r.webUrl) window.open(r.webUrl, '_blank')
      await onRefresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const confidence = result?.confidence ?? state?.confidence ?? null
  const blockers = result?.blockers ?? state?.blockers ?? []
  const verdict =
    result?.verdict ?? (state ? (state.blockers.length > 0 ? 'fix_first' : 'approve') : null)

  return (
    <div className="review">
      {canReview && (
        <div className="review-cta">
          <div className="chat-empty-icon">
            <IconSparkle width={22} height={22} />
          </div>
          <p>阶段已全部完成</p>
          <span>AI 将以挑刺姿态对照验收标准审查执行证据，给出结构化报告与合并概率</span>
          <button className="primary" onClick={runReview} disabled={running}>
            <IconSparkle />
            {running ? 'AI 审查中…（1-5 分钟）' : '开始 AI 审查'}
          </button>
        </div>
      )}

      {confidence !== null && (
        <div className={`review-card ${verdict === 'fix_first' ? 'verdict-fix' : 'verdict-ok'}`}>
          <div className="review-head">
            <div className="confidence-ring">
              <svg viewBox="0 0 36 36" width="52" height="52" aria-hidden>
                <circle
                  cx="18"
                  cy="18"
                  r="15.5"
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="4"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="15.5"
                  fill="none"
                  stroke={
                    confidence >= 90
                      ? 'var(--success)'
                      : confidence >= 60
                        ? 'var(--warning)'
                        : 'var(--danger)'
                  }
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={`${(confidence / 100) * 97.4} 97.4`}
                  transform="rotate(-90 18 18)"
                />
                <text
                  x="18"
                  y="21.5"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill="var(--fg)"
                >
                  {confidence}
                </text>
              </svg>
            </div>
            <div className="review-verdict">
              <b>{verdict === 'fix_first' ? '⛔ 需先修复' : '✅ 审查通过'}</b>
              <span>
                免人工改动合并概率 {confidence}%
                {confidence >= 90
                  ? ' — 高置信，可放心合并'
                  : confidence >= 60
                    ? ' — 建议人工过目'
                    : ' — 强烈建议先处理阻塞项'}
              </span>
            </div>
          </div>

          {result?.summary && <p className="review-summary">{result.summary}</p>}

          {result?.autoMerged && (
            <div className="auto-merged-banner">
              置信度达到自动合并阈值，MR 已自动合并。
              {result.mrWebUrl && (
                <a href={result.mrWebUrl} target="_blank" rel="noreferrer">
                  查看 <IconArrowRight width={11} height={11} />
                </a>
              )}
            </div>
          )}

          {blockers.length > 0 && (
            <div className="review-section fix">
              <h4>阻塞项（{blockers.length}）</h4>
              <ul>
                {blockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          {result && result.nonBlockers.length > 0 && (
            <div className="review-section">
              <h4>非阻塞建议（{result.nonBlockers.length}）</h4>
              <ul>
                {result.nonBlockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="review-footnote">完整报告已存档到「文档」页。</p>
        </div>
      )}

      {showMerge && (
        <div className="merge-card">
          <div className="merge-head">
            <IconGitBranch />
            <b>待合并</b>
          </div>
          {mr?.iid ? (
            <p>
              MR !{mr.iid} · 分支 <code>{mr.branch}</code>
              {result?.mrWebUrl && (
                <a href={result.mrWebUrl} target="_blank" rel="noreferrer">
                  在 GitLab 打开 <IconArrowRight width={11} height={11} />
                </a>
              )}
            </p>
          ) : mr ? (
            <p>
              集成分支 <code>{mr.branch}</code> 已推送
              {mr.status.startsWith('failed') && (
                <span className="mr-failed">MR 创建失败：{mr.status.slice(8)}</span>
              )}
              {mr.status === 'pushed_no_mr' && '（GitLab 未配置，请在 GitLab 手动建 MR）'}
            </p>
          ) : (
            <p>本地执行（无关联仓库），确认后直接标记完成。</p>
          )}
          <button className="primary" onClick={doMerge}>
            确认合并
          </button>
        </div>
      )}

      {req.status === 'merged' && (
        <div className="stage-all-done">
          该需求已合并。报告、执行记录与全部文档永久保留在文档中心。
        </div>
      )}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
