import type { Requirement } from '../../shared/types'
import { loadSettings } from '../store/db'
import { runClaude } from '../claude'
import { OrcaDriver } from './orca'
import { emit } from './events'

/**
 * AI 调用统一通道（环节 2/3/4：澄清 / PRD / 阶段拆分）。
 * - settings.aiViaOrca = true：走 orca 一次性 task（runOneShot）
 * - orca 不可用或任务失败：自动回退直连 claude CLI，并广播 ai_fallback 事件
 */
const HEALTH_TTL_MS = 60_000
let healthCache: { ok: boolean; at: number } | null = null

async function orcaHealthy(): Promise<boolean> {
  if (healthCache && Date.now() - healthCache.at < HEALTH_TTL_MS) return healthCache.ok
  const ok = await new OrcaDriver(loadSettings()).healthCheck().catch(() => false)
  healthCache = { ok, at: Date.now() }
  return ok
}

export function invalidateOrcaHealth(): void {
  healthCache = null
}

export async function aiCall(
  req: Requirement,
  prompt: string,
  opts: { timeoutMs?: number } = {}
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 240_000
  const settings = loadSettings()

  if (settings.aiViaOrca) {
    if (await orcaHealthy()) {
      try {
        return await new OrcaDriver(settings).runOneShot(req, prompt, timeoutMs)
      } catch (e) {
        // 任务级失败：回退直连
        emit({ type: 'ai_fallback', reqId: req.id, error: (e as Error).message.slice(0, 300) })
        healthCache = { ok: false, at: Date.now() } // 短期内不再尝试
      }
    }
  }
  return runClaude(prompt, { timeoutMs })
}
