import type { AppSettings } from '../shared/types'

/** 从 repoUrl 解析 GitLab host + project path。支持 https/ssh 两种形式。 */
export function parseGitlabRepo(repoUrl: string): { host: string; projectPath: string } | null {
  const trimmed = repoUrl.trim()
  if (!trimmed) return null

  // https://gitlab.example.com/group/repo.git
  const httpsMatch = trimmed.match(/^https?:\/\/([^/]+)\/(.+?)(?:\.git)?$/)
  if (httpsMatch) return { host: `https://${httpsMatch[1]}`, projectPath: httpsMatch[2] }

  // git@gitlab.example.com:group/repo.git
  const sshMatch = trimmed.match(/^git@([^:]+):(.+?)(?:\.git)?$/)
  if (sshMatch) return { host: `https://${sshMatch[1]}`, projectPath: sshMatch[2] }

  return null
}

export interface GitlabProjectInfo {
  id: number
  webUrl: string
  defaultBranch: string
}

export interface MrInfo {
  iid: number
  webUrl: string
  state: string
}

export class GitlabClient {
  constructor(private readonly settings: AppSettings) {}

  private assertConfig(): { host: string; token: string } {
    if (!this.settings.gitlabHost.trim() || !this.settings.gitlabToken.trim()) {
      throw new Error('GitLab 未配置：请在设置中填写地址和 Access Token（scope: api）')
    }
    return { host: this.settings.gitlabHost.trim(), token: this.settings.gitlabToken.trim() }
  }

  private async api<T>(
    path: string,
    init: { method?: string; body?: Record<string, unknown> } = {}
  ): Promise<T> {
    const { host, token } = this.assertConfig()
    const res = await fetch(`${host}/api/v4${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'PRIVATE-TOKEN': token,
        'Content-Type': 'application/json'
      },
      body: init.body ? JSON.stringify(init.body) : undefined
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`GitLab API ${res.status}: ${text.slice(0, 300)}`)
    }
    return (await res.json()) as T
  }

  async getProject(projectPath: string): Promise<GitlabProjectInfo> {
    const encoded = encodeURIComponent(projectPath)
    const p = await this.api<{ id: number; web_url: string; default_branch: string }>(
      `/projects/${encoded}`
    )
    return { id: p.id, webUrl: p.web_url, defaultBranch: p.default_branch || 'main' }
  }

  async createMr(input: {
    projectId: number
    sourceBranch: string
    targetBranch: string
    title: string
    description: string
  }): Promise<MrInfo> {
    const mr = await this.api<{ iid: number; web_url: string; state: string }>(
      `/projects/${input.projectId}/merge_requests`,
      {
        method: 'POST',
        body: {
          source_branch: input.sourceBranch,
          target_branch: input.targetBranch,
          title: input.title,
          description: input.description,
          remove_source_branch: false
        }
      }
    )
    return { iid: mr.iid, webUrl: mr.web_url, state: mr.state }
  }

  async mergeMr(projectId: number, iid: number): Promise<MrInfo> {
    const mr = await this.api<{ iid: number; web_url: string; state: string }>(
      `/projects/${projectId}/merge_requests/${iid}/merge`,
      { method: 'PUT', body: { should_remove_source_branch: true } }
    )
    return { iid: mr.iid, webUrl: mr.web_url, state: mr.state }
  }
}
