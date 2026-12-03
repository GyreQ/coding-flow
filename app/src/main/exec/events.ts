import { webContents } from 'electron'

export type StageEvent =
  | { type: 'run_started'; reqId: string; provider: 'orca' | 'direct' }
  | { type: 'stage_dispatched'; reqId: string; stageId: string; stageTitle: string }
  | { type: 'stage_completed'; reqId: string; stageId: string; stageTitle: string }
  | { type: 'stage_failed'; reqId: string; stageId: string; stageTitle: string; error: string }
  | { type: 'stage_retry'; reqId: string; stageId: string; stageTitle: string; attempt: number }
  | { type: 'run_done'; reqId: string }
  | { type: 'run_stopped'; reqId: string }
  | { type: 'planned'; reqId: string; count: number }
  | { type: 'ai_fallback'; reqId: string; error: string }

export function emit(ev: StageEvent): void {
  for (const wc of webContents.getAllWebContents()) {
    wc.send('stage:event', ev)
  }
}
