import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import type { AppSettings, RequirementType } from '@shared/types'
import { TYPE_LABELS } from '@shared/types'
import { IconX } from './icons'

const ROUTE_TYPES = Object.keys(TYPE_LABELS) as RequirementType[]

export default function SettingsDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    window.api.settings
      .get()
      .then(setSettings)
      .catch((e) => setError((e as Error).message))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!settings) return <div className="modal-backdrop" onClick={onClose} />

  const save = async (): Promise<void> => {
    try {
      await window.api.settings.save(settings)
      setSaved(true)
      setTimeout(onClose, 600)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const setRoute = (t: RequirementType, patch: { agent?: string; model?: string }): void => {
    setSettings({
      ...settings,
      agentRoutes: {
        ...settings.agentRoutes,
        [t]: { ...settings.agentRoutes[t], ...patch }
      }
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>设置</h2>
          <button className="icon-btn" aria-label="关闭" onClick={onClose}>
            <IconX />
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            GitLab 地址
            <input
              value={settings.gitlabHost}
              onChange={(e) => setSettings({ ...settings, gitlabHost: e.target.value })}
              placeholder="https://gitlab.example.com"
            />
          </label>
          <label className="field">
            GitLab Access Token（scope: api）
            <input
              type="password"
              value={settings.gitlabToken}
              onChange={(e) => setSettings({ ...settings, gitlabToken: e.target.value })}
              placeholder="glpat-…"
            />
          </label>
          <label className="field">
            工作区根目录（每需求一个文件夹）
            <input
              value={settings.workspaceRoot}
              onChange={(e) => setSettings({ ...settings, workspaceRoot: e.target.value })}
              placeholder="~/codingflow-workspaces"
            />
          </label>
          <label className="field">
            默认执行 Agent
            <select
              value={settings.defaultAgent}
              onChange={(e) => setSettings({ ...settings, defaultAgent: e.target.value })}
            >
              <option value="claude">claude</option>
              <option value="codex">codex</option>
            </select>
          </label>

          <div className="settings-section">
            <h3>Agent / 模型路由表</h3>
            <p className="settings-hint">
              按需求类型路由到不同 agent 和模型（阶段未显式指定时生效）。模型名填 CLI provider
              侧的模型 ID，留空用默认。
            </p>
            <table className="route-table">
              <thead>
                <tr>
                  <th>需求类型</th>
                  <th>Agent</th>
                  <th>模型（可选）</th>
                </tr>
              </thead>
              <tbody>
                {ROUTE_TYPES.map((t) => (
                  <tr key={t}>
                    <td>{TYPE_LABELS[t]}</td>
                    <td>
                      <select
                        value={settings.agentRoutes[t]?.agent ?? ''}
                        onChange={(e) => setRoute(t, { agent: e.target.value })}
                      >
                        <option value="">（跟随默认）</option>
                        <option value="claude">claude</option>
                        <option value="codex">codex</option>
                      </select>
                    </td>
                    <td>
                      <input
                        value={settings.agentRoutes[t]?.model ?? ''}
                        onChange={(e) => setRoute(t, { model: e.target.value })}
                        placeholder="如 deepseek-v4 / kimi-k3 / glm-5"
                        spellCheck={false}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="settings-section">
            <h3>自动化</h3>
            <label className="inline-field">
              自动合并阈值（%）
              <input
                type="number"
                min={0}
                max={100}
                value={settings.autoMergeThreshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    autoMergeThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0))
                  })
                }
              />
            </label>
            <p className="settings-hint">
              0 = 关闭（一律人工确认）。设为 90 表示：AI 审查通过且置信度 ≥ 90% 时自动合并 MR。
            </p>
            <label className="inline-field">
              阶段失败自动重试次数
              <input
                type="number"
                min={0}
                max={3}
                value={settings.stageMaxRetries}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    stageMaxRetries: Math.max(0, Math.min(3, Number(e.target.value) || 0))
                  })
                }
              />
            </label>
            <p className="settings-hint">
              阶段执行失败后自动重试（0-3 次），仍失败才标记为失败阶段。
            </p>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={settings.aiViaOrca}
                onChange={(e) => setSettings({ ...settings, aiViaOrca: e.target.checked })}
              />
              AI 调用（澄清/PRD/拆分）走 orca task
            </label>
            <p className="settings-hint">
              开启后这些 AI 调用也派发给 orca worker（可在 orca UI/手机端观测）；orca
              不可用或失败时自动回退直连 claude。
            </p>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          {saved && <div className="success">已保存</div>}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={save}>
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
