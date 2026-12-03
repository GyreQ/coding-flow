import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  AppSettings,
  ChatMessage,
  CreateRequirementInput,
  DocMeta,
  Dispatch,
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

const api = {
  req: {
    list: (): Promise<Requirement[]> => ipcRenderer.invoke('req:list'),
    create: (input: CreateRequirementInput): Promise<Requirement> =>
      ipcRenderer.invoke('req:create', input),
    update: (id: string, patch: UpdateRequirementInput): Promise<Requirement> =>
      ipcRenderer.invoke('req:update', id, patch),
    transition: (id: string, next: RequirementStatus): Promise<Requirement> =>
      ipcRenderer.invoke('req:transition', id, next),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('req:delete', id)
  },
  chat: {
    messages: (reqId: string): Promise<ChatMessage[]> => ipcRenderer.invoke('chat:messages', reqId),
    send: (reqId: string, text: string): Promise<ChatMessage[]> =>
      ipcRenderer.invoke('chat:send', reqId, text)
  },
  docs: {
    list: (reqId: string): Promise<DocMeta[]> => ipcRenderer.invoke('doc:list', reqId),
    read: (docId: string): Promise<{ meta: DocMeta; content: string }> =>
      ipcRenderer.invoke('doc:read', docId),
    finalizePrd: (reqId: string): Promise<{ req: Requirement; doc: DocMeta }> =>
      ipcRenderer.invoke('doc:finalizePrd', reqId)
  },
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
    save: (patch: Partial<AppSettings>): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:save', patch)
  },
  stages: {
    list: (reqId: string): Promise<Stage[]> => ipcRenderer.invoke('stage:list', reqId),
    plan: (reqId: string): Promise<Stage[]> => ipcRenderer.invoke('stage:plan', reqId),
    run: (reqId: string): Promise<{ started: boolean }> => ipcRenderer.invoke('stage:run', reqId),
    stop: (reqId: string): Promise<boolean> => ipcRenderer.invoke('stage:stop', reqId),
    retry: (reqId: string, stageId: string): Promise<Stage[]> =>
      ipcRenderer.invoke('stage:retry', reqId, stageId),
    isRunning: (reqId: string): Promise<boolean> => ipcRenderer.invoke('stage:isRunning', reqId),
    runs: (reqId: string): Promise<StageRunRecord[]> => ipcRenderer.invoke('stage:runs', reqId)
  },
  review: {
    run: (reqId: string): Promise<ReviewReport> => ipcRenderer.invoke('review:run', reqId),
    state: (reqId: string): Promise<ReviewState> => ipcRenderer.invoke('review:state', reqId),
    merge: (reqId: string): Promise<{ merged: boolean; webUrl: string | null }> =>
      ipcRenderer.invoke('review:merge', reqId),
    confidences: (): Promise<Record<string, number>> => ipcRenderer.invoke('review:confidences')
  },
  on: {
    stageEvent: (cb: (ev: StageEventPayload) => void): (() => void) => {
      const listener = (_e: unknown, ev: StageEventPayload): void => cb(ev)
      ipcRenderer.on('stage:event', listener)
      return () => ipcRenderer.removeListener('stage:event', listener)
    }
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
