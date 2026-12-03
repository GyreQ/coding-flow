import { spawn } from 'child_process'

export interface RunOptions {
  cwd?: string
  timeoutMs?: number
  env?: Record<string, string>
  signal?: AbortSignal
}

export class ProcError extends Error {
  constructor(
    message: string,
    public readonly stdout: string,
    public readonly stderr: string
  ) {
    super(message)
    this.name = 'ProcError'
  }
}

/** 通用子进程执行：成功 resolve stdout，失败/超时 reject ProcError */
export function runProc(command: string, args: string[], opts: RunOptions = {}): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 30_000
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: opts.cwd,
      env: { ...process.env, NO_COLOR: '1', ...(opts.env ?? {}) },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new ProcError(`${command} 超时（${timeoutMs}ms）`, stdout, stderr))
    }, timeoutMs)
    const onAbort = (): void => {
      child.kill('SIGKILL')
    }
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    child.on('error', (err) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      reject(new ProcError(`无法启动 ${command}: ${err.message}`, stdout, stderr))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      if (opts.signal?.aborted) {
        reject(new ProcError(`${command} 已被中止`, stdout, stderr))
        return
      }
      if (code !== 0) {
        reject(new ProcError(`${command} 退出码 ${code}`, stdout, stderr))
      } else {
        resolve(stdout)
      }
    })
  })
}

/** 检查命令是否可用（不执行业务副作用） */
export async function commandExists(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('command', ['-v', command], {
      shell: true,
      stdio: 'ignore'
    })
    child.on('error', () => resolve(false))
    child.on('close', (code) => resolve(code === 0))
  })
}

/** git 命令封装：显式清空继承的全局代理配置，避免死代理把 clone/worktree 全搞挂 */
export function git(args: string[], opts: RunOptions = {}): Promise<string> {
  return runProc('git', ['-c', 'http.proxy=', '-c', 'https.proxy=', ...args], opts)
}
