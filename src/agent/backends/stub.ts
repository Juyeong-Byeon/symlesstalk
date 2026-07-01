// Stub 백엔드 — LLM 없이 RepoSource 근거만으로 결정적 진단.
// 오프라인/테스트/데모 기본값. 실제 원인 "후보"를 근거와 함께 제시(단정 아님).
import { RISK_PATTERNS } from '../repoSource.ts';
import type { AgentBackend, Diagnosis, DiagnoseInput, EvidenceLine } from '../../types.ts';

function isRisky(line: EvidenceLine): boolean {
  return RISK_PATTERNS.some((p) => line.text.includes(p));
}

export const stubBackend: AgentBackend = {
  name: 'stub',
  diagnose(input: DiagnoseInput): Promise<Diagnosis> {
    const { seedEvidence } = input;
    const candidate = seedEvidence.find(isRisky) ?? seedEvidence[0] ?? null;
    const risky = candidate ? isRisky(candidate) : false;
    const confidence = candidate ? (risky ? 0.72 : 0.4) : 0.2;
    const where = candidate ? `${candidate.file}:${candidate.line}` : '(후보 미확정)';

    return Promise.resolve({
      candidate: candidate ? { file: candidate.file, line: candidate.line } : null,
      confidence,
      severity: confidence >= 0.7 ? 'P2' : 'P3',
      whyEng: candidate
        ? `\`${where}\` 에서 빈 결과에 대한 가드 없이 값을 참조해 예외가 날 수 있습니다. ` +
          `필터 결과가 0건일 때 첫 요소 접근이 원인 후보입니다. (단정 아님 · 서버 로그로 확인 필요)`
        : `근거가 될 코드 지점을 좁히지 못했습니다. 서버 로그(req-id)로 확인이 필요합니다.`,
      whyEasy: candidate
        ? `데이터를 불러오는 서버 기능에서, 특정 조건일 때 "찾은 게 없는데도 첫 번째 것을 꺼내려다" ` +
          `멈추는 문제로 보입니다. 화면 잘못은 아니고 서버 처리 쪽 후보예요.`
        : `아직 정확한 지점을 못 좁혔어요. 서버 기록(요청 번호)을 봐야 확실해집니다.`,
      evidence: seedEvidence.slice(0, 5),
      backend: 'stub',
    });
  },
};
