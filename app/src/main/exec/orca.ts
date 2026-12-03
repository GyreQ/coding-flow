import type { Requirement, Stage } from '../../shared/types'
import type { AppSettings } from '../../shared/types'
import { commandExists, runProc } from './proc'
import type { StageExecInput, StageExecResult } from './direct'

/**
 * OrcaDriver：主执行层，基于 orca orchestration CLI（experimental）。
 * CLI 契约（P0 验证）：
 *   orca orchestration run-create --objective <text> --json
 *   orca orchestration task-create --run <id> --spec <prompt> --task-title <t> --json
 *   orca orchestration worker-start --task <id> --worktree new-child --agent <a> [--model <m>] --json
 *   orca orchestration check --wait --types worker_done,escalation,question --timeout-ms <n> --json
 *   orca orchestration worker-read --dispatch <id> --json
 * 任一环节失败由调度器降级到 DirectCliDriver。
 */
/** 需求级 AI 调用 run 缓存（澄清/PRD/拆分共享一个 orca run） */
const aiRuns = new Map<string, string>()

export class OrcaDriver {
  constructor(private readonly settings: AppSettings) {}

  async healthCheck(): Promise<boolean> {
    if (!(await commandExists('orca'))) return false
    try {
      const out = await runProc('orca', ['status', '--json'], { timeoutMs: 8_000 })
      return out.includes('"running"') || out.includes('"ok"') || out.includes('"connected"')
    } catch {
      return false
    }
  }

  private async orchestration(
    args: string[],
    timeoutMs = 30_000
  ): Promise<Record<string, unknown>> {
    const out = await runProc('orca', ['orchestration', ...args, '--json'], { timeoutMs })
    try {
      return JSON.parse(out) as Record<string, unknown>
    } catch {
      throw new Error(`orca orchestration 输出无法解析为 JSON: ${out.slice(0, 500)}`)
    }
  }

  /** 需求级 Run（幂等存内存即可：每需求一个 run，重跑则新建） */
  async createRun(req: Requirement): Promise<string> {
    const r = await this.orchestration(['run-create', '--objective', `CodingFlow: ${req.title}`])
    const id = (r.runId ?? r.id ?? r.run_id) as string | undefined
    if (!id) throw new Error('orca run-create 未返回 run id')
    return id
  }

  async createTask(runId: string, stage: Stage): Promise<string> {
    const spec = `${stage.prompt}\n\n验收标准：\n${stage.acceptance.map((a) => `- ${a}`).join('\n')}`
    const r = await this.orchestration([
      'task-create',
      '--run',
      runId,
      '--spec',
      spec,
      '--task-title',
      stage.title
    ])
    const id = (r.taskId ?? r.id ?? r.task_id) as string | undefined
    if (!id) throw new Error('orca task-create 未返回 task id')
    return id
  }

  /** 派发 worker 并阻塞等待完成事件（worker_done），返回 transcript */
  async executeStage(input: StageExecInput, runId: string): Promise<StageExecResult> {
    const { req, stage, execPrompt } = input
    const taskId = await this.createTask(runId, { ...stage, prompt: execPrompt })
    const route = this.settings.agentRoutes?.[req.type as keyof typeof this.settings.agentRoutes]
    const agent = (
      stage.agentPref?.trim() ||
      route?.agent?.trim() ||
      this.settings.defaultAgent ||
      'claude'
    ).toLowerCase()
    const model = stage.modelPref?.trim() || route?.model?.trim() || ''
    const startArgs = [
      'worker-start',
      '--task',
      taskId,
      '--worktree',
      'new-child',
      '--agent',
      agent === 'codex' ? 'codex' : 'claude'
    ]
    if (model) startArgs.push('--model', model)
    const started = await this.orchestration(startArgs, 60_000)
    const dispatchId = (started.dispatchId ?? started.id ?? started.dispatch_id) as
      string | undefined
    if (!dispatchId) throw new Error('orca worker-start 未返回 dispatch id')

    // 阻塞等待 worker_done（1 小时上限，靠 escalation/question 兜不住时超时报错）
    const check = await this.orchestration(
      [
        'check',
        '--wait',
        '--types',
        'worker_done,escalation,question',
        '--timeout-ms',
        String(3_600_000)
      ],
      3_700_000
    )

    let transcript: string
    try {
      const read = await this.orchestration(['worker-read', '--dispatch', dispatchId])
      transcript = String(read.transcript ?? read.output ?? JSON.stringify(read, null, 2))
    } catch {
      transcript = JSON.stringify(check, null, 2)
    }

    return {
      provider: 'orca',
      dispatchRef: dispatchId,
      worktree: '',
      branch: '',
      transcript,
      diffStat: '',
      exitOk: true
    }
  }

  /** 需求级 AI 调用 run（懒创建 + 缓存） */
  async getOrCreateAiRun(req: { id: string; title: string }): Promise<string> {
    const cached = aiRuns.get(req.id)
    if (cached) return cached
    const runId = await this.createRun({ ...req, title: `AI: ${req.title}` } as never)
    aiRuns.set(req.id, runId)
    return runId
  }

  /**
   * 通用一次性 AI 任务（澄清/PRD/拆分等请求-响应式调用）：
   * task-create → worker-start → check --wait worker_done → worker-read
   */
  async runOneShot(
    req: { id: string; title: string; type: string },
    prompt: string,
    timeoutMs: number
  ): Promise<string> {
    const runId = await this.getOrCreateAiRun(req)
    const taskId = await this.orchestration(
      ['task-create', '--run', runId, '--spec', prompt, '--task-title', `AI ${Date.now()}`],
      30_000
    ).then((r) => {
      const id = (r.taskId ?? r.id ?? r.task_id) as string | undefined
      if (!id) throw new Error('orca task-create 未返回 task id')
      return id
    })

    const route = this.settings.agentRoutes?.[req.type as keyof typeof this.settings.agentRoutes]
    const agent = (route?.agent?.trim() || this.settings.defaultAgent || 'claude').toLowerCase()
    const model = route?.model?.trim() ?? ''
    const startArgs = [
      'worker-start',
      '--task',
      taskId,
      '--agent',
      agent === 'codex' ? 'codex' : 'claude'
    ]
    if (model) startArgs.push('--model', model)
    const started = await this.orchestration(startArgs, 60_000)
    const dispatchId = (started.dispatchId ?? started.id ?? started.dispatch_id) as
      string | undefined
    if (!dispatchId) throw new Error('orca worker-start 未返回 dispatch id')

    await this.orchestration(
      [
        'check',
        '--wait',
        '--types',
        'worker_done,escalation,question',
        '--timeout-ms',
        String(timeoutMs)
      ],
      timeoutMs + 60_000
    )

    try {
      const read = await this.orchestration(['worker-read', '--dispatch', dispatchId], 30_000)
      const out = (read.transcript ?? read.output ?? read.result) as string | undefined
      return out ?? JSON.stringify(read)
    } catch {
      return `（orca worker-read 读取失败，task=${taskId}）`
    }
  }
}
