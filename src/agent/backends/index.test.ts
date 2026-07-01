import { describe, it, expect } from 'vitest';
import { fallbackChain, resolveBackend } from './index.ts';
import type { AgentBackend, Diagnosis, DiagnoseInput } from '../../types.ts';

const input: DiagnoseInput = {
  message: 'x',
  context: { route: '/', consoleErrors: [], failedRequests: [] },
  seedEvidence: [],
  snippets: [],
  repoAbsPath: '/tmp/repo',
};

function fake(name: string, result: Partial<Diagnosis> | Error): AgentBackend {
  return {
    name,
    diagnose(): Promise<Diagnosis> {
      if (result instanceof Error) return Promise.reject(result);
      return Promise.resolve({
        candidate: null,
        confidence: 0,
        severity: 'P3',
        whyEng: '',
        whyEasy: '',
        evidence: [],
        backend: name,
        ...result,
      });
    },
  };
}

describe('fallbackChain', () => {
  it('falls through failing backends to the first success', async () => {
    const chain = fallbackChain([fake('a', new Error('down')), fake('b', {})]);
    const d = await chain.diagnose(input);
    expect(d.backend).toBe('b');
  });

  it('rejects only when all backends fail', async () => {
    const chain = fallbackChain([fake('a', new Error('x')), fake('b', new Error('y'))]);
    await expect(chain.diagnose(input)).rejects.toThrow();
  });
});

describe('resolveBackend', () => {
  it('resolves a concrete backend by name', () => {
    expect(resolveBackend('stub').name).toBe('stub');
  });
  it('falls back to stub for unknown names', () => {
    expect(resolveBackend('nonsense').name).toBe('stub');
  });
  it('returns a chain for auto', () => {
    expect(resolveBackend('auto').name).toBe('auto');
  });
});
