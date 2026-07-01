// Codex 백엔드 — codex exec 호출 (read-only).
import { buildPrompt, extractJson, normalizeDiagnosis, run } from './llm.ts';
import type { AgentBackend, Diagnosis, DiagnoseInput } from '../../types.ts';

export const codexBackend: AgentBackend = {
  name: 'codex',
  async diagnose(input: DiagnoseInput): Promise<Diagnosis> {
    const prompt = buildPrompt(input);
    const out = await run(
      'codex',
      [
        'exec',
        prompt,
        '-C',
        input.repoAbsPath,
        '-s',
        'read-only',
        '--skip-git-repo-check',
        '-c',
        'model_reasoning_effort="low"',
      ],
      { timeoutMs: 90000 },
    );
    const parsed = extractJson(out);
    if (parsed === null) throw new Error('codex: JSON 파싱 실패');
    return normalizeDiagnosis(parsed, 'codex');
  },
};
