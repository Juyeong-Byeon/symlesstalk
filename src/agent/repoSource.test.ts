import { describe, it, expect } from 'vitest';
import { search, readAround, RISK_PATTERNS } from './repoSource.ts';
import type { RepoConfig } from '../config.ts';

const repo: RepoConfig = {
  name: 'orders-api',
  path: 'sample-repo',
  kind: 'be',
  deployedSha: 'test',
};

describe('search', () => {
  it('finds a symbol across the fixture repo', () => {
    const hits = search(repo, ['fetchOrders']);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => h.file.includes('order_service.js'))).toBe(true);
    expect(hits.every((h) => h.repo === 'orders-api')).toBe(true);
  });

  it('finds the endpoint path string', () => {
    const hits = search(repo, ['/api/orders']);
    expect(hits.some((h) => h.file.includes('orders.js'))).toBe(true);
  });

  it('surfaces the risky line via a risk pattern', () => {
    const hits = search(repo, RISK_PATTERNS);
    expect(hits.some((h) => h.text.includes('filtered[0].id'))).toBe(true);
  });
});

describe('readAround', () => {
  it('returns a snippet containing the target line', () => {
    const bug = search(repo, ['filtered[0].id'])[0];
    expect(bug).toBeDefined();
    if (!bug) return;
    const snip = readAround(repo, bug.file, bug.line, 2);
    expect(snip).toContain('filtered[0].id');
    expect(snip).toMatch(/\d+\s/); // 줄번호 접두
  });

  it('blocks path traversal out of the repo (jail)', () => {
    expect(() => readAround(repo, '../../../../etc/passwd', 1)).toThrow(/탈옥|jail/);
  });
});
