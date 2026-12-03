import type { JSX } from 'react'
import { useState } from 'react'
import type { CreateRequirementInput, RequirementType } from '@shared/types'
import { TYPE_LABELS } from '@shared/types'
import { IconPlus, IconX } from './icons'

const TYPES = Object.keys(TYPE_LABELS) as RequirementType[]

export default function NewRequirementForm({
  onCreated,
  onClose
}: {
  onCreated: (id: string) => void
  onClose: () => void
}): JSX.Element {
  const [input, setInput] = useState<CreateRequirementInput>({
    title: '',
    type: 'feature',
    description: '',
    repoUrl: ''
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (): Promise<void> => {
    if (!input.title.trim()) {
      setError('标题不能为空')
      return
    }
    setBusy(true)
    setError('')
    try {
      const req = await window.api.req.create(input)
      onCreated(req.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <h2>新建需求</h2>
          <button className="icon-btn" aria-label="关闭" onClick={onClose}>
            <IconX />
          </button>
        </header>
        <label>
          标题
          <input
            autoFocus
            value={input.title}
            onChange={(e) => setInput({ ...input, title: e.target.value })}
            placeholder="例如：用户列表支持按部门筛选…"
            spellCheck={false}
          />
        </label>
        <label>
          类型
          <div className="type-picker">
            {TYPES.map((t) => (
              <button
                key={t}
                className={input.type === t ? 'active' : ''}
                onClick={() => setInput({ ...input, type: t })}
                type="button"
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </label>
        <label>
          描述
          <textarea
            rows={6}
            value={input.description}
            onChange={(e) => setInput({ ...input, description: e.target.value })}
            placeholder="简单描述需求/缺陷/优化点，细节会通过澄清访谈补齐"
          />
        </label>
        <label>
          关联仓库 (GitLab URL，可选)
          <input
            value={input.repoUrl}
            onChange={(e) => setInput({ ...input, repoUrl: e.target.value })}
            placeholder="https://gitlab.example.com/group/repo.git"
          />
        </label>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button onClick={onClose}>取消</button>
          <button className="primary" onClick={submit} disabled={busy}>
            <IconPlus />
            {busy ? '创建中…' : '创建需求'}
          </button>
        </div>
      </div>
    </div>
  )
}
