import type { Requirement, Stage } from '../../shared/types'
import {
  getRequirement,
  insertStage,
  insertDoc,
  insertDispatch,
  insertEvidence,
  latestDispatchForStage,
  listStages,
  listDocs,
  finishDispatch,
  updateStageRow,
  updateRequirementRow,
  loadSettings
} from '../store/db'
import { readDocFile, saveDocFile } from '../store/docs'
import { newId } from '../claude'
import { stageExecPrompt, stageSplitPrompt } from '../prompts'
import { DirectCliDriver, type StageExecResult } from './direct'
import { OrcaDriver } from './orca'
import { aiCall } from './aichannel'
import { emit } from './events'
export type { StageEvent } from './events'

// ---------- 阶段规划：PRD → stage DAG ----------

interface PlannedStage {
  title: string
  prompt: string
  dependsOn: number[]
  acceptance: string[]
  agentPref: string
  modelPref: string
}

function extractJsonArray(text: string): PlannedStage[] {
  let t = text.trim()
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) t = fence[1].trim()
  const start = t.indexOf('[')
  const end = t.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI 输出中未找到 JSON 数组')
  }
  const parsed = JSON.parse(t.slice(start, end + 1)) as PlannedStage[]
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('阶段数组为空')
  return parsed
}

export async function planStages(reqId: string): Promise<Stage[]> {
  const req = getRequirement(reqId)
  if (!req) throw new Error(`需求不存在: ${reqId}`)
  if (req.status !== 'planned') throw new Error('只有"已规划"状态的需求可以拆分阶段')

  const docs = listDocs(reqId).filter((d) => d.kind === 'prd')
  if (docs.length === 0) throw new Error('找不到 PRD，请先在澄清完成后定稿 PRD')
  const prd = readDocFile(docs[0].rel_path)

  const out = await aiCall(req, stageSplitPrompt(req, prd), { timeoutMs: 180_000 })
  const planned = extractJsonArray(out)
  if (planned.length > 10) planned.length = 10

  // 先全部插入拿到 id，再回填依赖
  const inserted: Stage[] = planned.map((p, i) =>
    insertStage(newId('stg'), reqId, {
      title: String(p.title ?? `阶段 ${i + 1}`).slice(0, 120),
      prompt: String(p.prompt ?? ''),
      dependsOn: [],
      agentPref: String(p.agentPref ?? 'claude').toLowerCase() === 'codex' ? 'codex' : 'claude',
      modelPref: String(p.modelPref ?? ''),
      acceptance: Array.isArray(p.acceptance) ? p.acceptance.map(String) : [],
      sortOrder: i + 1
    })
  )
  for (let i = 0; i < planned.length; i++) {
    const deps = Array.isArray(planned[i].dependsOn) ? planned[i].dependsOn : []
    const depIds = deps
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 1 && d <= inserted.length && d !== i + 1)
      .map((d) => inserted[d - 1].id)
    if (depIds.length > 0) {
      updateStageRow(inserted[i].id, { depends_on: JSON.stringify(depIds) })
    }
  }
  const stages = listStages(reqId)

  // 拆分方案也归档到文档中心
  const planMd = [
    `# 阶段拆分 · ${req.title}`,
    '',
    ...stages.map(
      (s) =>
        `## ${s.sortOrder}. ${s.title}\n\n依赖：${
          s.dependsOn.length
            ? s.dependsOn
                .map((id) => {
                  const dep = stages.find((x) => x.id === id)
                  return dep ? `${dep.sortOrder}. ${dep.title}` : id
                })
                .join('、')
            : '无（可并行）'
        }\n\n执行 prompt：\n\n${s.prompt}\n\n验收标准：\n${s.acceptance.map((a) => `- ${a}`).join('\n')}\n`
    )
  ].join('\n')
  const relPath = saveDocFile(reqId, `stage-plan-${Date.now()}.md`, planMd)
  insertDoc(newId('doc'), reqId, 'stage_prompt', `阶段拆分 · ${req.title}`, relPath)

  emit({ type: 'planned', reqId, count: stages.length })
  return stages
}

// ---------- 调度执行 ----------

interface RunState {
  reqId: string
  provider: 'orca' | 'direct'
  controller: AbortController
  inFlight: Set<string> // stageId
  stopped: boolean
  finished: Promise<void>
}

const runs = new Map<string, RunState>()

export function isRunning(reqId: string): boolean {
  const r = runs.get(reqId)
  return !!r && r.inFlight.size > 0
}

