// LLM 백엔드 공통 유틸 — 프롬프트 빌드, JSON 추출/정규화, 프로세스 실행.
import { spawn } from 'node:child_process';
import { fenceUntrusted, scrubSecrets } from '../../security/sanitize.ts';
import type { Candidate, Diagnosis, DiagnoseInput, Severity } from '../../types.ts';

export function buildPrompt(input: DiagnoseInput): string {
  const { message, context, seedEvidence, snippets } = input;
  const ev =
    seedEvidence.map((h) => `- ${h.file}:${h.line}  ${scrubSecrets(h.text)}`).join('\n') ||
    '(근거 없음)';
  const snip =
    snippets.map((s) => `### ${s.file}:${s.line}\n${scrubSecrets(s.snippet)}`).join('\n\n') ||
    '(스니펫 없음)';

  return `너는 사내 도구의 진단 에이전트다. 화면 문제의 "원인 후보"를 코드 근거와 함께 제시한다.
중요: 단정하지 말 것. 소스에는 "가능한 원인"만 있고 "이번 요청의 실제 원인"은 로그/트레이스에 있다.
아래 근거로 가장 그럴듯한 원인 후보 1곳(file:line)을 고르고, 확신도를 정직하게 매겨라.

[사용자 메시지]
${fenceUntrusted('user_message', message)}

[캡처된 화면 컨텍스트]
${fenceUntrusted('screen_context', JSON.stringify(context))}

[레포에서 뽑은 근거 라인]
${fenceUntrusted('repo_evidence', ev)}

[근거 스니펫]
${fenceUntrusted('repo_snippets', snip)}

반드시 아래 JSON "한 개"만 출력하라. 다른 텍스트 금지.
{"candidate":{"file":"<상대경로>","line":<숫자>},"confidence":<0.0~1.0>,"severity":"P1|P2|P3","whyEng":"<엔지니어용, 근거 file:line 포함, 후보>","whyEasy":"<비개발자용, 비유/안심 톤>"}`;
}

export function extractJson(text: string): unknown {
  if (!text) return null;
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = fence?.[1] ?? text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}
function asString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}
function clampConfidence(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(0, Math.min(1, n));
}
function asSeverity(v: unknown): Severity {
  return v === 'P1' || v === 'P2' || v === 'P3' ? v : 'P3';
}
function asCandidate(v: unknown): Candidate | null {
  const rec = asRecord(v);
  if (!rec) return null;
  const file = rec['file'];
  const line = rec['line'];
  if (typeof file !== 'string' || typeof line !== 'number' || !Number.isFinite(line)) return null;
  return { file, line };
}

// LLM 출력(신뢰불가)을 Diagnosis로 안전하게 강제 변환. 환각/쓰레기 방어.
export function normalizeDiagnosis(parsed: unknown, backend: string): Diagnosis {
  const rec = asRecord(parsed);
  return {
    candidate: asCandidate(rec?.['candidate']),
    confidence: clampConfidence(rec?.['confidence']),
    severity: asSeverity(rec?.['severity']),
    whyEng: asString(rec?.['whyEng']),
    whyEasy: asString(rec?.['whyEasy']),
    evidence: [],
    backend,
  };
}

export interface RunOptions {
  input?: string;
  cwd?: string;
  timeoutMs?: number;
}

const MAX_OUTPUT = 512 * 1024; // 폭주 CLI 출력에 대한 메모리 상한(문자열 누적 캡)

export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<string> {
  const { input, cwd, timeoutMs = 45000 } = opts;
  return new Promise<string>((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let settled = false;
    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(() => reject(new Error(`${cmd} timeout ${String(timeoutMs)}ms`)));
    }, timeoutMs);
    const cap = (buf: string, d: Buffer): string =>
      buf.length >= MAX_OUTPUT ? buf : buf + d.toString();
    child.stdout.on('data', (d: Buffer) => (out = cap(out, d)));
    child.stderr.on('data', (d: Buffer) => (err = cap(err, d)));
    child.on('error', (e: Error) => finish(() => reject(e)));
    child.on('close', (code: number | null) =>
      finish(() =>
        code !== 0
          ? reject(new Error(`${cmd} exit ${String(code)}: ${err.slice(0, 300)}`))
          : resolve(out),
      ),
    );
    if (input !== undefined) {
      // 자식이 인증 실패 등으로 stdin을 먼저 닫으면 EPIPE가 unhandled 되지 않게 흡수.
      child.stdin.on('error', () => undefined);
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}
