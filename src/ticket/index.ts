// 티켓 레이어 진입점 — dedupe 해시 + 제공자 셀렉터.
import crypto from 'node:crypto';
import { createFileTicketProvider } from './file.ts';
import { createGithubTicketProvider } from './github.ts';
import type { TicketProvider } from '../types.ts';

export interface DedupeParts {
  route: string;
  errorSignature: string;
  candidate?: string;
}

// 라우트 + 에러 시그니처(+후보)로 안정적 dedupe 키. (Codex #15: route만으로는 부족)
export function computeDedupeHash(parts: DedupeParts): string {
  const key = [parts.route, parts.errorSignature, parts.candidate ?? ''].join('|');
  return crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
}

export interface TicketProviderOptions {
  dir: string;
  githubRepo: string;
}

export function createTicketProvider(name: string, opts: TicketProviderOptions): TicketProvider {
  switch (name) {
    case 'github':
      return createGithubTicketProvider(opts.githubRepo);
    case 'file':
    default:
      return createFileTicketProvider(opts.dir);
  }
}
