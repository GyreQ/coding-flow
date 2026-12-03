import type { Requirement } from '../shared/types'

// 澄清引擎 prompt：借鉴 matt grill-me / grill-with-docs
// 一次只问一个问题；能从已有信息推断的不问；每个问题附推荐答案。
export function clarificationPrompt(
  req: Requirement,
  transcript: string,
  userMessage: string
): string {
  const typeGuide: Record<string, string> = {
    feature: `这是新功能需求。优先澄清：目标用户与场景、边界条件、数据形状、异常路径、验收标准。`,
    bug: `这是缺陷报告。按诊断顺序引导澄清（借鉴 triage）：复现步骤 → 触发条件 → 期望 vs 实际 → 影响范围 → 根因假设。`,
    perf: `这是性能问题。引导澄清：现状量化指标 → 目标指标 → 热点路径 → 测量方式（确保有 baseline）。`,
    style: `这是样式调整。引导澄清：期望的视觉基准（图/参照）→ 影响的组件范围 → 响应式断点要求。`,
    refactor: `这是重构。引导澄清：当前痛点 → 行为保持不变的验证手段 → 目标结构。`
  }

  return `你是一名资深工程师，正在和需求提出者做"需求澄清访谈"（grilling session）。

${typeGuide[req.type]}

需求标题：${req.title}
需求描述：${req.description || '（无）'}
关联仓库：${req.repoUrl || '（无）'}

已有的访谈记录：
${transcript || '（刚开始，还没有记录）'}

需求提出者刚刚说：
"""${userMessage}"""

你的任务规则（严格遵守）：
1. 每次只问一个问题，绝不一次问多个。
2. 能从需求描述或访谈记录推断出答案的，不要问。
3. 每个问题都给出你的推荐答案（标注"推荐："），供对方快速确认或反驳。
4. 沿着决策树逐分支深入，优先问会导致返工的高风险决策。
5. 如果访谈已经覆盖足够全面，回答改为输出一行"CLARIFICATION_DONE"加一段 100 字以内的总结，不再提问。
6. 全程用中文，语气直接，不要客套和废话。

直接输出下一个问题（或 CLARIFICATION_DONE + 总结），不要任何前置说明。`
}

// 阶段拆分 prompt：借鉴 matt to-tickets —— 垂直切片、可独立验证、依赖最小化
export function stageSplitPrompt(req: Requirement, prd: string): string {
  return `你是一名资深工程架构师。把下面的 PRD 拆分成可执行的开发阶段（垂直切片）。

需求标题：${req.title}
需求类型：${req.type}
关联仓库：${req.repoUrl || '（无）'}

PRD 内容：
${prd}

拆分规则（严格遵守）：
1. 每个阶段是一个**垂直切片**：完成后系统仍然可用、可验证。禁止水平切片（比如"先写所有 model，再写所有 API"）。
2. 每个阶段给出：可直接交给 coding agent 的完整执行 prompt（包含上下文、任务、约束，agent 看不到 PRD，prompt 必须自包含）、验收标准（可逐条判断）、依赖的其他阶段序号（无依赖为空数组）。
3. 阶段数量 2~6 个。能并行的阶段依赖留空，串行依赖必须显式标注。
4. 每个阶段可标注 agentPref（"claude" 或 "codex"，默认 "claude"）和 modelPref（留空表示用默认）。
5. 每个阶段必须包含测试相关要求（TDD：先写失败测试再实现）。

输出格式：只输出一个 JSON 数组（不要 markdown 代码块包裹，不要任何解释文字），结构如下：
[
  {
    "title": "阶段标题（简短）",
    "prompt": "给 agent 的完整执行指令（自包含）",
    "dependsOn": [1],
    "acceptance": ["验收标准1", "验收标准2"],
    "agentPref": "claude",
    "modelPref": ""
  }
]
数组元素顺序即执行顺序；dependsOn 引用数组中的序号（从 1 开始，指前面的阶段）。`
}

