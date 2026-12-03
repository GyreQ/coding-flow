import type { Requirement } from '../../shared/types'
import {
  getRequirement,
  listStages,
  listDocs,
  listDispatchesForReq,
  listEvidenceForDispatch,
  latestDispatchForStage,
  updateRequirementRow,
  insertReview,
  latestReview,
  insertMr,
  latestMr,
  updateMrRow,
  loadSettings
} from '../store/db'
import { readDocFile, saveDocFile } from '../store/docs'
import { newId, runClaude } from '../claude'
import { reviewPrompt } from '../prompts'
import { DirectCliDriver } from './direct'
import { GitlabClient, parseGitlabRepo } from '../gitlab'
import { git } from './proc'

export interface ReviewReport {
  verdict: 'approve' | 'fix_first'
  summary: string
  blockers: string[]
  nonBlockers: string[]
  doneWell: string[]
  /** 0-100：AI 认为无需人工改动即可合并的概率 */
  confidence: number
  mrWebUrl: string | null
  mrIid: number | null
  reportPath: string
  /** P4：达到自动合并阈值并已自动合并 */
  autoMerged: boolean
}

function extractReviewJson(text: string): Record<string, unknown> {
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('AI 审查输出中未找到 JSON 对象')
  return JSON.parse(t.slice(start, end + 1)) as Record<string, unknown>
}

/** 聚合各阶段证据（diff 摘要 + agent 总结） */
function collectStageEvidence(reqId: string): string {
  const stages = listStages(reqId).filter((s) => s.status === 'completed')
  const parts: string[] = []
  for (const s of stages) {
    const dispatch = latestDispatchForStage(s.id)
    if (!dispatch) continue
    const evidence = listEvidenceForDispatch(dispatch.id)
    const diff = evidence.find((e) => e.kind === 'diff_stat')?.payload ?? '（无 diff）'
    const summary = evidence.find((e) => e.kind === 'summary')?.payload ?? ''
    parts.push(
      `### 阶段 ${s.sortOrder}. ${s.title}（${s.agentPref || 'claude'}）\n验收标准：\n${s.acceptance.map((a) => `- ${a}`).join('\n')}\n\ndiff 摘要：\n${diff}\n\nagent 执行总结（尾部）：\n${summary.slice(-1500)}`
    )
  }
  return parts.join('\n\n')
}

/** 把所有完成阶段的分支合进集成分支并推送 */
async function buildIntegrationBranch(req: Requirement): Promise<string> {
  const settings = loadSettings()
  const driver = new DirectCliDriver(settings)
  const repoDir = await driver.ensureRepo(req)
  if (!repoDir) throw new Error('需求未关联仓库，无法创建 MR')

  const stages = listStages(req.id)
    .filter((s) => s.status === 'completed')
    .sort((a, b) => a.sortOrder - b.sortOrder)
  if (stages.length === 0) throw new Error('没有已完成的阶段分支可合并')

  const slug = req.id.slice(-8)
  const integration = `feature/${slug}-integration`
  await git(['checkout', '-B', integration], { cwd: repoDir, timeoutMs: 30_000 }).catch(() =>
    git(['checkout', integration], { cwd: repoDir, timeoutMs: 30_000 })
  )

  for (const s of stages) {
    const branch = `feature/${slug}-s${s.sortOrder}`
    const exists = await git(['branch', '--list', branch], { cwd: repoDir })
    if (!exists.trim()) continue
    try {
      await git(['merge', branch, '--no-edit'], { cwd: repoDir, timeoutMs: 60_000 })
    } catch {
      await git(['merge', '--abort'], { cwd: repoDir }).catch(() => {})
      throw new Error(`合并阶段 ${s.sortOrder}（${s.title}）的分支时出现冲突，请在本地解决后重试`)
    }
  }
  await git(['push', '-u', 'origin', integration], { cwd: repoDir, timeoutMs: 120_000 })
  return integration
}

