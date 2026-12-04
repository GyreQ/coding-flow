import type { JSX } from 'react'
import { useEffect, useState } from 'react'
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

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
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="modal-head">
          <h2>创建新需求</h2>
          <button type="button" className="icon-btn" aria-label="关闭" onClick={onClose}>
            <IconX />
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            需求标题
            <input
              autoFocus
              value={input.title}
              onChange={(e) => setInput({ ...input, title: e.target.value })}
              placeholder="用一句话描述你想实现的目标"
              spellCheck={false}
            />
          </label>
          <label className="field">
            类型
            <div className="type-picker">
              {TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={input.type === t ? 'active' : ''}
                  onClick={() => setInput({ ...input, type: t })}
                >
                  {TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </label>
          <label className="field">
            背景与目标
            <textarea
              value={input.description}
              onChange={(e) => setInput({ ...input, description: e.target.value })}
              placeholder="补充业务背景、目标用户和预期结果，AI 会在澄清访谈中继续补齐细节"
            />
          </label>
          <label className="field">
            关联仓库（可选）
            <input
              value={input.repoUrl}
              onChange={(e) => setInput({ ...input, repoUrl: e.target.value })}
              placeholder="https://gitlab.example.com/group/repo.git"
              spellCheck={false}
            />
          </label>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            <IconPlus />
            {busy ? '创建中…' : '创建并开始澄清'}
          </button>
        </div>
      </form>
    </div>
  )
}
