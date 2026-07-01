// Claude 백엔드 — claude CLI headless 호출. 제공된 근거로만 추론(도구 미사용).
import { buildPrompt, extractJson, normalizeDiagnosis, run } from './llm.ts';
import type { AgentBackend, Diagnosis, DiagnoseInput } from '../../types.ts';

export const claudeBackend: AgentBackend = {
  name: 'claude',
  async diagnose(input: DiagnoseInput): Promise<Diagnosis> {
    const prompt = buildPrompt(input);
    const out = await run('claude', ['-p', '--output-format', 'text'], {
      input: prompt,
      timeoutMs: 60000,
    });
    const parsed = extractJson(out);
    if (parsed === null) throw new Error('claude: JSON 파싱 실패');
    return normalizeDiagnosis(parsed, 'claude');
  },
};
