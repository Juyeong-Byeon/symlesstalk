// 프로젝트 설정 — repo-agnostic. 실제 배포에선 프로젝트별 DB/파일에서 로드.
// 데모용으로 단일 REST BE 레포를 가리킨다.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

// 의존성 없는 아주 작은 .env 로더. 이미 있는 process.env 값이 우선.
function loadEnv(): void {
  const p = path.join(root, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && m[1] && process.env[m[1]] === undefined) process.env[m[1]] = m[2] ?? '';
  }
}
loadEnv();

export type RepoKind = 'fe' | 'be' | 'infra';

export interface RepoConfig {
  name: string;
  /** root 기준 상대경로 */
  path: string;
  kind: RepoKind;
  /** 에이전트가 reasoning 기준으로 삼을 배포 SHA */
  deployedSha: string;
}

export interface AppConfig {
  root: string;
  project: string;
  repos: RepoConfig[];
  agentBackend: string;
  ticketProvider: string;
  github: { repo: string };
  port: number;
}

export const config: AppConfig = {
  root,
  project: 'demo',
  repos: [{ name: 'orders-api', path: 'sample-repo', kind: 'be', deployedSha: 'demo-local' }],
  agentBackend: process.env.AGENT_BACKEND ?? 'stub',
  ticketProvider: process.env.TICKET_PROVIDER ?? 'file',
  github: { repo: process.env.GITHUB_REPO ?? '' },
  port: Number(process.env.PORT ?? 4000),
};

export function repoPath(repo: RepoConfig): string {
  return path.resolve(config.root, repo.path);
}
