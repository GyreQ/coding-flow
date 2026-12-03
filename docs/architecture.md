# CodingFlow 架构设计 v0.1

> 一个需求驱动的个人多 Agent 编程流编排器：上游管需求和文档，中间编排阶段与多 Agent 执行，下游管 review 和合并，全程看板化。

## 1. 决策记录（2026-12-03）

| 决策点 | 结论 |
|---|---|
| 执行层 | **Orca driver 为主**（`orca orchestration` CLI），**直调 CLI driver 为兜底**，统一 `ExecutionProvider` 接口；Orca 不可用时自动降级 |
| 应用形态 | 桌面应用（Electron + React + TypeScript） |
| Git 平台 | GitLab（REST API 提 MR） |
| 存储 | 本地单用户：SQLite（better-sqlite3）+ 文档文件目录 |
| 模型接入 | 国内模型（deepseek/kimi/glm）走各 agent CLI 的自定义 base-url provider，凭证由 CLI 配置管理，应用不管密钥 |
| 自动合并 | 一期一律人工合并；二期加"人工审查概率"建议（>90% 提示可自动合并，仍需人确认） |

## 2. 架构分层

```
┌─────────────────────────────────────────────┐
│ Renderer (React)                            │
│  需求看板 / 澄清对话 / 文档中心 / 阶段DAG / Review视图 │
├─────────────────────────────────────────────┤
│ Main Process                                │
│  ┌────────────┐  ┌──────────┐  ┌─────────┐ │
│  │ 编排核心     │  │ 文档存储   │  │ Review  │ │
│  │ 状态机+DAG  │  │ SQLite   │  │ 引擎     │ │
│  │ 调度器      │  │ +docs目录 │  └─────────┘ │
│  └─────┬──────┘  └──────────┘       │       │
│        │ ExecutionProvider 接口      │       │
│  ┌─────┴──────────┐          ┌──────┴─────┐ │
│  │ OrcaDriver (主) │          │ DirectCLI  │ │
│  │                 │          │ Driver(兜底)│ │
│  └────────┬────────┘          └──────┬─────┘ │
│           ▼                         ▼       │
│   orca orchestration CLI      claude -p /    │
│   (Run/Task/Worker/Check)     codex exec     │
├─────────────────────────────────────────────┤
│ GitLab REST API (MR)                        │
└─────────────────────────────────────────────┘
```

### 2.1 编排核心（应用的灵魂）

- **需求状态机**：`draft → clarifying → planned → executing → reviewing → awaiting_merge → merged | failed | cancelled`
- **阶段 DAG**：需求拆成多个阶段（垂直切片），每个阶段带依赖列表；调度器把无依赖冲突的阶段并行派发
- **调度器**：轮询执行事件 → 更新阶段状态 → 解锁下游阶段 → 全部完成后触发 review

### 2.2 ExecutionProvider 接口

```ts
interface ExecutionProvider {
  healthCheck(): Promise<ProviderStatus>;
  createWorkspace(req: Requirement): Promise<WorkspaceHandle>;   // 每需求一个文件夹+repo
  dispatchStage(stage: Stage, ctx: WorkspaceHandle): Promise<DispatchHandle>;
  pollEvents(types: EventType[]): Promise<StageEvent[]>;         // 完成失败/证据
  readOutput(dispatch: DispatchHandle): Promise<StageTranscript>;
  stop(dispatch: DispatchHandle): Promise<void>;
}
```

**OrcaDriver**（主）基于已验证的 CLI 契约：
- `orca status --json` — 健康检查（Orca 必须在运行，且开启 Experimental → Orchestration）
- `orca orchestration run-create --objective ... --json` — 每个需求一个 Run
- `orca orchestration task-create --spec <阶段prompt+验收标准> --task-title ... --json` — 每个阶段一个 Task
- `orca orchestration worker-start --task <id> --worktree new-child --agent codex|claude --model <id> --json` — 派发执行（worktree 隔离天然支持并行）
- `orca orchestration check --wait --types worker_done,escalation,question --timeout-ms ... --json` — 阻塞轮询完成事件
- `orca orchestration worker-read --dispatch <id> --json` — 读取执行记录作为证据

**DirectCLIDriver**（兜底）：在 workspace 目录 spawn `claude -p` / `codex exec`，解析 stdout 结束标记作为完成信号；git worktree 手动管理。

### 2.3 文档中心（独立于编程空间）

- SQLite 存元数据 + `~/.../codingflow-data/docs/<reqId>/` 存 markdown 原文（PRD、Spec、阶段 prompt、ADR、review 报告、执行 transcript）
- **workspace 文件夹删除不影响文档**——文档只存应用数据目录，workspace 只是执行现场
- 需求归档后文档永久可查

