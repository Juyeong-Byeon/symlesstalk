import { describe, it, expect } from 'vitest';
import {
  buildSearchTerms,
  validateCandidate,
  runDiagnosis,
  renderDiagnosis,
} from './orchestrator.ts';
import { stubBackend } from './backends/stub.ts';
import { search } from './repoSource.ts';
import type { RepoConfig } from '../config.ts';
import type { AgentBackend, Diagnosis, ScreenContext } from '../types.ts';

const repo: RepoConfig = { name: 'orders-api', path: 'sample-repo', kind: 'be', deployedSha: 't' };

const context: ScreenContext = {
  route: '/admin/orders',
  consoleErrors: ["TypeError: Cannot read properties of undefined (reading 'id')"],
  failedRequests: [
    { method: 'GET', url: '/api/orders?status=', status: 500, requestId: 'req-abc' },
  ],
};

describe('buildSearchTerms', () => {
  it('extracts the endpoint path (query stripped) and includes risk patterns', () => {
    const terms = buildSearchTerms(context);
    expect(terms).toContain('/api/orders');
    expect(terms.some((t) => t.includes('[0].'))).toBe(true);
  });
});

describe('validateCandidate (file:line hallucination defense)', () => {
  const bugLine = search(repo, ['filtered[0].id'])[0]?.line ?? 0;
  it('accepts a real file:line', () => {
    expect(validateCandidate(repo, { file: 'order_service.js', line: bugLine })).toBe(true);
  });
  it('rejects a non-existent file', () => {
    expect(validateCandidate(repo, { file: 'ghost.js', line: 1 })).toBe(false);
  });
  it('rejects an out-of-range line', () => {
    expect(validateCandidate(repo, { file: 'order_service.js', line: 99999 })).toBe(false);
  });
});

describe('runDiagnosis', () => {
  it('produces a validated candidate with evidence from the real repo', async () => {
    const d = await runDiagnosis({ backend: stubBackend, repo }, { message: '안 보여요', context });
    expect(d.candidate?.file).toBe('order_service.js');
    expect(d.confidence).toBeGreaterThanOrEqual(0.7);
    expect(d.evidence.length).toBeGreaterThan(0);
  });

  it('drops an unvalidated candidate and lowers confidence', async () => {
    const liar: AgentBackend = {
      name: 'liar',
      diagnose: (): Promise<Diagnosis> =>
        Promise.resolve({
          candidate: { file: 'ghost.js', line: 1 },
          confidence: 0.9,
          severity: 'P1',
          whyEng: 'x',
          whyEasy: 'y',
          evidence: [],
          backend: 'liar',
        }),
    };
    const d = await runDiagnosis({ backend: liar, repo }, { message: 'x', context });
    expect(d.candidate).toBeNull();
    expect(d.confidence).toBeLessThan(0.9);
  });
});

describe('renderDiagnosis', () => {
  const d: Diagnosis = {
    candidate: { file: 'order_service.js', line: 14 },
    confidence: 0.72,
    severity: 'P2',
    whyEng: 'ENG_TEXT order_service.js:14',
    whyEasy: 'EASY_TEXT',
    evidence: [],
    backend: 'stub',
  };
  it('renders easy mode for non-devs', () => {
    expect(renderDiagnosis(d, 'easy')).toContain('EASY_TEXT');
  });
  it('renders eng mode with file:line and confidence', () => {
    const out = renderDiagnosis(d, 'eng');
    expect(out).toContain('ENG_TEXT');
    expect(out).toContain('order_service.js:14');
    expect(out).toContain('72');
  });
});
