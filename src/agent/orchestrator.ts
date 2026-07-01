// 오케스트레이터 — 근거 수집 → 백엔드 진단 → file:line 후검증 → 모드 렌더.
import { repoPath } from '../config.ts';
import { search, readAround, lineExists, RISK_PATTERNS } from './repoSource.ts';
import type { RepoConfig } from '../config.ts';
import type { AgentBackend, Candidate, Diagnosis, Mode, ScreenContext } from '../types.ts';

export interface Deps {
  backend: AgentBackend;
  repo: RepoConfig;
}

export interface DiagnoseRequest {
  message: string;
  context: ScreenContext;
}

// 캡처된 컨텍스트에서 레포 검색어를 뽑는다. (프레임워크 중립 문자열)
export function buildSearchTerms(context: ScreenContext): string[] {
  const terms: string[] = [];
  for (const r of context.failedRequests) {
    const path = r.url.split('?')[0] ?? r.url;
    terms.push(path);
    const seg = path.split('/').filter(Boolean).pop();
    if (seg) terms.push(seg);
  }
  for (const err of context.consoleErrors) {
    for (const m of err.matchAll(/'([^']+)'/g)) {
      const tok = m[1];
      if (tok) terms.push(tok);
    }
  }
  terms.push(...RISK_PATTERNS);
  return [...new Set(terms)];
}

// LLM이 준 file:line이 실제로 존재하는지 검증.
export function validateCandidate(repo: RepoConfig, candidate: Candidate): boolean {
  return lineExists(repo, candidate.file, candidate.line);
}

export async function runDiagnosis(deps: Deps, req: DiagnoseRequest): Promise<Diagnosis> {
  const { repo, backend } = deps;
  const seedEvidence = search(repo, buildSearchTerms(req.context));
  const snippets = seedEvidence.slice(0, 3).map((e) => ({
    file: e.file,
    line: e.line,
    snippet: readAround(repo, e.file, e.line, 3),
  }));

  const raw = await backend.diagnose({
    message: req.message,
    context: req.context,
    seedEvidence,
    snippets,
    repoAbsPath: repoPath(repo),
  });

  let candidate = raw.candidate;
  let confidence = raw.confidence;
  if (candidate && !validateCandidate(repo, candidate)) {
    // 검증 실패 → 후보 폐기 + 확신도 대폭 하향 (단정 방지)
    candidate = null;
    confidence = Math.round(confidence * 0.4 * 100) / 100;
  }

  const evidence = raw.evidence.length > 0 ? raw.evidence : seedEvidence.slice(0, 5);
  return { ...raw, candidate, confidence, evidence };
}

// 모드별 사용자 표시 텍스트.
export function renderDiagnosis(d: Diagnosis, mode: Mode): string {
  const pct = Math.round(d.confidence * 100);
  const where = d.candidate ? `${d.candidate.file}:${d.candidate.line}` : '(후보 미확정)';
  if (mode === 'eng') {
    return `${d.whyEng}\n\n근거: ${where} · 확신도 ${String(pct)}% · ${d.severity}`;
  }
  return `${d.whyEasy}\n\n(가장 그럴듯한 후보예요. 확신도 ${String(pct)}%, 확정은 아니에요.)`;
}
