import { describe, it, expect } from 'vitest';
import { stubBackend } from './stub.ts';
import type { DiagnoseInput, EvidenceLine } from '../../types.ts';

function inputWith(seedEvidence: EvidenceLine[]): DiagnoseInput {
  return {
    message: '주문 목록이 안 보여요',
    context: { route: '/admin/orders', consoleErrors: [], failedRequests: [] },
    seedEvidence,
    snippets: [],
    repoAbsPath: '/tmp/repo',
  };
}

describe('stubBackend', () => {
  it('picks the risky line as the candidate with a confident-but-not-certain score', async () => {
    const d = await stubBackend.diagnose(
      inputWith([
        {
          repo: 'orders-api',
          file: 'api/orders.js',
          line: 5,
          text: 'const status = req.query.status',
        },
        {
          repo: 'orders-api',
          file: 'order_service.js',
          line: 14,
          text: 'const firstId = filtered[0].id;',
        },
      ]),
    );
    expect(d.candidate).toEqual({ file: 'order_service.js', line: 14 });
    expect(d.confidence).toBeGreaterThanOrEqual(0.7);
    expect(d.confidence).toBeLessThan(1); // 단정 금지
    expect(d.backend).toBe('stub');
    expect(d.whyEasy.length).toBeGreaterThan(0);
    expect(d.whyEng).toContain('order_service.js:14');
  });

  it('degrades honestly when there is no evidence', async () => {
    const d = await stubBackend.diagnose(inputWith([]));
    expect(d.candidate).toBeNull();
    expect(d.confidence).toBeLessThan(0.5);
    expect(d.whyEasy).toMatch(/로그|확인|못/);
  });
});
