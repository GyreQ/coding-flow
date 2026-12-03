import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { mkdirSync } from 'fs'
import type {
  AppSettings,
  Dispatch,
  EvidenceItem,
  Requirement,
  RequirementStatus,
  Stage,
  StageStatus
} from '../../shared/types'

let db: Database.Database | null = null

export function dataRoot(): string {
  const root = join(app.getPath('userData'), 'codingflow-data')
  mkdirSync(root, { recursive: true })
  return root
}

export function getDb(): Database.Database {
  if (db) return db
  db = new Database(join(dataRoot(), 'codingflow.db'))
  db.pragma('journal_mode = WAL')
  db.exec(SCHEMA)
  seedSettings(db)
  return db
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  description TEXT NOT NULL DEFAULT '',
  repo_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clarifications (
  id TEXT PRIMARY KEY,
  req_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (req_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  req_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  rel_path TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (req_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stages (
  id TEXT PRIMARY KEY,
  req_id TEXT NOT NULL,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  depends_on TEXT NOT NULL DEFAULT '[]',
  agent_pref TEXT NOT NULL DEFAULT '',
  model_pref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  acceptance TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (req_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  dispatch_ref TEXT NOT NULL DEFAULT '',
  worktree TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  started_at TEXT,
  ended_at TEXT,
  FOREIGN KEY (stage_id) REFERENCES stages(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  dispatch_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (dispatch_id) REFERENCES dispatches(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  req_id TEXT NOT NULL,
  report_path TEXT NOT NULL DEFAULT '',
  confidence REAL NOT NULL DEFAULT 0,
  blockers TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (req_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS merge_requests (
  id TEXT PRIMARY KEY,
  req_id TEXT NOT NULL,
  gitlab_iid INTEGER,
  branch TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  FOREIGN KEY (req_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clar_req ON clarifications(req_id);
CREATE INDEX IF NOT EXISTS idx_doc_req ON documents(req_id);
CREATE INDEX IF NOT EXISTS idx_stage_req ON stages(req_id);
`

const DEFAULT_SETTINGS: AppSettings = {
  gitlabHost: '',
  gitlabToken: '',
  workspaceRoot: '',
  defaultAgent: 'claude',
  agentRoutes: {
    feature: { agent: '', model: '' },
    bug: { agent: '', model: '' },
    perf: { agent: '', model: '' },
    style: { agent: '', model: '' },
    refactor: { agent: '', model: '' }
  },
  autoMergeThreshold: 0,
  stageMaxRetries: 1,
  aiViaOrca: true
}

function seedSettings(db: Database.Database): void {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insert.run(`app:${k}`, JSON.stringify(v))
  }
}

// ---------- requirements ----------

interface ReqRow {
  id: string
  title: string
  type: string
  status: string
  description: string
  repo_url: string
  created_at: string
  updated_at: string
}

function rowToReq(r: ReqRow): Requirement {
  return {
    id: r.id,
    title: r.title,
    type: r.type as Requirement['type'],
    status: r.status as RequirementStatus,
    description: r.description,
    repoUrl: r.repo_url,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

export function listRequirements(): Requirement[] {
  return (
    getDb().prepare('SELECT * FROM requirements ORDER BY updated_at DESC').all() as ReqRow[]
  ).map(rowToReq)
}

export function getRequirement(id: string): Requirement | null {
  const row = getDb().prepare('SELECT * FROM requirements WHERE id = ?').get(id) as
    ReqRow | undefined
  return row ? rowToReq(row) : null
}

export function insertRequirement(
  id: string,
  input: { title: string; type: string; description: string; repoUrl: string }
): Requirement {
  const now = new Date().toISOString()
  getDb()
    .prepare(
      `INSERT INTO requirements (id, title, type, status, description, repo_url, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)`
    )
    .run(id, input.title, input.type, input.description, input.repoUrl, now, now)
  return getRequirement(id)!
}

export function updateRequirementRow(id: string, patch: Record<string, unknown>): Requirement {
  const keys = Object.keys(patch)
  if (keys.length > 0) {
    const sets = keys.map((k) => `${k} = ?`).join(', ')
    getDb()
      .prepare(`UPDATE requirements SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...keys.map((k) => patch[k]), new Date().toISOString(), id)
  }
  return getRequirement(id)!
}

export function deleteRequirement(id: string): void {
  getDb().prepare('DELETE FROM requirements WHERE id = ?').run(id)
}

// ---------- clarifications ----------

export interface MsgRow {
  id: string
  req_id: string
  role: string
  content: string
  created_at: string
}

export function listMessages(reqId: string): MsgRow[] {
  return getDb()
    .prepare('SELECT * FROM clarifications WHERE req_id = ? ORDER BY created_at ASC')
    .all(reqId) as MsgRow[]
}

export function insertMessage(
  id: string,
  reqId: string,
  role: 'user' | 'ai',
  content: string
): void {
  getDb()
    .prepare(
      'INSERT INTO clarifications (id, req_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(id, reqId, role, content, new Date().toISOString())
}

// ---------- documents ----------

export interface DocRow {
  id: string
  req_id: string
  kind: string
  title: string
  rel_path: string
  version: number
  created_at: string
}

export function insertDoc(
  id: string,
  reqId: string,
  kind: string,
  title: string,
  relPath: string
): DocRow {
  getDb()
    .prepare(
      'INSERT INTO documents (id, req_id, kind, title, rel_path, version, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
    )
    .run(id, reqId, kind, title, relPath, new Date().toISOString())
  return getDb().prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocRow
}

export function listDocs(reqId: string): DocRow[] {
  return getDb()
    .prepare('SELECT * FROM documents WHERE req_id = ? ORDER BY created_at DESC')
    .all(reqId) as DocRow[]
}

export function getDoc(id: string): DocRow | undefined {
  return getDb().prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocRow | undefined
}

// ---------- settings ----------

export function loadSettings(): AppSettings {
  const rows = getDb().prepare("SELECT key, value FROM settings WHERE key LIKE 'app:%'").all() as {
    key: string
    value: string
  }[]
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const r of rows) {
    try {
      out[r.key.slice(4)] = JSON.parse(r.value)
    } catch {
      // ignore malformed
    }
  }
  return { ...DEFAULT_SETTINGS, ...out } as AppSettings
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  const stmt = getDb().prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  )
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue
    stmt.run(`app:${k}`, JSON.stringify(v))
  }
  return loadSettings()
}

// ---------- stages ----------

interface StageRow {
  id: string
  req_id: string
  title: string
  prompt: string
  depends_on: string
  agent_pref: string
  model_pref: string
  status: string
  acceptance: string
  sort_order: number
}

function rowToStage(r: StageRow): Stage {
  return {
    id: r.id,
    reqId: r.req_id,
    title: r.title,
    prompt: r.prompt,
    dependsOn: JSON.parse(r.depends_on) as string[],
    agentPref: r.agent_pref,
    modelPref: r.model_pref,
    status: r.status as StageStatus,
    acceptance: JSON.parse(r.acceptance) as string[],
    sortOrder: r.sort_order
  }
}

export function listStages(reqId: string): Stage[] {
  return (
    getDb()
      .prepare('SELECT * FROM stages WHERE req_id = ? ORDER BY sort_order ASC')
      .all(reqId) as StageRow[]
  ).map(rowToStage)
}

export function getStage(id: string): Stage | null {
  const row = getDb().prepare('SELECT * FROM stages WHERE id = ?').get(id) as StageRow | undefined
  return row ? rowToStage(row) : null
}

export function insertStage(
  id: string,
  reqId: string,
  input: {
    title: string
    prompt: string
    dependsOn: string[]
    agentPref: string
    modelPref: string
    acceptance: string[]
    sortOrder: number
  }
): Stage {
  getDb()
    .prepare(
      `INSERT INTO stages (id, req_id, title, prompt, depends_on, agent_pref, model_pref, status, acceptance, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
    .run(
      id,
      reqId,
      input.title,
      input.prompt,
      JSON.stringify(input.dependsOn),
      input.agentPref,
      input.modelPref,
      JSON.stringify(input.acceptance),
      input.sortOrder
    )
  return getStage(id)!
}

export function updateStageRow(id: string, patch: Record<string, unknown>): Stage {
  const keys = Object.keys(patch)
  if (keys.length > 0) {
    const sets = keys.map((k) => `${k} = ?`).join(', ')
    getDb()
      .prepare(`UPDATE stages SET ${sets} WHERE id = ?`)
      .run(...keys.map((k) => patch[k]), id)
  }
  return getStage(id)!
}

export function deleteStages(reqId: string): void {
  getDb().prepare('DELETE FROM stages WHERE req_id = ?').run(reqId)
}

// ---------- dispatches / evidence ----------

interface DispatchRow {
  id: string
  stage_id: string
  provider: string
  dispatch_ref: string
  worktree: string
  branch: string
  started_at: string | null
  ended_at: string | null
}

function rowToDispatch(r: DispatchRow): Dispatch {
  return {
    id: r.id,
    stageId: r.stage_id,
    provider: r.provider as Dispatch['provider'],
    dispatchRef: r.dispatch_ref,
    worktree: r.worktree,
    branch: r.branch,
    startedAt: r.started_at,
    endedAt: r.ended_at
  }
}

export function insertDispatch(
  id: string,
  stageId: string,
  provider: Dispatch['provider'],
  dispatchRef: string,
  worktree: string,
  branch: string
): Dispatch {
  getDb()
    .prepare(
      `INSERT INTO dispatches (id, stage_id, provider, dispatch_ref, worktree, branch, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, stageId, provider, dispatchRef, worktree, branch, new Date().toISOString())
  const row = getDb().prepare('SELECT * FROM dispatches WHERE id = ?').get(id) as DispatchRow
  return rowToDispatch(row)
}

export function getDispatch(id: string): Dispatch | null {
  const row = getDb().prepare('SELECT * FROM dispatches WHERE id = ?').get(id) as
    DispatchRow | undefined
  return row ? rowToDispatch(row) : null
}

export function finishDispatch(id: string, dispatchRef: string): void {
  getDb()
    .prepare('UPDATE dispatches SET dispatch_ref = ?, ended_at = ? WHERE id = ?')
    .run(dispatchRef, new Date().toISOString(), id)
}

export function listDispatchesForReq(reqId: string): Dispatch[] {
  return (
    getDb()
      .prepare(
        `SELECT d.* FROM dispatches d JOIN stages s ON d.stage_id = s.id
         WHERE s.req_id = ? ORDER BY d.started_at DESC`
      )
      .all(reqId) as DispatchRow[]
  ).map(rowToDispatch)
}

export function latestDispatchForStage(stageId: string): Dispatch | null {
  const row = getDb()
    .prepare('SELECT * FROM dispatches WHERE stage_id = ? ORDER BY started_at DESC LIMIT 1')
    .get(stageId) as DispatchRow | undefined
  return row ? rowToDispatch(row) : null
}

interface EvidenceRow {
  id: string
  dispatch_id: string
  kind: string
  payload: string
  created_at: string
}

function rowToEvidence(r: EvidenceRow): EvidenceItem {
  return {
    id: r.id,
    dispatchId: r.dispatch_id,
    kind: r.kind,
    payload: r.payload,
    createdAt: r.created_at
  }
}

export function insertEvidence(
  id: string,
  dispatchId: string,
  kind: string,
  payload: unknown
): void {
  getDb()
    .prepare(
      'INSERT INTO evidence (id, dispatch_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(id, dispatchId, kind, JSON.stringify(payload ?? null), new Date().toISOString())
}

export function listEvidenceForDispatch(dispatchId: string): EvidenceItem[] {
  return (
    getDb()
      .prepare('SELECT * FROM evidence WHERE dispatch_id = ? ORDER BY created_at ASC')
      .all(dispatchId) as EvidenceRow[]
  ).map(rowToEvidence)
}

// ---------- reviews / merge_requests (P3) ----------

export interface ReviewRow {
  id: string
  req_id: string
  report_path: string
  confidence: number
  blockers: string[]
  created_at: string
}

export function insertReview(
  id: string,
  reqId: string,
  reportPath: string,
  confidence: number,
  blockers: string[]
): ReviewRow {
  getDb()
    .prepare(
      `INSERT INTO reviews (id, req_id, report_path, confidence, blockers, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(id, reqId, reportPath, confidence, JSON.stringify(blockers), new Date().toISOString())
  return getDb().prepare('SELECT * FROM reviews WHERE id = ?').get(id) as ReviewRow
}

export function latestReview(reqId: string): ReviewRow | null {
  const row = getDb()
    .prepare('SELECT * FROM reviews WHERE req_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(reqId) as
    | {
        id: string
        req_id: string
        report_path: string
        confidence: number
        blockers: string
        created_at: string
      }
    | undefined
  if (!row) return null
  return { ...row, blockers: JSON.parse(row.blockers) as string[] }
}

export interface MrRow {
  id: string
  req_id: string
  gitlab_iid: number | null
  branch: string
  status: string
  created_at: string
}

export function insertMr(
  id: string,
  reqId: string,
  iid: number | null,
  branch: string,
  status: string
): MrRow {
  getDb()
    .prepare(
      `INSERT INTO merge_requests (id, req_id, gitlab_iid, branch, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(id, reqId, iid, branch, status, new Date().toISOString())
  return getDb().prepare('SELECT * FROM merge_requests WHERE id = ?').get(id) as MrRow
}

export function latestMr(reqId: string): MrRow | null {
  return (
    (getDb()
      .prepare('SELECT * FROM merge_requests WHERE req_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(reqId) as MrRow | undefined) ?? null
  )
}

export function updateMrRow(id: string, patch: Record<string, unknown>): void {
  const keys = Object.keys(patch)
  if (keys.length > 0) {
    const sets = keys.map((k) => `${k} = ?`).join(', ')
    getDb()
      .prepare(`UPDATE merge_requests SET ${sets} WHERE id = ?`)
      .run(...keys.map((k) => patch[k]), id)
  }
}

/** 每个需求最新一次审查的置信度（看板徽章用） */
export function listReviewConfidences(): Record<string, number> {
  const rows = getDb()
    .prepare(
      `SELECT r.req_id, r.confidence FROM reviews r
       JOIN (SELECT req_id, MAX(created_at) AS m FROM reviews GROUP BY req_id) t
       ON r.req_id = t.req_id AND r.created_at = t.m`
    )
    .all() as { req_id: string; confidence: number }[]
  const out: Record<string, number> = {}
  for (const r of rows) out[r.req_id] = r.confidence
  return out
}
