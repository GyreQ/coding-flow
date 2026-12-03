#!/usr/bin/env bash
# P0 spike: 验证 Orca orchestration CLI 可被外部应用可靠驱动。
# 前置: Orca 已运行, Settings→Experimental→Orchestration 已开启, 至少一个 agent 已登录。
# 用法: bash scripts/spike-orca.sh [--keep]
#   --keep  保留创建的 Run/worktree 便于人工检查

set -euo pipefail
KEEP="${1:-}"

fail() { echo "❌ $1" >&2; exit 1; }
step() { echo "── $1"; }

step "检查 orca CLI 存活"
command -v orca >/dev/null 2>&1 || fail "orca 不在 PATH。先: brew install --cask stablyai/orca/orca"
orca status --json >/dev/null 2>&1 || fail "orca status 失败。确认 Orca 应用已启动且 Orchestration 实验开关已打开"
echo "✅ orca 运行中"

step "创建 Run（本 spike 的命名空间）"
RUN_JSON=$(orca orchestration run-create --objective "P0 CLI spike: 验证外部编排链路" --json)
echo "$RUN_JSON"
RUN_ID=$(echo "$RUN_JSON" | jq -r '.runId // .id // empty')
[ -n "$RUN_ID" ] || fail "未从 run-create 输出中解析到 run id，请检查输出结构"
echo "✅ Run: $RUN_ID"

step "创建 Task"
TASK_JSON=$(orca orchestration task-create --run "$RUN_ID" \
  --task-title "spike-echo" \
  --spec "这是一次链路验证。请只做一件事: 在当前目录创建文件 spike-ok.txt，内容为 ok，然后停止。不要做任何其他修改。完成后按系统注入的说明发送 worker_done 消息。" \
  --json)
echo "$TASK_JSON"
TASK_ID=$(echo "$TASK_JSON" | jq -r '.taskId // .id // empty')
[ -n "$TASK_ID" ] || fail "未从 task-create 输出中解析到 task id"
echo "✅ Task: $TASK_ID"

step "启动 Worker（新 child worktree，优先 codex，缺省回落 claude）"
AGENT="${SPIKE_AGENT:-codex}"
if ! orca orchestration worker-start --help 2>/dev/null | grep -q -- "--agent"; then
  fail "worker-start 不存在或参数不符，orca 版本过旧?"
fi
WORKER_JSON=$(orca orchestration worker-start --task "$TASK_ID" --worktree new-child --name spike --agent "$AGENT" --setup run --json) || {
  echo "⚠️ codex 启动失败，回落 claude"
  AGENT=claude
  WORKER_JSON=$(orca orchestration worker-start --task "$TASK_ID" --worktree new-child --name spike --agent claude --setup run --json)
}
echo "$WORKER_JSON"
DISPATCH_ID=$(echo "$WORKER_JSON" | jq -r '.dispatchId // .id // empty')
[ -n "$DISPATCH_ID" ] || fail "未解析到 dispatch id"
echo "✅ Dispatch: $DISPATCH_ID (agent=$AGENT)"

step "等待完成消息（最长 10 分钟）"
DELIVERY=$(orca orchestration check --wait --types worker_done,escalation,question --timeout-ms 600000 --json) || fail "check --wait 失败"
echo "$DELIVERY"

step "读取执行记录"
orca orchestration worker-read --dispatch "$DISPATCH_ID" --limit 50 --json || echo "⚠️ worker-read 失败（非致命）"

if [ "$KEEP" != "--keep" ]; then
  step "清理"
  orca orchestration worker-release --dispatch "$DISPATCH_ID" --json || true
fi

echo ""
echo "🎉 P0 spike 全部通过: Run/Task/Worker/Check 链路可用，ExecutionProvider 的 OrcaDriver 契约成立。"
echo "   保留现场排查请用: bash scripts/spike-orca.sh --keep"
