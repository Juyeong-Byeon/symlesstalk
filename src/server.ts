// HTTP 서버 — 위젯/데모 정적 서빙 + 데모 버그 API + 진단(SSE) + 리포트.
// createApp(deps)로 의존성 주입(테스트 격리). main에서 config로 실 배선.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Express, Request, Response } from 'express';
import { fetchOrders } from '../sample-repo/order_service.js';
import { config, repoPath } from './config.ts';
import { resolveBackend } from './agent/backends/index.ts';
import { createTicketProvider, computeDedupeHash } from './ticket/index.ts';
import { runDiagnosis, renderDiagnosis, validateCandidate } from './agent/orchestrator.ts';
import { HumanConfirmRequiredError } from './security/sanitize.ts';
import type { RepoConfig } from './config.ts';
import type {
  AgentBackend,
  Candidate,
  FailedRequest,
  Mode,
  ScreenContext,
  TicketProvider,
} from './types.ts';

export interface ServerDeps {
  repo: RepoConfig;
  backend: AgentBackend;
  ticketProvider: TicketProvider;
}

// ---- 안전 파서 (신뢰불가 요청 바디 → 타입, any 없이) ----
function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
}
function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}
function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v as unknown[]) if (typeof x === 'string') out.push(x);
  return out;
}
function parseFailedRequests(v: unknown): FailedRequest[] {
  if (!Array.isArray(v)) return [];
  const out: FailedRequest[] = [];
  for (const x of v as unknown[]) {
    const r = asRecord(x);
    if (!r) continue;
    out.push({
      method: str(r['method']),
      url: str(r['url']),
      status: num(r['status']),
      requestId: typeof r['requestId'] === 'string' ? r['requestId'] : undefined,
    });
  }
  return out;
}
function parseContext(v: unknown): ScreenContext {
  const r = asRecord(v);
  return {
    route: str(r?.['route']),
    consoleErrors: strArray(r?.['consoleErrors']),
    failedRequests: parseFailedRequests(r?.['failedRequests']),
    deployedSha: typeof r?.['deployedSha'] === 'string' ? r['deployedSha'] : undefined,
  };
}
function parseCandidate(v: unknown): Candidate | null {
  const r = asRecord(v);
  if (!r) return null;
  const file = r['file'];
  const line = r['line'];
  if (typeof file !== 'string' || typeof line !== 'number') return null;
  return { file, line };
}
function parseMode(v: unknown): Mode {
  return v === 'eng' ? 'eng' : 'easy';
}

// ---- 핸들러 ----
async function handleChat(deps: ServerDeps, req: Request, res: Response): Promise<void> {
  const body = asRecord(req.body as unknown);
  const message = str(body?.['message']);
  const mode = parseMode(body?.['mode']);
  const context = parseContext(body?.['context']);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  // 클라이언트가 스트림 도중 연결을 끊으면 이후 write를 멈춘다(끊긴 소켓에 write 방지).
  // 주의: req 'close'는 요청 바디 소비 직후에도 발화하므로, 응답(res) close로 이탈을 감지한다.
  let aborted = false;
  res.on('close', () => {
    if (!res.writableEnded) aborted = true;
  });
  const send = (obj: unknown): void => {
    if (aborted || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  const steps = [
    '첨부된 화면 정보 확인 중',
    '실패한 요청 추적 중',
    '관련 서버 코드 탐색 중',
    '원인 후보 좁히는 중',
  ];
  try {
    for (const text of steps) send({ type: 'step', text });
    const diagnosis = await runDiagnosis(
      { backend: deps.backend, repo: deps.repo },
      { message, context },
    );
    send({ type: 'diagnosis', diagnosis, rendered: renderDiagnosis(diagnosis, mode) });
  } catch (e) {
    send({ type: 'error', message: e instanceof Error ? e.message : '진단 실패' });
  }
  send({ type: 'done' });
  if (!res.writableEnded) res.end();
}

async function handleReport(deps: ServerDeps, req: Request, res: Response): Promise<void> {
  const body = asRecord(req.body as unknown);
  const title = str(body?.['title']) || 'Symlesstalk 리포트';
  const severity = str(body?.['severity']) || 'P3';
  const errorSignature = str(body?.['errorSignature']);
  const context = parseContext(body?.['context']);
  // 클라이언트가 준 candidate는 신뢰 불가 → write 경계에서 실존 여부 재검증(chat 경로와 동일 게이트).
  const rawCandidate = parseCandidate(body?.['candidate']);
  const candidate =
    rawCandidate && validateCandidate(deps.repo, rawCandidate) ? rawCandidate : null;
  const confirmedByUser = body?.['confirmedByUser'] === true;

  const dedupeHash = computeDedupeHash({
    route: context.route,
    errorSignature,
    candidate: candidate ? `${candidate.file}:${String(candidate.line)}` : undefined,
  });

  const reqId = context.failedRequests[0]?.requestId ?? '(없음)';
  const ticketBody = [
    `**심각도**: ${severity}`,
    `**화면**: ${context.route}`,
    `**요청 ID(req-id)**: ${reqId}`,
    candidate ? `**원인 후보**: \`${candidate.file}:${String(candidate.line)}\` (단정 아님)` : '',
    `**에러**: ${errorSignature}`,
    '',
    '> Symlesstalk이 캡처한 화면 컨텍스트 + 코드 근거로 생성. 정확한 원인은 서버 로그(req-id)로 확인 필요.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const result = await deps.ticketProvider.createTicket({
      title,
      body: ticketBody,
      dedupeHash,
      confirmedByUser,
    });
    res.json(result);
  } catch (e) {
    if (e instanceof HumanConfirmRequiredError) res.status(400).json({ error: e.message });
    else res.status(500).json({ error: e instanceof Error ? e.message : '리포트 실패' });
  }
}

export function createApp(deps: ServerDeps): Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const publicDir = path.resolve(import.meta.dirname, '..', 'public');
  app.use(express.static(publicDir));
  app.get('/', (_req, res) => res.redirect('/demo/'));

  // 데모 버그 API — sample-repo의 실제(버그 포함) 코드를 실행. 500 시 req-id 부여.
  app.get('/api/orders', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);
    res.setHeader('Access-Control-Expose-Headers', 'x-request-id');
    try {
      res.json(fetchOrders(status));
    } catch (e) {
      console.error(`[orders] ${requestId}`, e);
      res.status(500).json({ error: '주문 조회 실패', requestId });
    }
  });

  app.post('/api/chat', (req, res) => {
    void handleChat(deps, req, res);
  });
  app.post('/api/report', (req, res) => {
    void handleReport(deps, req, res);
  });

  return app;
}

function main(): void {
  const repo = config.repos[0];
  if (!repo) throw new Error('config.repos 비어있음');
  const app = createApp({
    repo,
    backend: resolveBackend(config.agentBackend),
    ticketProvider: createTicketProvider(config.ticketProvider, {
      dir: path.join(config.root, 'tickets'),
      githubRepo: config.github.repo,
    }),
  });
  app.listen(config.port, () => {
    console.log(`Symlesstalk → http://localhost:${String(config.port)}/demo/`);
    console.log(
      `  backend=${config.agentBackend} ticket=${config.ticketProvider} repo=${repoPath(repo)}`,
    );
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
