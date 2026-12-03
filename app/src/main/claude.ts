import { spawn } from 'child_process'
import { randomUUID } from 'crypto'

export interface ClaudeRunOptions {
  timeoutMs?: number
  cwd?: string
}

export class ClaudeCliError extends Error {
  constructor(
    message: string,
    public readonly stderr: string
  ) {
    super(message)
    this.name = 'ClaudeCliError'
  }
}

/**
 * 无头调用 claude CLI，返回 result 文本。
 * claude -p "<prompt>" --output-format json 输出 {type:"result", result:"..."}。
 */
export function runClaude(prompt: string, opts: ClaudeRunOptions = {}): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 240_000
  return new Promise((resolve, reject) => {
    const child = spawn('claude', ['-p', prompt, '--output-format', 'json'], {
      cwd: opts.cwd,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new ClaudeCliError(`claude CLI 超时（${timeoutMs}ms）`, stderr))
    }, timeoutMs)

    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))

    child.on('error', (err) => {
      clearTimeout(timer)
      reject(
        new ClaudeCliError(
          `无法启动 claude CLI（${err.message}）。请确认 claude 已安装并在 PATH 中。`,
          stderr
        )
      )
    })

    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        reject(new ClaudeCliError(`claude CLI 退出码 ${code}`, stderr))
        return
      }
      try {
        const parsed = JSON.parse(stdout)
        if (parsed?.type === 'result' && typeof parsed.result === 'string') {
          resolve(parsed.result)
        } else {
          reject(new ClaudeCliError('claude CLI 返回了无法解析的输出', stdout.slice(0, 2000)))
        }
      } catch (e) {
        reject(
          new ClaudeCliError(`解析 claude 输出失败: ${(e as Error).message}`, stdout.slice(0, 2000))
        )
      }
    })
  })
}

export function newId(prefix = ''): string {
  const id = randomUUID()
  return prefix ? `${prefix}_${id}` : id
}
