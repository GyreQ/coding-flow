import type { RequirementStatus } from '@shared/types'

/** 需求状态 → 徽章语义类（对应原型 .badge.*） */
export const STATUS_BADGE: Record<RequirementStatus, string> = {
  draft: 'neutral',
  clarifying: 'warning',
  planned: 'neutral',
  executing: 'running',
  reviewing: 'review',
  awaiting_merge: 'review',
  merged: 'done',
  failed: 'error',
  cancelled: 'neutral'
}

/** 相对时间：3 分钟内 → 刚刚，当天 → HH:mm，昨天，更早 → M月d日 */
export function relTime(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) {
    const diffMin = Math.floor((now.getTime() - d.getTime()) / 60000)
    if (diffMin < 3) return '刚刚'
    if (diffMin < 60) return `${diffMin} 分钟前`
    return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

/** 列表分组标签：今天 / 昨天 / 更早（按周内日期） */
export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return '昨天'
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

/** 需求状态 → 五步交付流程（澄清/PRD 定稿/阶段执行/AI 审查/合并）的下标与完成态 */
export function flowFromStatus(status: RequirementStatus): {
  current: number
  complete: number
  failed: boolean
} {
  switch (status) {
    case 'draft':
      return { current: 0, complete: 0, failed: false }
    case 'clarifying':
      return { current: 0, complete: 0, failed: false }
    case 'planned':
      return { current: 2, complete: 2, failed: false }
    case 'executing':
      return { current: 2, complete: 2, failed: false }
    case 'reviewing':
      return { current: 3, complete: 3, failed: false }
    case 'awaiting_merge':
      return { current: 4, complete: 3, failed: false }
    case 'merged':
      return { current: -1, complete: 5, failed: false }
    case 'failed':
      return { current: -1, complete: 0, failed: true }
    default:
      return { current: 0, complete: 0, failed: false }
  }
}
