import { ipcMain } from 'electron'
import {
  ALLOWED_TRANSITIONS,
  STATUS_LABELS,
  TYPE_LABELS,
  type CreateRequirementInput,
  type Requirement,
  type RequirementStatus,
  type UpdateRequirementInput
} from '../shared/types'
import {
  getDoc,
  getRequirement,
  insertRequirement,
  listDocs,
  listMessages,
  listRequirements,
  deleteRequirement,
  insertMessage,
  insertDoc,
  loadSettings,
  saveSettings,
  updateRequirementRow
} from './store/db'
import { readDocFile, saveDocFile } from './store/docs'
import { newId } from './claude'
import { clarificationPrompt, prdPrompt } from './prompts'
import { listStages } from './store/db'
import { listDispatchesForReq, listEvidenceForDispatch } from './store/db'
import { planStages, startRun, stopRun, retryStage, isRunning } from './exec/scheduler'
import { runReview, mergeMr, getReviewState } from './exec/review'
import { listReviewConfidences } from './store/db'
import { aiCall } from './exec/aichannel'

type Handler = (...args: never[]) => unknown

function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, (_e, ...args) => fn(...(args as never[])))
}

function requireReq(id: string): Requirement {
  const req = getRequirement(id)
  if (!req) throw new Error(`需求不存在: ${id}`)
  return req
}

function transcriptOf(reqId: string): string {
  return listMessages(reqId)
    .map((m) => `${m.role === 'user' ? '提出者' : '工程师'}: ${m.content}`)
    .join('\n\n')
}

export function registerIpc(): void {
  // ---- requirements ----
  handle('req:list', () => listRequirements())

  handle('req:create', (input: CreateRequirementInput) => {
    if (!input?.title?.trim()) throw new Error('标题不能为空')
    const type = input.type && input.type in TYPE_LABELS ? input.type : 'feature'
    return insertRequirement(newId('req'), {
      title: input.title.trim(),
      type,
      description: input.description ?? '',
      repoUrl: input.repoUrl ?? ''
    })
  })

  handle('req:update', (id: string, patch: UpdateRequirementInput) => {
    requireReq(id)
    const columns: Record<string, unknown> = {}
    if (patch.title !== undefined) columns.title = patch.title
    if (patch.description !== undefined) columns.description = patch.description
    if (patch.repoUrl !== undefined) columns.repo_url = patch.repoUrl
    if (patch.status !== undefined) {
      const current = requireReq(id)
      if (!ALLOWED_TRANSITIONS[current.status].includes(patch.status)) {
        throw new Error(
          `非法流转: ${STATUS_LABELS[current.status]} → ${STATUS_LABELS[patch.status]}`
        )
      }
      columns.status = patch.status
    }
    return updateRequirementRow(id, columns)
  })

  handle('req:transition', (id: string, next: RequirementStatus) => {
    const req = requireReq(id)
    if (!ALLOWED_TRANSITIONS[req.status].includes(next)) {
      throw new Error(`非法流转: ${STATUS_LABELS[req.status]} → ${STATUS_LABELS[next]}`)
    }
    return updateRequirementRow(id, { status: next })
  })

  handle('req:delete', (id: string) => {
    const req = requireReq(id)
    if (req.status !== 'draft' && req.status !== 'cancelled') {
      throw new Error('只能删除草稿或已取消的需求，其他需求请保留历史')
    }
    deleteRequirement(id)
    return true
  })

  // ---- clarification ----
  handle('chat:messages', (reqId: string) => {
    requireReq(reqId)
    return listMessages(reqId)
  })

  handle('chat:send', async (reqId: string, text: string) => {
    const req = requireReq(reqId)
    if (req.status === 'merged' || req.status === 'cancelled') {
      throw new Error('该需求已关闭，无法继续澄清')
    }
    const content = (text ?? '').trim()
    if (!content) throw new Error('消息不能为空')

    // 未开始澄清的自动进入澄清态
    if (req.status === 'draft') {
      updateRequirementRow(reqId, { status: 'clarifying' })
    }

    insertMessage(newId('msg'), reqId, 'user', content)
    const reply = await aiCall(req, clarificationPrompt(req, transcriptOf(reqId), content), {
      timeoutMs: 240_000
    })
    insertMessage(newId('msg'), reqId, 'ai', reply.trim())
    return listMessages(reqId)
  })

  // ---- documents ----
  handle('doc:list', (reqId: string) => {
    requireReq(reqId)
    return listDocs(reqId)
  })

  handle('doc:read', (docId: string) => {
    const doc = getDoc(docId)
    if (!doc) throw new Error(`文档不存在: ${docId}`)
    return { meta: doc, content: readDocFile(doc.rel_path) }
  })

  handle('doc:finalizePrd', async (reqId: string) => {
    const req = requireReq(reqId)
    if (req.status !== 'clarifying') {
      throw new Error('只有澄清中的需求可以定稿 PRD')
    }
    const transcript = transcriptOf(reqId)
    if (!transcript) throw new Error('还没有任何澄清记录，先完成澄清对话')

    const md = await aiCall(req, prdPrompt(req, transcript), { timeoutMs: 240_000 })
    const fileName = `prd-${Date.now()}.md`
    const relPath = saveDocFile(reqId, fileName, md)
    const doc = insertDoc(newId('doc'), reqId, 'prd', `PRD · ${req.title}`, relPath)

    // 保留一份澄清 transcript 存档
    const transcriptPath = saveDocFile(
      reqId,
      `clarification-${Date.now()}.md`,
      `# 澄清记录 · ${req.title}\n\n${transcript}\n`
    )
    insertDoc(newId('doc'), reqId, 'transcript', `澄清记录 · ${req.title}`, transcriptPath)

    const updated = updateRequirementRow(reqId, { status: 'planned' })
    return { req: updated, doc }
  })

  // ---- settings ----
  handle('settings:get', () => loadSettings())
  handle('settings:save', (patch: Record<string, string | undefined>) => saveSettings(patch))

  // ---- stages / execution (P2) ----
  handle('stage:list', (reqId: string) => {
    requireReq(reqId)
    return listStages(reqId)
  })

  handle('stage:plan', async (reqId: string) => {
    requireReq(reqId)
    return planStages(reqId)
  })

  handle('stage:run', (reqId: string) => {
    requireReq(reqId)
    return startRun(reqId)
  })

  handle('stage:stop', (reqId: string) => {
    requireReq(reqId)
    stopRun(reqId)
    return true
  })

  handle('stage:retry', (reqId: string, stageId: string) => {
    requireReq(reqId)
    retryStage(reqId, stageId)
    return listStages(reqId)
  })

  handle('stage:isRunning', (reqId: string) => isRunning(reqId))

  handle('stage:runs', (reqId: string) => {
    requireReq(reqId)
    const dispatches = listDispatchesForReq(reqId)
    return dispatches.map((d) => ({
      ...d,
      evidence: listEvidenceForDispatch(d.id)
    }))
  })

  // ---- review & merge (P3) ----
  handle('review:run', async (reqId: string) => {
    requireReq(reqId)
    return runReview(reqId)
  })

  handle('review:state', (reqId: string) => {
    requireReq(reqId)
    return getReviewState(reqId)
  })

  handle('review:merge', async (reqId: string) => {
    requireReq(reqId)
    return mergeMr(reqId)
  })

  handle('review:confidences', () => listReviewConfidences())
}