### 2.4 Review 引擎

- 全阶段完成后，把聚合 diff + 阶段验收标准发给 review agent（可用另一模型的 worker，借鉴 pstack `interrogate` 多模型攻击思路）
- 输出结构化 review 报告：阻塞项 / 非阻塞项 / done-well + **人工审查概率**（简单需求低风险 → 显示"可自动合并"建议，一期仍需人工点确认）

### 2.5 GitLab 集成

- REST API：`POST /projects/:id/merge_requests`（分支 → MR）
- 阶段执行前自动建分支（`feature/<req-slug>-stage<N>`）；合并由用户在应用内点击触发（走 API merge）

## 3. 数据模型（SQLite）

```
requirements      id, title, type(feature|bug|perf|style|refactor), status, repo_url, created_at
clarifications    id, req_id, role(user|ai), content, created_at          -- 澄清对话
documents         id, req_id, kind(prd|spec|adr|review|transcript|stage_prompt), path, version
stages            id, req_id, title, prompt, depends_on(json), agent_pref, model_pref,
                  status(pending|ready|dispatched|completed|failed|blocked), acceptance(json)
dispatches        id, stage_id, provider(orca|direct), dispatch_ref, worktree, started_at, ended_at
evidence          id, dispatch_id, kind(test_result|diff|transcript|files_modified), payload
reviews           id, req_id, report_path, confidence, blockers(json)
merge_requests    id, req_id, gitlab_iid, branch, status
settings          key, value   -- gitlab host/token, workspace root, agent 默认偏好
```

## 4. 借鉴落地映射

| 来自 | 借什么 | 落在哪 |
|---|---|---|
| matt `grill-me`/`grill-with-docs` | 一次一问、能查代码就不问人 | 澄清引擎的 prompt 模板 |
| matt `to-prd`/`to-tickets` | 对话→PRD、垂直切片拆分 | 澄清定稿 + 阶段拆分 prompt |
| matt `triage` | bug 五阶段诊断产出根因 issue | bug 类需求的专用澄清流程 |
| matt `tdd` | 红-绿-重构、禁水平切片、测行为 | 阶段执行 prompt 模板（TDD 强制） |
| matt `handoff` | 上下文压缩交接 | 跨阶段/跨 agent 的 prompt 注入 |
| matt `git-guardrails` | 拦危险 git 命令 | agent prompt 中的硬约束 + 执行后 diff 校验 |
| pstack `poteto-tdd` | 同上补充 | 同上 |
| pstack `interrogate` | 多模型攻击 diff | Review 引擎（多模型轮审） |
| pstack `deslop`/`no-comments` | 提审前去 AI 腔/废话注释 | Review 前置清洗步骤 |
| pstack `prove-it-works` | 没证据不算完成 | evidence 表 + 阶段完成门禁 |
| pstack playbook 分类 | bug/perf/feature/prototype 分流 | 需求 type 字段驱动不同 prompt 流 |

## 5. 现状与风险

- ✅ `claude` 已装；❌ `orca`、`codex`、`glab` 未装（GitLab 走 REST API + token 即可，glab 非必须）
- ⚠️ Orca Orchestration 标记 **experimental**（CLI 可用，UI 面板暂不可用）——所以 DirectCLIDriver 兜底是必须的，不是可选项
- ⚠️ 待 spike 验证：orca CLI 在"外部应用创建的 repo 目录"上的 repo 上下文绑定方式（`--worktree new-child` 的父 repo 如何指定）；worker 完成信号依赖在 prompt 中注入"完成后调用 `orca orchestration send --type worker_done`"的指令
- ⚠️ 国内模型经自定义 base-url provider 接入 claude/codex 后，orca 的 `--model` 参数传的是 provider 侧模型 ID，需装好后实测一次

## 6. 里程碑

| 阶段 | 内容 | 验收 |
|---|---|---|
| **P0 准备** | 装 orca + codex；GitLab token 配好；1 天 spike 验证 orca CLI 驱动链路 | 应用外脚本串通 run→task→worker→worker_done |
| **P1 骨架** | Electron 应用壳 + SQLite + 需求 CRUD + 状态机 + 澄清对话（claude 驱动）+ 文档中心 | 能录入需求、走完澄清、生成 PRD 落库 |
| **P2 执行** | 阶段 DAG + 调度器 + OrcaDriver + DirectCLIDriver + TDD prompt 模板 + 证据落库 | 一条真实需求端到端跑完多阶段（并行+串行混合） |
| **P3 收尾** | Review 引擎 + 人工审查概率 + GitLab MR + 看板全景 | review 报告 + MR 提交 + 状态看板 |
| **P4 增强** | 自动合并建议启用、agent/模型偏好路由表、失败重试 | 可选增强 |
