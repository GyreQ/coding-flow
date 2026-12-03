// 共享类型：主进程与渲染层共用

export type RequirementType = 'feature' | 'bug' | 'perf' | 'style' | 'refactor'

export type RequirementStatus =
  | 'draft'
  | 'clarifying'
  | 'planned'
  | 'executing'
  | 'reviewing'
  | 'awaiting_merge'
  | 'merged'
  | 'failed'
  | 'cancelled'

export interface Requirement {
  id: string
  title: string
  type: RequirementType
  status: RequirementStatus
  description: string
  repoUrl: string
  createdAt: string
  updatedAt: string
}

export interface ChatMessage {
  id: string
  reqId: string
  role: 'user' | 'ai'
  content: string
  createdAt: string
}

export type DocKind = 'prd' | 'spec' | 'adr' | 'review' | 'transcript' | 'stage_prompt' | 'other'

export interface DocMeta {
  id: string
  reqId: string
  kind: DocKind
  title: string
  relPath: string
  version: number
  createdAt: string
}

export interface AgentRoute {
  agent: string // claude | codex
  model: string // 空 = CLI 默认模型
}

export interface AppSettings {
  gitlabHost: string
  gitlabToken: string
  workspaceRoot: string
  defaultAgent: string
  /** 需求类型 → agent/模型 路由表（P4）。stage 未显式指定时按需求类型路由 */
  agentRoutes: Record<RequirementType, AgentRoute>
  /** 自动合并阈值：confidence ≥ 该值且审查通过时自动合并。0 = 关闭（默认，人工确认） */
  autoMergeThreshold: number
  /** 阶段失败自动重试次数（0 = 不自动重试） */
  stageMaxRetries: number
  /** AI 调用（澄清/PRD/拆分）走 orca task；失败自动回退直连 claude */
  aiViaOrca: boolean
}

export interface CreateRequirementInput {
  title: string
  type: RequirementType
  description: string
  repoUrl: string
}

export type UpdateRequirementInput = Partial<Omit<Requirement, 'id' | 'createdAt' | 'updatedAt'>>

export interface FinalizePrdResult {
  req: Requirement
  doc: DocMeta
}

// ---------- P2：阶段与执行 ----------

export type StageStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed'

export interface Stage {
  id: string
  reqId: string
  title: string
  prompt: string
  dependsOn: string[] // 依赖的 stage id
  agentPref: string
  modelPref: string
  status: StageStatus
  acceptance: string[]
  sortOrder: number
}

export interface Dispatch {
  id: string
  stageId: string
  provider: 'orca' | 'direct'
  dispatchRef: string
  worktree: string
  branch: string
  startedAt: string | null
  endedAt: string | null
}

export interface EvidenceItem {
  id: string
  dispatchId: string
  kind: string
  payload: string
  createdAt: string
}

export interface StageRunSummary {
  stage: Stage
  dispatch: Dispatch | null
  evidence: EvidenceItem[]
}

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  pending: '待执行',
  ready: '就绪',
  running: '执行中',
  completed: '已完成',
  failed: '失败'
}

// 需求状态机合法流转
export const ALLOWED_TRANSITIONS: Record<RequirementStatus, RequirementStatus[]> = {
  draft: ['clarifying', 'cancelled'],
  clarifying: ['planned', 'cancelled'],
  planned: ['executing', 'cancelled'],
  executing: ['reviewing', 'failed', 'cancelled'],
  reviewing: ['awaiting_merge', 'failed', 'cancelled'],
  awaiting_merge: ['merged', 'failed'],
  merged: [],
  failed: ['planned'],
  cancelled: ['draft']
}

export const STATUS_LABELS: Record<RequirementStatus, string> = {
  draft: '草稿',
  clarifying: '澄清中',
  planned: '已规划',
  executing: '执行中',
  reviewing: 'AI审查中',
  awaiting_merge: '待合并',
  merged: '已合并',
  failed: '失败',
  cancelled: '已取消'
}

export const TYPE_LABELS: Record<RequirementType, string> = {
  feature: '新功能',
  bug: '缺陷',
  perf: '性能优化',
  style: '样式调整',
  refactor: '重构'
}
