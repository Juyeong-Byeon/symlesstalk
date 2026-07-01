// GitHub 티켓 제공자 — gh CLI로 이슈 생성 + dedupe 검색. 사람 확인 게이트 포함.
import { run } from '../agent/backends/llm.ts';
import { requireHumanConfirm } from '../security/sanitize.ts';
import type { TicketProvider, TicketRequest, TicketResult } from '../types.ts';

const MARK = 'symlesstalk-dedupe:';

export function createGithubTicketProvider(repo: string): TicketProvider {
  return {
    name: 'github',
    async createTicket(reqTicket: TicketRequest): Promise<TicketResult> {
      requireHumanConfirm(reqTicket);
      if (!repo) throw new Error('github: GITHUB_REPO 미설정');

      // dedupe: 본문에 마커를 심고 검색으로 중복 확인
      const marker = `${MARK}${reqTicket.dedupeHash}`;
      const existing = await run('gh', [
        'issue',
        'list',
        '--repo',
        repo,
        '--state',
        'all',
        '--search',
        marker,
        '--json',
        'url',
        '--jq',
        '.[0].url // ""',
      ]).catch(() => '');
      const existingUrl = existing.trim();
      if (existingUrl) {
        return {
          id: existingUrl.split('/').pop() ?? '?',
          url: existingUrl,
          deduped: true,
          provider: 'github',
        };
      }

      const body = `${reqTicket.body}\n\n<!-- ${marker} -->`;
      const url = (
        await run('gh', [
          'issue',
          'create',
          '--repo',
          repo,
          '--title',
          reqTicket.title,
          '--body',
          body,
        ])
      ).trim();
      return { id: url.split('/').pop() ?? '?', url, deduped: false, provider: 'github' };
    },
  };
}
