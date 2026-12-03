# P0 环境准备清单

按顺序执行。全部就绪后运行 `bash scripts/spike-orca.sh` 验证 Orca CLI 驱动链路。

## 1. 安装 Orca（桌面 ADE）

```bash
brew install --cask stablyai/orca/orca
```

装好后：
1. 启动 Orca 应用
2. 打开 **Settings → Experimental**，启用 **Orchestration**（CLI 依赖此开关）
3. 终端验证：`orca status --json` 应返回 JSON 且无错误

## 2. 安装 Codex CLI

```bash
npm install -g @openai/codex
codex login
```

> 国内模型接入：在 `~/.codex/config.toml` 配置自定义 provider（base-url 指向 deepseek/kimi/glm 的 API），登录流程按各家中转方案走。Claude Code 已装好（`claude` 在 PATH），模型同理走 `~/.claude/settings.json` 的 env/ANTHROPIC_BASE_URL 自定义 provider。

## 3. 在 Orca 中登录 Agent

- Orca 里添加 Claude Code / Codex provider（Orca 用你本机已登录的 CLI 状态）
- 随便在 Orca 里手动开一个 agent 会话确认能跑通（包括国内模型 provider 是否生效——发一条消息看响应来自哪个模型）

## 4. GitLab Access Token

- GitLab → Preferences → Access Tokens → 创建 token，scope 至少勾 `api`
- 填到应用设置里（P1 应用内置 Settings 页；P0 阶段可先记在本地密码管理器）

## 5. 验证

```bash
bash scripts/spike-orca.sh
```

脚本会依次验证：orca 存活 → 创建 Run → 创建 Task → 启动 Worker（worktree 隔离）→ 等待完成消息 → 读取执行记录 → 清理。全绿即 P0 通过。
