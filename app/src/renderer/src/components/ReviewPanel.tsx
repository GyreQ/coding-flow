import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { Requirement } from '@shared/types'
import { IconCheck, IconExternal, IconSparkle, IconX } from './icons'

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
  const fix = verdict === 'fix_first'
  const mid = confidence !== null && confidence < 90 && confidence >= 60

  return (
    <div>
      {canReview && (
        <div className="card review-empty">
          <div className="stages-empty-icon">
            <IconSparkle width={22} height={22} />
          </div>
          <p>阶段已全部完成</p>
          <span>AI 将以挑刺姿态对照验收标准审查执行证据，给出结构化报告与合并概率</span>
          <button
            className="btn primary"
            onClick={runReview}
            disabled={running}
            style={{ marginTop: 8 }}
          >
            <IconSparkle />
            {running ? 'AI 审查中…（1-5 分钟）' : '开始 AI 审查'}
          </button>
        </div>
      )}

      {confidence !== null && (
        <div className={`card review-hero ${fix ? 'fix' : ''}`}>
          <div className={`score ${fix && mid ? 'mid' : ''}`}>{confidence}</div>
          <div className="review-copy">
            <h2>{fix ? '需先修复阻塞项' : '审查通过，可以合并'}</h2>
            <p>
              免人工改动合并置信度 {confidence}%
              {confidence >= 90
                ? ' — 高置信，可放心合并'
                : confidence >= 60
                  ? ' — 建议人工过目'
                  : ' — 强烈建议先处理阻塞项'}
            </p>
            {result?.summary && <p style={{ marginTop: 6 }}>{result.summary}</p>}
          </div>
          {showMerge && (
            <button className="btn success" onClick={doMerge}>
              <IconCheck />
              确认合并
            </button>
          )}
        </div>
      )}

      {result?.autoMerged && (
        <div className="auto-merged-banner">
          置信度达到自动合并阈值，MR 已自动合并。
          {result.mrWebUrl && (
            <a href={result.mrWebUrl} target="_blank" rel="noreferrer">
              在 GitLab 查看
            </a>
          )}
        </div>
      )}

      {confidence !== null &&
        (blockers.length > 0 || (result && result.nonBlockers.length > 0)) && (
          <div className="review-grid">
            {blockers.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <h2 className="card-title">
                    <IconX />
                    阻塞项
                  </h2>
                  <span className="badge error">{blockers.length} 项</span>
                </div>
                <div className="check-list">
                  {blockers.map((b, i) => (
                    <div key={i} className="check-row block">
                      <IconX />
                      <div className="check-copy">
                        <b>阻塞项 {i + 1}</b>
                        <span>{b}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {result && result.nonBlockers.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <h2 className="card-title">
                    <IconSparkle />
                    非阻塞建议
                  </h2>
                  <span className="badge neutral">{result.nonBlockers.length} 项</span>
                </div>
                <div className="check-list">
                  {result.nonBlockers.map((b, i) => (
                    <div key={i} className="check-row">
                      <IconCheck />
                      <div className="check-copy">
                        <span>{b}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {confidence !== null &&
              blockers.length > 0 &&
              !(result && result.nonBlockers.length > 0) && (
                <p className="review-footnote" style={{ gridColumn: '1 / -1' }}>
                  完整报告已存档到「文档」页：{state?.reportPath}
                </p>
              )}
          </div>
        )}

      {showMerge && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card-head">
            <h2 className="card-title">
              <IconExternal />
              Merge Request
            </h2>
            {mr?.iid ? (
              <span className="badge review">!{mr.iid}</span>
            ) : (
              <span className="badge neutral">本地执行</span>
            )}
          </div>
          <div className="mr-body">
            {mr ? (
              <>
                <div className="mr-branch">
                  {mr.branch} → main
                  {mr.status.startsWith('failed') && `（MR 创建失败：${mr.status.slice(8)}）`}
                  {mr.status === 'pushed_no_mr' && '（GitLab 未配置，请在 GitLab 手动建 MR）'}
                </div>
                {mr.iid ? (
                  result?.mrWebUrl ? (
                    <button className="btn" onClick={() => window.open(result.mrWebUrl!, '_blank')}>
                      <IconExternal />在 GitLab 中查看
                    </button>
                  ) : null
                ) : (
                  <p className="settings-hint">集成分支已推送，无 MR 时确认后直接标记完成。</p>
                )}
              </>
            ) : (
              <p className="settings-hint">本地执行（无关联仓库），确认后直接标记完成。</p>
            )}
            <button className="btn primary" onClick={doMerge}>
              <IconCheck />
              确认合并 MR
            </button>
          </div>
        </section>
      )}

      {req.status === 'merged' && (
        <div className="review-done">
          <IconCheck />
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