export async function runReview(reqId: string): Promise<ReviewReport> {
  const req = getRequirement(reqId)
  if (!req) throw new Error(`需求不存在: ${reqId}`)
  if (req.status !== 'executing' && req.status !== 'reviewing') {
    throw new Error('只有执行完成的需求可以进入 AI 审查')
  }
  const stages = listStages(reqId)
  if (stages.length === 0) throw new Error('还没有阶段，先拆分并执行')
  if (!stages.every((s) => s.status === 'completed')) {
    throw new Error('还有未完成的阶段（失败/待执行），全部完成后才能审查')
  }
  const settings = loadSettings()
  const repo = req.repoUrl.trim() ? parseGitlabRepo(req.repoUrl) : null

  updateRequirementRow(reqId, { status: 'reviewing' })

  // 聚合：PRD + 各阶段证据
  const docs = listDocs(reqId)
  const prdDoc = docs.find((d) => d.kind === 'prd')
  const prd = prdDoc ? readDocFile(prdDoc.rel_path).slice(0, 8000) : ''
  const stageEvidence = collectStageEvidence(reqId)

  // AI 审查（interrogate 思路：以挑刺姿态对照验收标准攻击证据）
  const raw = await runClaude(reviewPrompt(req, prd, stageEvidence), { timeoutMs: 300_000 })
  const parsed = extractReviewJson(raw)
  const verdict = parsed.verdict === 'fix_first' ? 'fix_first' : 'approve'
  const confidence = Math.max(0, Math.min(100, Number(parsed.confidence ?? 50) || 50))
  const blockers = Array.isArray(parsed.blockers) ? parsed.blockers.map(String).slice(0, 20) : []
  const nonBlockers = Array.isArray(parsed.nonBlockers)
    ? parsed.nonBlockers.map(String).slice(0, 20)
    : []
  const doneWell = Array.isArray(parsed.doneWell) ? parsed.doneWell.map(String).slice(0, 10) : []
  const summary = String(parsed.summary ?? '').slice(0, 3000)

  // 报告落文档中心
  const reportMd = [
    `# AI 审查报告 · ${req.title}`,
    '',
    `- 结论：${verdict === 'approve' ? '✅ 通过' : '⛔ 需先修复'}`,
    `- 免人工改动合并概率：${confidence}%`,
    `- 阻塞项：${blockers.length} 个 / 非阻塞：${nonBlockers.length} 个`,
    '',
    `## 摘要`,
    summary,
    '',
    `## 阻塞项（必须修复）`,
    ...(blockers.length ? blockers.map((b: string) => `- ${b}`) : ['-（无）']),
    '',
    `## 非阻塞建议`,
    ...(nonBlockers.length ? nonBlockers.map((b: string) => `- ${b}`) : ['-（无）']),
    '',
    `## 做得好的`,
    ...(doneWell.length ? doneWell.map((b: string) => `- ${b}`) : ['-（无）'])
  ].join('\n')
  const reportPath = saveDocFile(reqId, `review-${Date.now()}.md`, reportMd)
  insertReview(newId('rev'), reqId, reportPath, confidence, blockers)

  // 尝试创建 MR（无仓库/GitLab 未配置则跳过，仍进入待合并）
  let mrWebUrl: string | null = null
  let mrIid: number | null = null
  if (req.repoUrl.trim()) {
    try {
      const branch = await buildIntegrationBranch(req)
      if (repo && settings.gitlabHost.trim() && settings.gitlabToken.trim()) {
        const client = new GitlabClient(settings)
        const project = await client.getProject(repo.projectPath)
        const stageList = listStages(reqId)
          .map((s) => `${s.sortOrder}. ${s.title}（${s.status === 'completed' ? '✓' : '✗'}）`)
          .join('\n')
        const mr = await client.createMr({
          projectId: project.id,
          sourceBranch: branch,
          targetBranch: project.defaultBranch,
          title: `feat: ${req.title}`,
          description: `## ${req.title}\n\n### 阶段完成情况\n${stageList}\n\n### AI 审查\n- 结论：${
            verdict === 'approve' ? '通过' : '需先修复'
          }\n- 免人工合并概率：${confidence}%\n- 阻塞项：${blockers.length}\n\n（详细报告见 CodingFlow 文档中心）\n\n---\n由 CodingFlow 编排生成`
        })
        mrWebUrl = mr.webUrl
        mrIid = mr.iid
        insertMr(newId('mr'), reqId, mr.iid, branch, 'open')
      } else {
        insertMr(newId('mr'), reqId, null, branch, 'pushed_no_mr')
      }
    } catch (e) {
      const err = e as Error
      insertMr(newId('mr'), reqId, null, '', `failed: ${err.message.slice(0, 200)}`)
      throw new Error(
        `审查已完成（报告已存档），但 MR 创建失败：${err.message}。可稍后在「审查」页重试推送。`,
        { cause: e }
      )
    }
  }

  updateRequirementRow(reqId, { status: 'awaiting_merge' })

  // P4：自动合并 —— 阈值开启 && 审查通过 && 置信度达标 && MR 已创建
  let autoMerged = false
  const threshold = Math.max(0, Math.min(100, Number(settings.autoMergeThreshold ?? 0)))
  if (threshold > 0 && verdict === 'approve' && confidence >= threshold) {
    try {
      const mrRow = latestMr(reqId)
      if (mrRow?.gitlab_iid && repo) {
        const client2 = new GitlabClient(settings)
        const project2 = await client2.getProject(repo.projectPath)
        const merged = await client2.mergeMr(project2.id, mrRow.gitlab_iid)
        updateMrRow(mrRow.id, { status: 'merged' })
        updateRequirementRow(reqId, { status: 'merged' })
        autoMerged = true
        mrWebUrl = merged.webUrl
      }
    } catch {
      // 自动合并失败不阻塞流程：留在 awaiting_merge，人工在审查页合并
    }
  }

  return {
    verdict,
    summary,
    blockers,
    nonBlockers,
    doneWell,
    confidence,
    mrWebUrl,
    mrIid,
    reportPath,
    autoMerged
  }
}

