import { ElectronAPI } from '@electron-toolkit/preload'
import type {
  AppSettings,
  ChatMessage,
  CreateRequirementInput,
  Dispatch,
  DocMeta,
  EvidenceItem,
  Requirement,
  RequirementStatus,
  Stage,
  UpdateRequirementInput
} from '../shared/types'

export interface StageRunRecord extends Dispatch {
  evidence: EvidenceItem[]
}

export interface StageEventPayload {
  type: string
  reqId: string
  stageId?: string
  stageTitle?: string
  error?: string
  count?: number
  provider?: string
}

export interface ReviewReport {
  verdict: 'approve' | 'fix_first'
  summary: string
  blockers: string[]
  nonBlockers: string[]
  doneWell: string[]
  confidence: number
  mrWebUrl: string | null
  mrIid: number | null
  reportPath: string
  autoMerged: boolean
}

export interface ReviewState {
  review: {
    confidence: number
    blockers: string[]
    reportPath: string
    createdAt: string
  } | null
  mr: { iid: number | null; branch: string; status: string } | null
}

interface CodingFlowApi {
  req: {
    list: () => Promise<Requirement[]>
    create: (input: CreateRequirementInput) => Promise<Requirement>
    update: (id: string, patch: UpdateRequirementInput) => Promise<Requirement>
    transition: (id: string, next: RequirementStatus) => Promise<Requirement>
    delete: (id: string) => Promise<boolean>
  }
  chat: {
    messages: (reqId: string) => Promise<ChatMessage[]>
    send: (reqId: string, text: string) => Promise<ChatMessage[]>
  }
  docs: {
    list: (reqId: string) => Promise<DocMeta[]>
    read: (docId: string) => Promise<{ meta: DocMeta; content: string }>
    finalizePrd: (reqId: string) => Promise<{ req: Requirement; doc: DocMeta }>
  }
  settings: {
    get: () => Promise<AppSettings>
    save: (patch: Partial<AppSettings>) => Promise<AppSettings>
  }
  stages: {
    list: (reqId: string) => Promise<Stage[]>
    plan: (reqId: string) => Promise<Stage[]>
    run: (reqId: string) => Promise<{ started: boolean }>
    stop: (reqId: string) => Promise<boolean>
    retry: (reqId: string, stageId: string) => Promise<Stage[]>
    isRunning: (reqId: string) => Promise<boolean>
    runs: (reqId: string) => Promise<StageRunRecord[]>
  }
  review: {
    run: (reqId: string) => Promise<ReviewReport>
    state: (reqId: string) => Promise<ReviewState>
    merge: (reqId: string) => Promise<{ merged: boolean; webUrl: string | null }>
    confidences: () => Promise<Record<string, number>>
  }
  on: {
    stageEvent: (cb: (ev: StageEventPayload) => void) => () => void
  }
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: CodingFlowApi
  }
}

export {}
