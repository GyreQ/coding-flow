import { spawn } from 'child_process'
import { existsSync, mkdirSync } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import type { AppSettings, Requirement, Stage } from '../../shared/types'
import { git, runProc } from './proc'

export interface StageExecInput {
  req: Requirement
  stage: Stage
  execPrompt: string
  signal?: AbortSignal
}

export interface StageExecResult {
  provider: 'orca' | 'direct'
  dispatchRef: string
  worktree: string
  branch: string
  transcript: string
  diffStat: string
  exitOk: boolean
}

/**
 * DirectCLIDriver：兜底执行层。
 * - workspace：settings.workspaceRoot/<reqId>，首次进入时 clone repo（若有）
 * - 并行隔离：有 repo 时每阶段一个 git worktree + 独立分支；无 repo 时退化为共享目录（调度器会强制串行）
 * - 执行：spawn claude -p / codex exec，stdout 作为 transcript
 */
export class DirectCliDriver {
  constructor(private readonly settings: AppSettings) {}

  workspaceRoot(): string {
    const raw = this.settings.workspaceRoot?.trim()
    const root = raw
      ? raw.replace(/^~(?=\/|$)/, homedir())
      : join(homedir(), 'codingflow-workspaces')
    mkdirSync(root, { recursive: true })
    return root
  }

  reqDir(req: Requirement): string {
    const dir = join(this.workspaceRoot(), req.id)
    mkdirSync(dir, { recursive: true })
    return dir
  }

  /** 确保仓库已 clone（幂等），返回 repo 根目录；无 repoUrl 返回 null */
  async ensureRepo(req: Requirement): Promise<string | null> {
    if (!req.repoUrl.trim()) return null
    const dir = this.reqDir(req)
    const repoDir = join(dir, 'repo')
    if (existsSync(join(repoDir, '.git'))) return repoDir
    await git(['clone', req.repoUrl.trim(), repoDir], { timeoutMs: 300_000 })
    return repoDir
  }

  /** 为阶段准备隔离工作区：worktree + 分支；无 repo 时返回 req 目录本身 */
  async prepareWorktree(
    req: Requirement,
    stage: Stage
  ): Promise<{ worktree: string; branch: string; repoDir: string | null; baseSha: string }> {
    const repoDir = await this.ensureRepo(req)
    const slug = req.id.slice(-8)
    const branch = `feature/${slug}-s${stage.sortOrder}`
    if (!repoDir) {
      return { worktree: this.reqDir(req), branch: '', repoDir: null, baseSha: '' }
    }
    const worktree = join(this.reqDir(req), `wt-${stage.sortOrder}`)
    if (existsSync(worktree)) {
      // 上一次运行留下的 worktree，先移除（分支若存在则复用）
      await git(['worktree', 'remove', '--force', worktree], { cwd: repoDir }).catch(() => {})
    }
    const branches = await git(['branch', '--list', branch], { cwd: repoDir })
    if (branches.trim()) {
      await git(['worktree', 'add', worktree, branch], { cwd: repoDir, timeoutMs: 60_000 })
    } else {
      await git(['worktree', 'add', '-b', branch, worktree], { cwd: repoDir, timeoutMs: 60_000 })
    }
    const baseSha = (await git(['rev-parse', 'HEAD'], { cwd: worktree })).trim()
    return { worktree, branch, repoDir, baseSha }
  }

  /** 阶段执行偏好解析：stage 显式指定 > 需求类型路由表 > 默认 agent */
  resolvePrefs(stage: Stage, reqType: string): { agent: string; model: string } {
    const route = this.settings.agentRoutes?.[reqType as keyof typeof this.settings.agentRoutes]
    const agent =
      stage.agentPref?.trim() || route?.agent?.trim() || this.settings.defaultAgent || 'claude'
    const model = stage.modelPref?.trim() || route?.model?.trim() || ''
    return { agent: agent.toLowerCase(), model }
  }

  /** 派发阶段执行（阻塞直至 agent 进程结束），超时上限 30 分钟 */
  async executeStage(input: StageExecInput): Promise<StageExecResult> {
    const { req, stage, execPrompt } = input
    const { worktree, branch, baseSha } = await this.prepareWorktree(req, stage)
    const { agent, model } = this.resolvePrefs(stage, req.type)

    let transcript: string
    if (agent === 'claude') {
      transcript = await this.runClaude(execPrompt, worktree, input.signal, model)
    } else if (agent === 'codex') {
      transcript = await runProc('codex', ['exec', ...(model ? ['-m', model] : []), execPrompt], {
        cwd: worktree,
        timeoutMs: 1_800_000,
        signal: input.signal
      })
    } else {
      throw new Error(`不支持的 agent: ${agent}（当前支持 claude / codex）`)
    }

    let diffStat = ''
    if (branch && baseSha) {
      diffStat = (
        await git(['diff', '--stat', baseSha], { cwd: worktree, timeoutMs: 30_000 }).catch(() => '')
      ).trim()
    }

    return {
      provider: 'direct',
      dispatchRef: `direct-${stage.id}`,
      worktree,
      branch,
      transcript,
      diffStat,
      exitOk: true
    }
  }

  private runClaude(
    prompt: string,
    cwd: string,
    signal?: AbortSignal,
    model?: string
  ): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const args = ['-p', prompt, '--output-format', 'json']
      if (model) args.push('--model', model)
      const child = spawn('claude', args, {
        cwd,
        env: { ...process.env, NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let stdout = ''
      let stderr = ''
      const timer = setTimeout(() => {
        child.kill('SIGKILL')
        reject(new Error(`claude 执行超时（30 分钟）\n${stderr.slice(0, 500)}`))
      }, 1_800_000)
      const onAbort = (): void => {
        child.kill('SIGKILL')
        reject(new Error('claude 执行已被用户中止'))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
      child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
      child.on('error', (err) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        reject(new Error(`无法启动 claude CLI: ${err.message}`))
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        if (signal?.aborted) {
          reject(new Error('claude 执行已被用户中止'))
          return
        }
        if (code !== 0) {
          reject(new Error(`claude CLI 退出码 ${code}\n${stderr.slice(0, 2000)}`))
          return
        }
        try {
          const parsed = JSON.parse(stdout)
          if (parsed?.type === 'result' && typeof parsed.result === 'string') {
            resolve(parsed.result)
          } else {
            resolve(stdout.slice(0, 50_000))
          }
        } catch {
          resolve(stdout.slice(0, 50_000))
        }
      })
    })
  }
}