/** upstream handoff：已完成阶段的 diff 摘要 + 总结尾部 */
function upstreamSummaries(stages: Stage[]): string {
  const done = stages.filter((s) => s.status === 'completed')
  if (done.length === 0) return ''
  return done
    .map((s) => `### ${s.sortOrder}. ${s.title}（已完成）\n${s.prompt.slice(0, 400)}`)
    .join('\n\n')
    .slice(0, 4000)
}

async function saveStageArtifacts(
  req: Requirement,
  stage: Stage,
  result: StageExecResult,
  dispatchId: string
): Promise<void> {
  // transcript 落文档中心（workspace 删了也还在）
  const relPath = saveDocFile(
    req.id,
    `stage-${stage.sortOrder}-transcript-${Date.now()}.md`,
    `# 执行记录 · ${stage.sortOrder}. ${stage.title}\n\n- provider: ${result.provider}\n- worktree: ${result.worktree || '（orca 管理）'}\n- branch: ${result.branch || '（无）'}\n\n---\n\n${result.transcript}\n`
  )
  insertDoc(
    newId('doc'),
    req.id,
    'transcript',
    `执行记录 · ${stage.sortOrder}. ${stage.title}`,
    relPath
  )
  // 证据行
  insertEvidence(newId('ev'), dispatchId, 'transcript', { relPath })
  if (result.diffStat) insertEvidence(newId('ev'), dispatchId, 'diff_stat', result.diffStat)
  insertEvidence(newId('ev'), dispatchId, 'summary', result.transcript.slice(-2000))
}

export function startRun(reqId: string): { started: boolean } {
  const req = getRequirement(reqId)
  if (!req) throw new Error(`需求不存在: ${reqId}`)
  if (req.status !== 'planned' && req.status !== 'executing') {
    throw new Error('只有"已规划/执行中"的需求可以启动执行')
  }
  const existing = runs.get(reqId)
  if (existing && existing.inFlight.size > 0) {
    return { started: false } // 已在跑
  }

  const stages = listStages(reqId)
  if (stages.length === 0) throw new Error('还没有阶段，先执行 AI 拆分')

  const controller = new AbortController()
  const state: RunState = {
    reqId,
    provider: 'direct',
    controller,
    inFlight: new Set(),
    stopped: false,
    finished: Promise.resolve()
  }
  runs.set(reqId, state)

  state.finished = (async (): Promise<void> => {
    const settings = loadSettings()
    // 提前解析 repo（有 repo 才允许并行）
    const direct = new DirectCliDriver(settings)
    const repoDir = await direct.ensureRepo(req).catch(() => null)
    const parallel = !!repoDir

    const orca = new OrcaDriver(settings)
    const useOrca = await orca.healthCheck().catch(() => false)
    state.provider = useOrca ? 'orca' : 'direct'
    let orcaRunId = ''
    if (useOrca) {
      try {
        orcaRunId = await orca.createRun(req)
      } catch {
        state.provider = 'direct'
      }
    }

    if (req.status === 'planned') updateRequirementRow(reqId, { status: 'executing' })
    emit({ type: 'run_started', reqId, provider: state.provider })

    // 失败快速止血：任一阶段失败后不再派发新阶段（在跑的跑完）
    let failed = false

    const loop = async (): Promise<void> => {
      for (;;) {
        if (state.stopped || failed) return
        const all = listStages(reqId)
        const dispatchable = all.filter((s) => {
          if (s.status !== 'pending') return false
          return s.dependsOn.every((depId) => {
            const dep = all.find((x) => x.id === depId)
            return dep?.status === 'completed'
          })
        })
        const candidates = parallel ? dispatchable : dispatchable.slice(0, 1)
        if (candidates.length === 0) {
          if (state.inFlight.size === 0) return // 没在跑的也没可派发的：结束
          // 等在跑的完成后再看
          await new Promise((r) => setTimeout(r, 1500))
          continue
        }
        if (!parallel && state.inFlight.size >= 1) {
          // 串行模式：等当前阶段完成
          await new Promise((r) => setTimeout(r, 1500))
          continue
        }
        for (const stage of candidates) {
          if (state.stopped || failed) return
          void dispatchStage(state, stage, all, {
            direct,
            orca: useOrca ? orca : null,
            orcaRunId
          }).then((ok) => {
            if (!ok) failed = true
          })
        }
      }
    }
    await loop()

    // 收尾
    const finalStages = listStages(reqId)
    if (state.stopped) {
      emit({ type: 'run_stopped', reqId })
    } else if (finalStages.every((s) => s.status === 'completed')) {
      emit({ type: 'run_done', reqId })
    } else if (failed) {
      const err = finalStages.find((s) => s.status === 'failed')
      emit({
        type: 'stage_failed',
        reqId,
        stageId: err?.id ?? '',
        stageTitle: err?.title ?? '',
        error: '存在失败阶段，执行已暂停。可修复后重试失败阶段。'
      })
    }
  })()

  return { started: true }
}

