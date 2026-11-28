/**
 * Publishing: the site is rebuilt by the GitHub Pages workflow, which reads the SEO settings from
 * this server. "Publish" starts that workflow (workflow_dispatch) with a fine-grained token that
 * only has Actions: write on the repository.
 */
export interface GithubSettings {
  token: string;
  repo: string;
  ref: string;
  workflow: string;
}

export interface DeployRun {
  id: number;
  status: string;
  conclusion: string | null;
  event: string;
  createdAt: string;
  url: string;
}

export class GithubError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function github(settings: GithubSettings, path: string, init: RequestInit = {}) {
  if (!settings.token || !settings.repo) throw new GithubError('На сервере не заданы GITHUB_TOKEN и GITHUB_REPO', 503);
  const response = await fetch(`https://api.github.com/repos/${settings.repo}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${settings.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'chess-analyzer-admin',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = ((await response.json().catch(() => null)) as { message?: string } | null)?.message;
    const reason =
      response.status === 401
        ? 'токен GITHUB_TOKEN недействителен или истёк'
        : response.status === 403
          ? 'у токена нет права Actions: write на этот репозиторий'
          : response.status === 404
            ? `не найден репозиторий ${settings.repo} или workflow ${settings.workflow}`
            : detail ?? `HTTP ${response.status}`;
    throw new GithubError(`GitHub: ${reason}`, 502);
  }
  return response;
}

export async function startDeploy(settings: GithubSettings) {
  await github(settings, `/actions/workflows/${settings.workflow}/dispatches`, {
    method: 'POST',
    body: JSON.stringify({ ref: settings.ref }),
  });
}

export async function listDeploys(settings: GithubSettings, count = 5): Promise<DeployRun[]> {
  const response = await github(settings, `/actions/workflows/${settings.workflow}/runs?per_page=${count}`);
  const data = (await response.json()) as {
    workflow_runs: { id: number; status: string; conclusion: string | null; event: string; created_at: string; html_url: string }[];
  };
  return data.workflow_runs.map((run) => ({
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    event: run.event,
    createdAt: run.created_at,
    url: run.html_url,
  }));
}
