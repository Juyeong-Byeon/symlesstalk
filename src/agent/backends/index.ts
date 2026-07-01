// 백엔드 레지스트리 + fallback 체인. AGENT_BACKEND 값으로 선택.
import { stubBackend } from './stub.ts';
import { claudeBackend } from './claude.ts';
import { codexBackend } from './codex.ts';
import type { AgentBackend, Diagnosis, DiagnoseInput } from '../../types.ts';

// 여러 백엔드를 순서대로 시도, 첫 성공을 반환. 모두 실패하면 마지막 에러를 던진다.
export function fallbackChain(backends: AgentBackend[]): AgentBackend {
  return {
    name: 'auto',
    async diagnose(input: DiagnoseInput): Promise<Diagnosis> {
      let lastErr: unknown = new Error('no backends configured');
      for (const b of backends) {
        try {
          return await b.diagnose(input);
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    },
  };
}

export function resolveBackend(name: string): AgentBackend {
  switch (name) {
    case 'claude':
      return claudeBackend;
    case 'codex':
      return codexBackend;
    case 'auto':
      // claude → codex → stub. stub은 절대 실패하지 않으므로 항상 결과가 나온다.
      return fallbackChain([claudeBackend, codexBackend, stubBackend]);
    case 'stub':
    default:
      return stubBackend;
  }
}