async function dispatchStage(
  state: RunState,
  stage: Stage,
  allStages: Stage[],
  drivers: {
    direct: DirectCliDriver
    orca: OrcaDriver | null
    orcaRunId: string
  }
): Promise<boolean> {
  const req = getRequirement(state.reqId)!
  state.inFlight.add(stage.id)
  updateStageRow(stage.id, { status: 'running' })
  emit({ type: 'stage_dispatched', reqId: state.reqId, stageId: stage.id, stageTitle: stage.title })

  const execPrompt = stageExecPrompt(req, stage, upstreamSummaries(allStages))
  const settings = loadSettings()
  const maxRetries = Math.max(0, Math.min(3, Number(settings.stageMaxRetries ?? 0)))

  let result: StageExecResult | null = null
  let error = ''

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (state.controller.signal.aborted || state.stopped) break
    if (attempt > 0) {
      emit({
        type: 'stage_retry',
        reqId: state.reqId,
        stageId: stage.id,
        stageTitle: stage.title,
        attempt
      })
      await new Promise((r) => setTimeout(r, 3000))
    }
    result = null
    error = ''
    // orca 失败自动降级 direct（单阶段粒度）
    if (drivers.orca && drivers.orcaRunId) {
      const dispatchId = newId('dsp')
      try {
        insertDispatch(dispatchId, stage.id, 'orca', '', '', '')
        result = await drivers.orca.executeStage(
          { req, stage, execPrompt, signal: state.controller.signal },
          drivers.orcaRunId
        )
        finishDispatch(dispatchId, result.dispatchRef)
      } catch (e) {
        error = `orca 执行失败，降级 direct：${(e as Error).message}`
        result = null
      }
    }
    if (!result) {
      const dispatchId = newId('dsp')
      try {
        insertDispatch(dispatchId, stage.id, 'direct', '', '', '')
        result = await drivers.direct.executeStage({
          req,
          stage,
          execPrompt,
          signal: state.controller.signal
        })
        finishDispatch(dispatchId, result.dispatchRef)
      } catch (e) {
        error = (e as Error).message
      }
    }
    if (result) break // 成功即止
    if (state.stopped) break
  }

  state.inFlight.delete(stage.id)

  // 找到本阶段实际的 dispatch 记录（最新一条）用于挂证据
  const dispatch = latestDispatchForStage(stage.id)

  if (result) {
    updateStageRow(stage.id, { status: 'completed' })
    if (dispatch) await saveStageArtifacts(req, stage, result, dispatch.id)
    emit({
      type: 'stage_completed',
      reqId: state.reqId,
      stageId: stage.id,
      stageTitle: stage.title
    })
    return true
  }
  updateStageRow(stage.id, { status: 'failed' })
  if (dispatch) insertEvidence(newId('ev'), dispatch.id, 'error', error.slice(0, 4000))
  emit({
    type: 'stage_failed',
    reqId: state.reqId,
    stageId: stage.id,
    stageTitle: stage.title,
    error: error.slice(0, 500)
  })
  return false
}

export function stopRun(reqId: string): void {
  const state = runs.get(reqId)
  if (!state) return
  state.stopped = true
  state.controller.abort()
}

/** 失败重试：failed → pending，若调度器已停则重新拉起 */
export function retryStage(reqId: string, stageId: string): void {
  const stage = listStages(reqId).find((s) => s.id === stageId)
  if (!stage) throw new Error('阶段不存在')
  if (stage.status !== 'failed') throw new Error('只有失败阶段可以重试')
  updateStageRow(stageId, { status: 'pending' })
  const state = runs.get(reqId)
  if (!state || (state.inFlight.size === 0 && state.stopped)) {
    startRun(reqId)
  }
}

export async function awaitRun(reqId: string): Promise<void> {
  await runs.get(reqId)?.finished
}

export { emit as emitStageEvent }