/** 用户点击合并：调 GitLab API 合 MR → merged */
export async function mergeMr(reqId: string): Promise<{ merged: boolean; webUrl: string | null }> {
  const req = getRequirement(reqId)
  if (!req) throw new Error(`需求不存在: ${reqId}`)
  if (req.status !== 'awaiting_merge') throw new Error('只有待合并的需求可以执行合并')

  const mr = latestMr(reqId)
  const repo = parseGitlabRepo(req.repoUrl)
  if (mr && mr.gitlab_iid && repo) {
    const settings = loadSettings()
    const client = new GitlabClient(settings)
    const project = await client.getProject(repo.projectPath)
    const result = await client.mergeMr(project.id, mr.gitlab_iid)
    updateMrRow(mr.id, { status: 'merged' })
    updateRequirementRow(reqId, { status: 'merged' })
    return { merged: true, webUrl: result.webUrl }
  }

  // 无 MR（本地执行/未配置 GitLab）：直接标记合并完成
  if (mr) updateMrRow(mr.id, { status: 'merged' })
  updateRequirementRow(reqId, { status: 'merged' })
  return { merged: true, webUrl: null }
}

export function getReviewState(reqId: string): {
  review: { confidence: number; blockers: string[]; reportPath: string; createdAt: string } | null
  mr: { iid: number | null; branch: string; status: string } | null
} {
  const review = latestReview(reqId)
  const mr = latestMr(reqId)
  return {
    review: review
      ? {
          confidence: review.confidence,
          blockers: review.blockers,
          reportPath: review.report_path,
          createdAt: review.created_at
        }
      : null,
    mr: mr ? { iid: mr.gitlab_iid, branch: mr.branch, status: mr.status } : null
  }
}

export { listDispatchesForReq }