// 阶段执行 prompt：借鉴 matt tdd + pstack prove-it-works / git-guardrails
export function stageExecPrompt(
  req: Requirement,
  stage: { title: string; prompt: string; acceptance: string[]; sortOrder?: number },
  upstreamSummaries: string
): string {
  return `你是一名资深工程师，在仓库中独立完成一个开发阶段的实现。

## 任务（来自需求「${req.title}」的第 ${stage.sortOrder ?? ''}阶段：${stage.title}）
${stage.prompt}

## 验收标准（全部满足才算完成）
${stage.acceptance.map((a, i) => `${i + 1}. ${a}`).join('\n') || '（按 prompt 中的要求）'}

${upstreamSummaries ? `## 前序阶段已完成的上下文（handoff）\n${upstreamSummaries}\n` : ''}
## 工作方式（严格遵守，TDD）
1. 先写会失败的测试（红），再实现（绿），最后重构。测试测行为，不测实现细节。
2. 每次改动后运行测试，确保通过。**没有测试通过的证据不算完成（prove it works）**。
3. 只改与任务相关的文件；注释只解释"为什么"，不复述代码；不写 AI 腔的总结性注释。
4. 修根因，不打补丁：发现邻近 bug 记录在输出中，不顺手大改。

## Git 约束（硬性）
- 只在当前分支工作，禁止 push、禁止 rebase/force 系列操作、禁止修改 git 配置。
- 禁止删除任务范围之外的文件。
- 不要执行 rm -rf 或任何破坏性 shell 命令。

## 输出要求
完成后，最后输出一段总结：包含（1）改了哪些文件及原因（2）测试运行命令与结果（3）未尽事项。这段总结会被上游编排器读取作为阶段证据。`
}

// AI 审查 prompt：借鉴 pstack interrogate —— 挑刺姿态对照验收标准攻击证据
export function reviewPrompt(req: Requirement, prd: string, stageEvidence: string): string {
  return `你是一名严格的代码审查员，以"找茬"的姿态审查一次多 Agent 交付的成果。宁可错杀不可放过：你的目标是拦下不该合并的代码。

## 需求
标题：${req.title}
类型：${req.type}

## PRD（验收依据）
${prd || '（无 PRD）'}

## 各阶段执行证据（agent 总结 + diff 摘要）
${stageEvidence}

## 审查要求
1. 逐条对照 PRD 验收标准和各阶段验收标准，检查证据是否证明"已完成"。
2. 特别攻击：测试证据缺失或含糊、diff 与任务无关、阶段间接口矛盾、明显未处理的边界条件。
3. 输出"阻塞项"（不修不能合并）与"非阻塞建议"（可后续处理）。
4. confidence = 你认为"人类无需任何改动即可合并"的概率（0-100 整数）。低于 60 意味着你强烈建议先修复。
5. verdict：有阻塞项则 fix_first，否则 approve。

## 输出格式
只输出一个 JSON 对象（不要 markdown 代码块包裹，不要解释文字）：
{
  "verdict": "approve" | "fix_first",
  "confidence": 85,
  "summary": "两三句话的总体判断",
  "blockers": ["阻塞项1", "…"],
  "nonBlockers": ["建议1", "…"],
  "doneWell": ["亮点1", "…"]
}`
}

// PRD 合成 prompt：借鉴 matt to-prd —— 把已达成的共识整理成文档，不引入新决策
export function prdPrompt(req: Requirement, transcript: string): string {
  return `你是一名资深工程师。以下是一次需求澄清访谈的完整记录，请把它整理成一份 PRD（产品需求文档），保存为 Markdown。

需求标题：${req.title}
需求类型：${req.type}
需求描述：${req.description || '（无）'}
关联仓库：${req.repoUrl || '（无）'}

访谈记录：
${transcript}

要求：
1. 只整理访谈中已达成的共识，不要自行引入访谈中没有讨论过的新决策。访谈中悬而未决的问题，归入"待定问题"章节。
2. 文档结构：# 标题 / ## 背景与目标 / ## 范围 / ## 非目标 / ## 功能需求（分条，可验收）/ ## 验收标准（checkbox 列表）/ ## 待定问题 / ## 风险。
3. 验收标准必须可逐条判断 done / not done。
4. 全程中文。直接输出 Markdown 正文，从 # 标题 开始，不要代码块包裹，不要任何解释性前后缀。`
}
